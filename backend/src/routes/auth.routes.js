const crypto = require('crypto');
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

const USER_TYPES = ['SUPER_ADMIN', 'SCHOOL_SUPER_ADMIN', 'STAFF', 'PARENT', 'STUDENT'];

const loginSchema = z.object({
  identifier: z.string().min(3, 'Email or phone is required'),
  password: z.string().min(4, 'Password is required'),
});

const requestOtpSchema = z.object({
  phone: z.string().trim().min(10, 'Enter a valid 10-digit mobile number').max(15),
  countryCode: z.string().trim().default('+91'),
  userType: z.enum(USER_TYPES).default('PARENT'),
});

const verifyOtpSchema = z
  .object({
    challengeId: z.string().uuid().optional(),
    phone: z.string().trim().min(10).max(15).optional(),
    otp: z.string().trim().length(6, 'Enter 6-digit OTP'),
    fullName: z.string().trim().min(2, 'Full name is required').optional(),
    userType: z.enum(USER_TYPES).default('PARENT'),
    schoolCode: z.string().trim().optional(),
  })
  .refine((d) => d.challengeId || d.phone, {
    message: 'Either challengeId or phone is required',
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

function hashValue(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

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

function issueAccessToken(userRow) {
  return jwt.sign(
    { sub: userRow.id, userType: userRow.user_type, schoolId: userRow.school_id },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

async function issueRefreshToken(userId) {
  const rawToken = crypto.randomBytes(40).toString('hex');
  const tokenHash = hashValue(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  );
  return rawToken;
}

async function handleOtpRequest(req, res) {
  await ensureDatabaseReady();
  const payload = requestOtpSchema.parse(req.body);
  const normalizedPhone = payload.phone.replace(/\s+/g, '');

  // Rate limit: check recent active OTP cooldown
  const recent = await query(
    `SELECT resend_after FROM otp_verifications
     WHERE phone = $1 AND verified = FALSE AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [normalizedPhone]
  );
  if (recent.rows.length > 0 && new Date(recent.rows[0].resend_after) > new Date()) {
    const waitSec = Math.ceil((new Date(recent.rows[0].resend_after) - new Date()) / 1000);
    return res.status(429).json({ message: `Please wait ${waitSec}s before requesting another OTP` });
  }

  const existingUser = await query(
    `SELECT id, full_name, user_type, is_active FROM users WHERE phone = $1 LIMIT 1`,
    [normalizedPhone]
  );

  if (existingUser.rows.length > 0 && !existingUser.rows[0].is_active) {
    return res.status(403).json({ message: 'Account is deactivated' });
  }

  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const otpHash = hashValue(otpCode);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const resendAfter = new Date(Date.now() + 30 * 1000);

  await query(`UPDATE otp_verifications SET verified = TRUE WHERE phone = $1 AND verified = FALSE`, [
    normalizedPhone,
  ]);

  const inserted = await query(
    `INSERT INTO otp_verifications (phone, country_code, otp_code, otp_hash, user_type, expires_at, resend_after)
     VALUES ($1, $2, '', $3, $4, $5, $6)
     RETURNING id`,
    [normalizedPhone, payload.countryCode, otpHash, payload.userType, expiresAt, resendAfter]
  );

  return res.json({
    success: true,
    challengeId: inserted.rows[0].id,
    phone: normalizedPhone,
    isNewUser: existingUser.rows.length === 0,
    resendCooldownSeconds: 30,
    ...(env.exposeDevOtp ? { devOtp: otpCode } : {}),
    message: 'OTP generated successfully',
  });
}

// Step 1: Request / Send / Resend OTP
router.post('/request-otp', handleOtpRequest);
router.post('/send-otp', handleOtpRequest);
router.post('/resend-otp', handleOtpRequest);

// Step 2: Verify OTP -> Login existing user OR Register new user in PostgreSQL
router.post('/verify-otp', async (req, res) => {
  await ensureDatabaseReady();
  const payload = verifyOtpSchema.parse(req.body);
  const normalizedPhone = payload.phone ? payload.phone.replace(/\s+/g, '') : null;

  const otpRes = payload.challengeId
    ? await query(
        `SELECT id, phone, otp_code, otp_hash, attempts, max_attempts, expires_at
         FROM otp_verifications
         WHERE id = $1 AND verified = FALSE
         LIMIT 1`,
        [payload.challengeId]
      )
    : await query(
        `SELECT id, phone, otp_code, otp_hash, attempts, max_attempts, expires_at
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

  if (otpRecord.attempts >= otpRecord.max_attempts) {
    return res.status(429).json({ message: 'Too many wrong attempts. Please request a new OTP.' });
  }

  const incomingHash = hashValue(payload.otp);
  const matches = otpRecord.otp_hash
    ? otpRecord.otp_hash === incomingHash
    : otpRecord.otp_code === payload.otp;

  if (!matches) {
    await query(`UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = $1`, [otpRecord.id]);
    return res.status(400).json({ message: 'Invalid OTP code. Please check and try again.' });
  }

  await query(`UPDATE otp_verifications SET verified = TRUE WHERE id = $1`, [otpRecord.id]);

  const targetPhone = normalizedPhone || otpRecord.phone;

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
    [targetPhone]
  );

  if (existingRes.rows.length > 0) {
    const existingUser = existingRes.rows[0];
    if (!existingUser.is_active) {
      return res.status(403).json({ message: 'Account is deactivated' });
    }
    if (existingUser.school_id && existingUser.school_is_active === false) {
      return res.status(403).json({ message: 'School account is suspended' });
    }
    const token = issueAccessToken(existingUser);
    const refreshToken = await issueRefreshToken(existingUser.id);
    return res.json({
      token,
      refreshToken,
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
  } else if (payload.userType === 'STUDENT') {
    const r = await query(
      `SELECT id, name, slug, permissions FROM roles WHERE school_id IS NULL AND slug = $1 LIMIT 1`,
      [SYSTEM_ROLE_SLUGS.STUDENT]
    );
    targetRole = r.rows[0];
    if (!targetRole) {
      const created = await query(
        `INSERT INTO roles (school_id, name, slug, description, is_system, permissions)
         VALUES (NULL, 'Student', $1, 'Student portal', TRUE, '["students:read"]'::jsonb)
         RETURNING id, name, slug, permissions`,
        [SYSTEM_ROLE_SLUGS.STUDENT]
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
      targetPhone,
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

  const token = issueAccessToken(newUserRow);
  const refreshToken = await issueRefreshToken(newUserRow.id);
  return res.status(201).json({
    token,
    refreshToken,
    isNewUser: true,
    user: formatUserResponse(newUserRow),
  });
});

// Refresh rotating token
router.post('/refresh-token', async (req, res) => {
  await ensureDatabaseReady();
  const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
  const tokenHash = hashValue(refreshToken);

  const { rows } = await query(
    `SELECT rt.id AS rt_id, rt.expires_at, rt.revoked_at,
            u.id, u.school_id, u.role_id, u.user_type, u.full_name, u.email, u.phone, u.is_active,
            r.name AS role_name, r.slug AS role_slug, r.permissions,
            s.name AS school_name, s.code AS school_code, s.theme_config AS school_theme
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE rt.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0 || rows[0].revoked_at || new Date(rows[0].expires_at) < new Date()) {
    return res.status(401).json({ message: 'Invalid or expired refresh token' });
  }

  const row = rows[0];
  await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1`, [row.rt_id]);

  const token = issueAccessToken(row);
  const nextRefreshToken = await issueRefreshToken(row.id);

  return res.json({
    token,
    refreshToken: nextRefreshToken,
    user: formatUserResponse(row),
  });
});

// Logout & revoke refresh token
router.post('/logout', async (req, res) => {
  const { refreshToken } = req.body || {};
  if (typeof refreshToken === 'string' && refreshToken.length > 0) {
    await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1`, [
      hashValue(refreshToken),
    ]).catch(() => {});
  }
  return res.json({ success: true });
});

// Password Login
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

  const token = issueAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  return res.json({
    token,
    refreshToken,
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

  const token = issueAccessToken(userRow);
  const refreshToken = await issueRefreshToken(userRow.id);

  return res.status(201).json({
    token,
    refreshToken,
    user: formatUserResponse(userRow),
  });
});

router.get('/me', authenticate, async (req, res) => {
  return res.json({ user: formatUserResponse(req.user) });
});

module.exports = router;
