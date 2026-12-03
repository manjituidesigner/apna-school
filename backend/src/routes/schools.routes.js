const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { authenticate, requireUserType } = require('../middleware/auth');
const { SYSTEM_ROLE_SLUGS } = require('../constants/permissions');

const router = express.Router();

const createSchoolSchema = z.object({
  name: z.string().min(2, 'School name is required'),
  code: z.string().min(2).max(20, 'School code must be 2-20 characters'),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  adminFullName: z.string().min(2, 'School Super Admin name is required'),
  adminEmail: z.string().email('Valid admin email is required'),
  adminPhone: z.string().optional(),
  adminPassword: z.string().min(6, 'Admin password must be at least 6 characters'),
});

// Super Admin: list all schools
router.get('/', authenticate, requireUserType('SUPER_ADMIN'), async (req, res) => {
  const { rows } = await query(
    `SELECT s.*,
            (SELECT COUNT(*)::int FROM users u WHERE u.school_id = s.id) AS total_users
     FROM schools s
     ORDER BY s.created_at DESC`
  );
  return res.json({ schools: rows });
});

// Super Admin: onboard a new school + its School Super Admin
router.post('/', authenticate, requireUserType('SUPER_ADMIN'), async (req, res) => {
  const data = createSchoolSchema.parse(req.body);

  const result = await withTransaction(async (client) => {
    const roleRes = await client.query(
      `SELECT id FROM roles WHERE school_id IS NULL AND slug = $1`,
      [SYSTEM_ROLE_SLUGS.SCHOOL_SUPER_ADMIN]
    );
    if (roleRes.rows.length === 0) {
      const err = new Error('School Super Admin system role not seeded');
      err.status = 500;
      throw err;
    }
    const schoolAdminRoleId = roleRes.rows[0].id;

    const schoolRes = await client.query(
      `INSERT INTO schools (name, code, email, phone, address)
       VALUES ($1, UPPER($2), $3, $4, $5)
       RETURNING *`,
      [
        data.name.trim(),
        data.code.trim(),
        data.email?.trim() || null,
        data.phone?.trim() || null,
        data.address?.trim() || null,
      ]
    );
    const school = schoolRes.rows[0];

    const passwordHash = await bcrypt.hash(data.adminPassword, 10);
    const adminRes = await client.query(
      `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
       VALUES ($1, $2, 'SCHOOL_SUPER_ADMIN', $3, $4, $5, $6)
       RETURNING id, full_name, email, phone, user_type`,
      [
        school.id,
        schoolAdminRoleId,
        data.adminFullName.trim(),
        data.adminEmail.trim().toLowerCase(),
        data.adminPhone?.trim() || null,
        passwordHash,
      ]
    );

    return { school, schoolSuperAdmin: adminRes.rows[0] };
  });

  return res.status(201).json(result);
});

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a 6-digit hex color like #2563EB');

const themeConfigSchema = z.object({
  primary: hexColor.optional(),
  primaryDark: hexColor.optional(),
  primaryLight: hexColor.optional(),
  headerBg: hexColor.optional(),
  headerText: hexColor.optional(),
  buttonBg: hexColor.optional(),
  buttonText: hexColor.optional(),
  background: hexColor.optional(),
  surface: hexColor.optional(),
  text: hexColor.optional(),
  textMuted: hexColor.optional(),
});

// Public or Authenticated: Get school theme by ?code=SCHOOLCODE
router.get('/theme', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  if (!code) {
    return res.json({ theme: {} });
  }
  const { rows } = await query(
    `SELECT name, code, theme_config FROM schools WHERE UPPER(code) = UPPER($1) AND is_active = TRUE`,
    [code]
  );
  if (rows.length === 0) {
    return res.status(404).json({ message: 'School not found' });
  }
  return res.json({
    schoolName: rows[0].name,
    schoolCode: rows[0].code,
    theme: rows[0].theme_config || {},
  });
});

// School Super Admin (or Platform Super Admin): Update school brand theme colors
router.patch('/theme', authenticate, requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const { schoolId: bodySchoolId, theme } = z
    .object({
      schoolId: z.string().uuid().optional(),
      theme: themeConfigSchema,
    })
    .parse(req.body);

  const targetSchoolId = req.user.user_type === 'SUPER_ADMIN' ? bodySchoolId : req.user.school_id;
  if (!targetSchoolId) {
    return res.status(400).json({ message: 'School ID is required' });
  }

  const { rows } = await query(
    `UPDATE schools
     SET theme_config = COALESCE(theme_config, '{}'::jsonb) || $1::jsonb,
         updated_at = NOW()
     WHERE id = $2
     RETURNING id, name, code, theme_config`,
    [JSON.stringify(theme), targetSchoolId]
  );

  if (rows.length === 0) {
    return res.status(404).json({ message: 'School not found' });
  }

  return res.json({ school: rows[0], theme: rows[0].theme_config });
});

// Super Admin: toggle school active status
router.patch('/:id/status', authenticate, requireUserType('SUPER_ADMIN'), async (req, res) => {
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
  const { rows } = await query(
    `UPDATE schools SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [isActive, req.params.id]
  );
  if (rows.length === 0) {
    return res.status(404).json({ message: 'School not found' });
  }
  return res.json({ school: rows[0] });
});

module.exports = router;
