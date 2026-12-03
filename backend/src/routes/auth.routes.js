const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const env = require('../config/env');
const { authenticate } = require('../middleware/auth');
const { SYSTEM_ROLE_SLUGS } = require('../constants/permissions');

const router = express.Router();

const loginSchema = z.object({
  identifier: z.string().min(3, 'Email or phone is required'),
  password: z.string().min(4, 'Password is required'),
});

const sendOtpSchema = z.object({
  phone: z.string().trim().min(10, 'Enter a valid 10-digit mobile number').max(15),
});

const verifyOtpSchema = z.object({
  phone: z.string().trim().min(10).max(15),
  otp: z.string().trim().length(6, 'Enter 6-digit OTP'),
  fullName: z.string().trim().min(2, 'Full name is required').optional(),
  userType: z.enum(['SUPER_ADMIN', 'SCHOOL_SUPER_ADMIN', 'STAFF', 'PARENT']).default('PARENT'),
  schoolCode: z.string().trim().optional(),
});

const registerParentSchema = z
  .object({
    schoolCode: z.string().min(2, 'School code is required'),
    fullName: z.string().min(2, 'Full name is required'),
    email: z.string().email().optional(),
    phone: z.string().min(8).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters'),
  })
  .refine((data) => data.email || data.phone, {
    message: 'Either email or phone is required',
  });

function formatUserResponse(row) {
  return {
    id: row.id,
    schoolId: row.school_id,
    schoolName: row.school_name || null,
    schoolCode: row.school_code || null,
    schoolTheme: row.school_theme || {},
    userType: row.user_type,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: {
      id: row.role_id,
      name: row.role_name,
      slug: row.role_slug,
      permissions: row.permissions || [],
    },
  };
}

