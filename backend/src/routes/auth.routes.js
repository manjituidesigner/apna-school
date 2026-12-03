const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { query } = require('../config/db');
const env = require('../config/env');
const { authenticate } = require('../middleware/auth');
const { SYSTEM_ROLE_SLUGS } = require('../constants/permissions');

const router = express.Router();

const loginSchema = z.object({
  identifier: z.string().min(3, 'Email or phone is required'),
  password: z.string().min(4, 'Password is required'),
});

const registerParentSchema = z.object({
  schoolCode: z.string().min(2, 'School code is required'),
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email().optional(),
  phone: z.string().min(8).optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
}).refine((data) => data.email || data.phone, {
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

router.post('/login', async (req, res) => {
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

  const token = jwt.sign(
    { sub: user.id, userType: user.user_type, schoolId: user.school_id },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return res.json({
    token,
    user: formatUserResponse(user),
  });
});

router.post('/register-parent', async (req, res) => {
  const payload = registerParentSchema.parse(req.body);

  const schoolRes = await query(
    `SELECT id, name, code, is_active FROM schools WHERE UPPER(code) = UPPER($1)`,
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
    role_name: parentRole.name,
    role_slug: parentRole.slug,
    permissions: parentRole.permissions,
  };

  const token = jwt.sign(
    { sub: userRow.id, userType: userRow.user_type, schoolId: userRow.school_id },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return res.status(201).json({
    token,
    user: formatUserResponse(userRow),
  });
});

router.get('/me', authenticate, async (req, res) => {
  return res.json({ user: formatUserResponse(req.user) });
});

module.exports = router;
