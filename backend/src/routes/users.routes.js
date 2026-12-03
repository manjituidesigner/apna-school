const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { query } = require('../config/db');
const { authenticate, requirePermission } = require('../middleware/auth');
const { SYSTEM_ROLE_SLUGS } = require('../constants/permissions');

const router = express.Router();

const createUserSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email().optional(),
  phone: z.string().min(8).optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  userType: z.enum(['STAFF', 'PARENT']).default('STAFF'),
  roleId: z.string().uuid().optional(),
}).refine((data) => data.email || data.phone, {
  message: 'Either email or phone is required',
});

// List users in the current school (or all schools for Super Admin)
router.get('/', authenticate, requirePermission('users:read'), async (req, res) => {
  if (req.user.user_type === 'SUPER_ADMIN') {
    const { rows } = await query(
      `SELECT u.id, u.school_id, u.user_type, u.full_name, u.email, u.phone, u.is_active, u.created_at,
              r.name AS role_name, r.slug AS role_slug, s.name AS school_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN schools s ON s.id = u.school_id
       ORDER BY u.created_at DESC`
    );
    return res.json({ users: rows });
  }

  const { rows } = await query(
    `SELECT u.id, u.school_id, u.user_type, u.full_name, u.email, u.phone, u.is_active, u.created_at,
            r.id AS role_id, r.name AS role_name, r.slug AS role_slug
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.school_id = $1
     ORDER BY u.created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ users: rows });
});

// Create Staff (using any school custom role) or Parent
router.post('/', authenticate, requirePermission('users:manage'), async (req, res) => {
  if (!req.user.school_id) {
    return res.status(400).json({ message: 'School context is required' });
  }

  const data = createUserSchema.parse(req.body);
  let targetRoleId = data.roleId;

  if (data.userType === 'PARENT') {
    const parentRole = await query(
      `SELECT id FROM roles WHERE school_id IS NULL AND slug = $1`,
      [SYSTEM_ROLE_SLUGS.PARENT]
    );
    targetRoleId = parentRole.rows[0]?.id;
  } else {
    if (!targetRoleId) {
      return res.status(400).json({ message: 'roleId is required for STAFF users' });
    }
    const roleCheck = await query(
      `SELECT id FROM roles WHERE id = $1 AND school_id = $2`,
      [targetRoleId, req.user.school_id]
    );
    if (roleCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Selected role does not belong to your school' });
    }
  }

  const passwordHash = await bcrypt.hash(data.password, 10);
  const { rows } = await query(
    `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, school_id, role_id, user_type, full_name, email, phone, is_active, created_at`,
    [
      req.user.school_id,
      targetRoleId,
      data.userType,
      data.fullName.trim(),
      data.email ? data.email.trim().toLowerCase() : null,
      data.phone ? data.phone.trim() : null,
      passwordHash,
    ]
  );

  return res.status(201).json({ user: rows[0] });
});

// Toggle user active status
router.patch('/:id/status', authenticate, requirePermission('users:manage'), async (req, res) => {
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);

  const whereClause = req.user.user_type === 'SUPER_ADMIN'
    ? `id = $2`
    : `id = $2 AND school_id = $3`;
  const params = req.user.user_type === 'SUPER_ADMIN'
    ? [isActive, req.params.id]
    : [isActive, req.params.id, req.user.school_id];

  const { rows } = await query(
    `UPDATE users SET is_active = $1, updated_at = NOW() WHERE ${whereClause}
     RETURNING id, full_name, is_active`,
    params
  );

  if (rows.length === 0) {
    return res.status(404).json({ message: 'User not found' });
  }
  return res.json({ user: rows[0] });
});

module.exports = router;