function issueToken(userRow) {
  return jwt.sign(
    { sub: userRow.id, userType: userRow.user_type, schoolId: userRow.school_id },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

// Step 1: Send OTP to Mobile Number
router.post('/send-otp', async (req, res) => {
  await ensureDatabaseReady();
  const { phone } = sendOtpSchema.parse(req.body);
  const normalizedPhone = phone.replace(/\s+/g, '');

  const existingUser = await query(
    `SELECT id, full_name, user_type FROM users WHERE phone = $1 LIMIT 1`,
    [normalizedPhone]
  );

  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  // Invalidate previous unused OTPs for this phone
  await query(`UPDATE otp_verifications SET verified = TRUE WHERE phone = $1 AND verified = FALSE`, [
    normalizedPhone,
  ]);

  await query(
    `INSERT INTO otp_verifications (phone, otp_code, expires_at) VALUES ($1, $2, $3)`,
    [normalizedPhone, otpCode, expiresAt]
  );

  return res.json({
    success: true,
    phone: normalizedPhone,
    isNewUser: existingUser.rows.length === 0,
    ...(env.exposeDevOtp ? { devOtp: otpCode } : {}),
    message: 'OTP generated successfully',
  });
});

// Step 2: Verify OTP -> Login existing user OR Register new user in PostgreSQL
router.post('/verify-otp', async (req, res) => {
  await ensureDatabaseReady();
  const payload = verifyOtpSchema.parse(req.body);
  const normalizedPhone = payload.phone.replace(/\s+/g, '');

  const otpRes = await query(
    `SELECT id, otp_code, expires_at
     FROM otp_verifications
     WHERE phone = $1 AND verified = FALSE
     ORDER BY created_at DESC
     LIMIT 1`,
    [normalizedPhone]
  );

  if (otpRes.rows.length === 0) {
    return res.status(400).json({ message: 'No active OTP found. Please request a new OTP.' });
  }

  const otpRecord = otpRes.rows[0];
  if (new Date(otpRecord.expires_at) < new Date()) {
    return res.status(400).json({ message: 'OTP has expired. Please request a new OTP.' });
  }

  if (otpRecord.otp_code !== payload.otp) {
    return res.status(400).json({ message: 'Invalid OTP code. Please check and try again.' });
  }

  await query(`UPDATE otp_verifications SET verified = TRUE WHERE id = $1`, [otpRecord.id]);

  // Check if user already exists
  const existingRes = await query(
    `SELECT u.id, u.school_id, u.role_id, u.user_type, u.full_name, u.email, u.phone, u.is_active,
            r.name AS role_name, r.slug AS role_slug, r.permissions,
            s.name AS school_name, s.code AS school_code, s.is_active AS school_is_active,
            s.theme_config AS school_theme
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.phone = $1
     LIMIT 1`,
    [normalizedPhone]
  );

  if (existingRes.rows.length > 0) {
    const existingUser = existingRes.rows[0];
    if (!existingUser.is_active) {
      return res.status(403).json({ message: 'Account is deactivated' });
    }
    const token = issueToken(existingUser);
    return res.json({
      token,
      isNewUser: false,
      user: formatUserResponse(existingUser),
    });
  }

  // Register new user in PostgreSQL
  if (!payload.fullName || payload.fullName.trim().length < 2) {
    return res.status(400).json({ message: 'Full name is required to complete registration' });
  }

  let school = null;
  if (payload.userType !== 'SUPER_ADMIN') {
    const targetCode = (payload.schoolCode || 'DEMO01').trim();
    const schoolRes = await query(
      `SELECT id, name, code, theme_config, is_active FROM schools WHERE UPPER(code) = UPPER($1) LIMIT 1`,
      [targetCode]
    );
    if (schoolRes.rows.length > 0) {
      school = schoolRes.rows[0];
    } else if (payload.userType === 'SCHOOL_SUPER_ADMIN') {
      const createdSchool = await query(
        `INSERT INTO schools (name, code) VALUES ($1, UPPER($2)) RETURNING id, name, code, theme_config, is_active`,
        [targetCode, targetCode]
      );
      school = createdSchool.rows[0];
    } else {
      return res.status(404).json({ message: `School not found for code: ${targetCode}` });
    }
  }

  let targetRole;
  if (payload.userType === 'SUPER_ADMIN') {
    const r = await query(
      `SELECT id, name, slug, permissions FROM roles WHERE school_id IS NULL AND slug = $1 LIMIT 1`,
      [SYSTEM_ROLE_SLUGS.SUPER_ADMIN]
    );
    targetRole = r.rows[0];
  } else if (payload.userType === 'SCHOOL_SUPER_ADMIN') {
    const r = await query(
      `SELECT id, name, slug, permissions FROM roles WHERE school_id IS NULL AND slug = $1 LIMIT 1`,
      [SYSTEM_ROLE_SLUGS.SCHOOL_SUPER_ADMIN]
    );
    targetRole = r.rows[0];
  } else if (payload.userType === 'STAFF') {
    const r = await query(
      `SELECT id, name, slug, permissions FROM roles WHERE school_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [school.id]
    );
    targetRole = r.rows[0];
    if (!targetRole) {
      const created = await query(
        `INSERT INTO roles (school_id, name, slug, description, is_system, permissions)
         VALUES ($1, 'Teacher', 'teacher', 'School Staff', FALSE, '["students:read","attendance:mark"]'::jsonb)
         RETURNING id, name, slug, permissions`,
        [school.id]
      );
      targetRole = created.rows[0];
    }
  } else {
    const r = await query(
      `SELECT id, name, slug, permissions FROM roles WHERE school_id IS NULL AND slug = $1 LIMIT 1`,
      [SYSTEM_ROLE_SLUGS.PARENT]
    );
    targetRole = r.rows[0];
  }

  const randomPassHash = await bcrypt.hash(`otp_${Date.now()}_${Math.random()}`, 10);
  const inserted = await query(
    `INSERT INTO users (school_id, role_id, user_type, full_name, phone, password_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, school_id, role_id, user_type, full_name, email, phone`,
    [
      school ? school.id : null,
      targetRole.id,
      payload.userType,
      payload.fullName.trim(),
      normalizedPhone,
      randomPassHash,
    ]
  );

  const newUserRow = {
    ...inserted.rows[0],
    school_name: school ? school.name : null,
    school_code: school ? school.code : null,
    school_theme: school ? school.theme_config : {},
    role_name: targetRole.name,
    role_slug: targetRole.slug,
    permissions: targetRole.permissions,
  };

  const token = issueToken(newUserRow);
  return res.status(201).json({
    token,
    isNewUser: true,
    user: formatUserResponse(newUserRow),
  });
});

// Password Login (kept for seeded / password accounts)
router.post('/login', async (req, res) => {
  await ensureDatabaseReady();
  const { identifier, password } = loginSchema.parse(req.body);
  const trimmed = identifier.trim();

  const { rows } = await query(
    `SELECT u.id, u.school_id, u.role_id, u.user_type, u.full_name, u.email, u.phone, u.password_hash, u.is_active,
            r.name AS role_name, r.slug AS role_slug, r.permissions,
            s.name AS school_name, s.code AS school_code, s.is_active AS school_is_active,
            s.theme_config AS school_theme
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE LOWER(u.email) = LOWER($1) OR u.phone = $1
     LIMIT 1`,
    [trimmed]
  );

  if (rows.length === 0) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const user = rows[0];
  if (!user.is_active) {
    return res.status(403).json({ message: 'Account is deactivated' });
  }
  if (user.school_id && user.school_is_active === false) {
    return res.status(403).json({ message: 'School account is suspended' });
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const token = issueToken(user);

  return res.json({
    token,
    user: formatUserResponse(user),
  });
});

router.post('/register-parent', async (req, res) => {
  await ensureDatabaseReady();
  const payload = registerParentSchema.parse(req.body);

  const schoolRes = await query(
    `SELECT id, name, code, theme_config, is_active FROM schools WHERE UPPER(code) = UPPER($1)`,
    [payload.schoolCode.trim()]
  );

  if (schoolRes.rows.length === 0) {
    return res.status(404).json({ message: 'Invalid school code' });
  }
  const school = schoolRes.rows[0];
  if (!school.is_active) {
    return res.status(403).json({ message: 'This school is not active' });
  }

  const roleRes = await query(
    `SELECT id, name, slug, permissions FROM roles WHERE school_id IS NULL AND slug = $1`,
    [SYSTEM_ROLE_SLUGS.PARENT]
  );
  if (roleRes.rows.length === 0) {
    return res.status(500).json({ message: 'Parent system role not seeded' });
  }
  const parentRole = roleRes.rows[0];

  const passwordHash = await bcrypt.hash(payload.password, 10);
  const inserted = await query(
    `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
     VALUES ($1, $2, 'PARENT', $3, $4, $5, $6)
     RETURNING id, school_id, role_id, user_type, full_name, email, phone`,
    [
      school.id,
      parentRole.id,
      payload.fullName.trim(),
      payload.email ? payload.email.trim().toLowerCase() : null,
      payload.phone ? payload.phone.trim() : null,
      passwordHash,
    ]
  );

  const userRow = {
    ...inserted.rows[0],
    school_name: school.name,
    school_code: school.code,
    school_theme: school.theme_config || {},
    role_name: parentRole.name,
    role_slug: parentRole.slug,
    permissions: parentRole.permissions,
  };

  const token = issueToken(userRow);

  return res.status(201).json({
    token,
    user: formatUserResponse(userRow),
  });
});

router.get('/me', authenticate, async (req, res) => {
  return res.json({ user: formatUserResponse(req.user) });
});

module.exports = router;
