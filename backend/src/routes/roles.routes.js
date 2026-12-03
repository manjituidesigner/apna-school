const express = require('express');
const { z } = require('zod');
const { query } = require('../config/db');
const { authenticate, requirePermission } = require('../middleware/auth');
const { AVAILABLE_PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

const roleSchema = z.object({
  name: z.string().min(2, 'Role name must be at least 2 characters').max(60),
  description: z.string().max(250).optional(),
  permissions: z.array(z.string()).default([]),
});

function toSlug(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Get available permissions catalog + school custom roles
router.get('/', authenticate, requirePermission('roles:manage'), async (req, res) => {
  const schoolId = req.user.user_type === 'SUPER_ADMIN' ? req.query.schoolId || null : req.user.school_id;

  if (!schoolId) {
    return res.json({ roles: [], availablePermissions: AVAILABLE_PERMISSIONS });
  }

  const { rows } = await query(
    `SELECT r.*,
            (SELECT COUNT(*)::int FROM users u WHERE u.role_id = r.id) AS user_count
     FROM roles r
     WHERE r.school_id = $1
     ORDER BY r.created_at ASC`,
    [schoolId]
  );

  return res.json({
    roles: rows,
    availablePermissions: AVAILABLE_PERMISSIONS,
  });
});

// Create a custom role for the school (e.g., Teacher, Library, Admin, Accountant)
router.post('/', authenticate, requirePermission('roles:manage'), async (req, res) => {
  if (!req.user.school_id) {
    return res.status(400).json({ message: 'Only school admins can create school roles' });
  }

  const data = roleSchema.parse(req.body);
  const slug = toSlug(data.name);
  if (!slug) {
    return res.status(400).json({ message: 'Invalid role name' });
  }

  const validKeys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
  const filteredPermissions = data.permissions.filter((p) => validKeys.has(p));

  const { rows } = await query(
    `INSERT INTO roles (school_id, name, slug, description, is_system, permissions)
     VALUES ($1, $2, $3, $4, FALSE, $5::jsonb)
     RETURNING *`,
    [
      req.user.school_id,
      data.name.trim(),
      slug,
      data.description?.trim() || null,
      JSON.stringify(filteredPermissions),
    ]
  );

  return res.status(201).json({ role: rows[0] });
});

// Update a custom role
router.patch('/:id', authenticate, requirePermission('roles:manage'), async (req, res) => {
  const data = roleSchema.partial().parse(req.body);

  const existing = await query(
    `SELECT * FROM roles WHERE id = $1 AND school_id = $2 AND is_system = FALSE`,
    [req.params.id, req.user.school_id]
  );
  if (existing.rows.length === 0) {
    return res.status(404).json({ message: 'Custom role not found' });
  }

  const current = existing.rows[0];
  const nextName = data.name ? data.name.trim() : current.name;
  const nextSlug = data.name ? toSlug(data.name) : current.slug;
  const nextDesc = data.description !== undefined ? data.description.trim() : current.description;

  const validKeys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
  const nextPermissions = data.permissions
    ? data.permissions.filter((p) => validKeys.has(p))
    : current.permissions;

  const { rows } = await query(
    `UPDATE roles
     SET name = $1, slug = $2, description = $3, permissions = $4::jsonb, updated_at = NOW()
     WHERE id = $5
     RETURNING *`,
    [nextName, nextSlug, nextDesc, JSON.stringify(nextPermissions), req.params.id]
  );

  return res.json({ role: rows[0] });
});

// Delete a custom role (only if no users are assigned)
router.delete('/:id', authenticate, requirePermission('roles:manage'), async (req, res) => {
  const usage = await query(
    `SELECT COUNT(*)::int AS count FROM users WHERE role_id = $1`,
    [req.params.id]
  );
  if (usage.rows[0].count > 0) {
    return res.status(409).json({ message: 'Cannot delete role while users are assigned to it' });
  }

  const { rowCount } = await query(
    `DELETE FROM roles WHERE id = $1 AND school_id = $2 AND is_system = FALSE`,
    [req.params.id, req.user.school_id]
  );

  if (rowCount === 0) {
    return res.status(404).json({ message: 'Custom role not found' });
  }
  return res.json({ deleted: true });
});

module.exports = router;
