const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requireUserType } = require('../middleware/auth');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

const CATEGORIES = ['ACADEMIC', 'ADMINISTRATIVE', 'OPERATIONAL', 'SUPPORT', 'OTHER'];

const departmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name is required').max(100),
  code: z.string().trim().max(40).optional().nullable(),
  category: z.enum(CATEGORIES).default('ACADEMIC'),
  parentDepartmentId: z.string().uuid().optional().nullable(),
  description: z.string().max(400).optional().nullable(),
  icon: z.string().max(40).default('Building2'),
  accentColor: z.string().max(20).default('#2563EB'),
  contactEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  contactPhone: z.string().trim().max(30).optional().nullable(),
  officeLocation: z.string().trim().max(120).optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).default('ACTIVE'),
});

// 1. GET /api/v1/school/departments/summary
router.get('/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [deptRes, headsRes, empRes, noHeadRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active
       FROM departments WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(DISTINCT department_id)::int AS heads
       FROM department_head_assignments
       WHERE school_id = $1 AND status = 'ACTIVE'`,
      [schoolId]
    ),
    query(
      `SELECT
         (SELECT COUNT(DISTINCT employee_id)::int FROM department_employees WHERE school_id = $1 AND status = 'ACTIVE') AS assigned,
         (SELECT COUNT(*)::int FROM users WHERE school_id = $1 AND is_active = TRUE AND user_type IN ('STAFF', 'SCHOOL_SUPER_ADMIN')) AS total_staff`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS without_heads
       FROM departments d
       WHERE d.school_id = $1 AND d.status = 'ACTIVE'
         AND NOT EXISTS (
           SELECT 1 FROM department_head_assignments h
           WHERE h.department_id = d.id AND h.status = 'ACTIVE'
         )`,
      [schoolId]
    ),
  ]);

  const assigned = empRes.rows[0]?.assigned ?? 0;
  const totalStaff = empRes.rows[0]?.total_staff ?? 0;

  return res.json({
    summary: {
      totalDepartments: deptRes.rows[0]?.total ?? 0,
      activeDepartments: deptRes.rows[0]?.active ?? 0,
      totalHeads: headsRes.rows[0]?.heads ?? 0,
      assignedEmployees: assigned,
      unassignedEmployees: Math.max(0, totalStaff - assigned),
      departmentsWithoutHeads: noHeadRes.rows[0]?.without_heads ?? 0,
    },
  });
});

// 2. GET /api/v1/school/departments/organization-tree
router.get('/organization-tree', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const { rows } = await query(
    `SELECT d.id, d.parent_department_id, d.name, d.code, d.category, d.accent_color, d.status,
            u.full_name AS head_name,
            (SELECT COUNT(*)::int FROM department_employees de WHERE de.department_id = d.id AND de.status = 'ACTIVE') AS employee_count
     FROM departments d
     LEFT JOIN department_head_assignments ha ON ha.department_id = d.id AND ha.status = 'ACTIVE' AND ha.is_primary = TRUE
     LEFT JOIN users u ON u.id = ha.employee_id
     WHERE d.school_id = $1 AND d.status <> 'ARCHIVED'
     ORDER BY d.name ASC`,
    [schoolId]
  );

  const map = {};
  const roots = [];
  for (const r of rows) {
    map[r.id] = { ...r, children: [] };
  }
  for (const r of rows) {
    if (r.parent_department_id && map[r.parent_department_id]) {
      map[r.parent_department_id].children.push(map[r.id]);
    } else {
      roots.push(map[r.id]);
    }
  }

  return res.json({ tree: roots });
});

// 3. GET /api/v1/school/departments
router.get('/', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

  const conditions = ['d.school_id = $1'];
  const params = [schoolId];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(d.name ILIKE $${params.length} OR COALESCE(d.code, '') ILIKE $${params.length})`);
  }
  if (category && CATEGORIES.includes(category)) {
    params.push(category);
    conditions.push(`d.category = $${params.length}`);
  }
  if (status && ['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(status)) {
    params.push(status);
    conditions.push(`d.status = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT d.*,
            p.name AS parent_name,
            u.full_name AS head_name,
            (SELECT COUNT(*)::int FROM department_employees de WHERE de.department_id = d.id AND de.status = 'ACTIVE') AS employee_count
     FROM departments d
     LEFT JOIN departments p ON p.id = d.parent_department_id
     LEFT JOIN department_head_assignments ha ON ha.department_id = d.id AND ha.status = 'ACTIVE' AND ha.is_primary = TRUE
     LEFT JOIN users u ON u.id = ha.employee_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY d.name ASC`,
    params
  );

  return res.json({ departments: rows });
});

// 4. GET /api/v1/school/departments/:id
router.get('/:id', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const deptRes = await query(
    `SELECT d.*, p.name AS parent_name
     FROM departments d
     LEFT JOIN departments p ON p.id = d.parent_department_id
     WHERE d.id = $1 AND d.school_id = $2 LIMIT 1`,
    [req.params.id, schoolId]
  );
  if (deptRes.rows.length === 0) return res.status(404).json({ message: 'Department not found' });

  const [headRes, empRes, respRes] = await Promise.all([
    query(
      `SELECT ha.*, u.full_name, u.phone, u.email, r.name AS role_name
       FROM department_head_assignments ha
       JOIN users u ON u.id = ha.employee_id
       JOIN roles r ON r.id = u.role_id
       WHERE ha.department_id = $1 AND ha.status = 'ACTIVE'
       ORDER BY ha.is_primary DESC, ha.assigned_at DESC`,
      [req.params.id]
    ),
    query(
      `SELECT de.*, u.full_name, u.phone, u.email, r.name AS role_name
       FROM department_employees de
       JOIN users u ON u.id = de.employee_id
       JOIN roles r ON r.id = u.role_id
       WHERE de.department_id = $1 AND de.status = 'ACTIVE'
       ORDER BY u.full_name ASC`,
      [req.params.id]
    ),
    query(
      `SELECT * FROM department_responsibilities
       WHERE department_id = $1 AND status = 'ACTIVE'
       ORDER BY created_at ASC`,
      [req.params.id]
    ),
  ]);

  return res.json({
    department: deptRes.rows[0],
    heads: headRes.rows,
    employees: empRes.rows,
    responsibilities: respRes.rows,
  });
});

// 5. POST /api/v1/school/departments
router.post('/', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = departmentSchema.parse(req.body);
  const schoolId = req.user.school_id;

  if (data.code) {
    const dup = await query(
      `SELECT id FROM departments WHERE school_id = $1 AND LOWER(code) = LOWER($2) LIMIT 1`,
      [schoolId, data.code]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({ message: `Department code "${data.code}" already exists` });
    }
  }

  const { rows } = await query(
    `INSERT INTO departments (
       school_id, parent_department_id, name, code, category, description,
       icon, accent_color, contact_email, contact_phone, office_location, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING *`,
    [
      schoolId,
      data.parentDepartmentId || null,
      data.name,
      data.code || null,
      data.category,
      data.description || null,
      data.icon,
      data.accentColor,
      data.contactEmail || null,
      data.contactPhone || null,
      data.officeLocation || null,
      data.status,
    ]
  );

  return res.status(201).json({ department: rows[0] });
});

// 6. PUT /api/v1/school/departments/:id
router.put('/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = departmentSchema.parse(req.body);

  if (data.parentDepartmentId && data.parentDepartmentId === req.params.id) {
    return res.status(400).json({ message: 'Department cannot be its own parent' });
  }

  const { rows } = await query(
    `UPDATE departments
     SET parent_department_id = $1, name = $2, code = $3, category = $4,
         description = $5, icon = $6, accent_color = $7, contact_email = $8,
         contact_phone = $9, office_location = $10, status = $11, updated_at = NOW()
     WHERE id = $12 AND school_id = $13
     RETURNING *`,
    [
      data.parentDepartmentId || null,
      data.name,
      data.code || null,
      data.category,
      data.description || null,
      data.icon,
      data.accentColor,
      data.contactEmail || null,
      data.contactPhone || null,
      data.officeLocation || null,
      data.status,
      req.params.id,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Department not found' });
  return res.json({ department: rows[0] });
});

// 7. PATCH /api/v1/school/departments/:id/status
router.patch('/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE departments SET status = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [status, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Department not found' });
  return res.json({ department: rows[0] });
});

// 8. DELETE /api/v1/school/departments/:id
router.delete('/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `DELETE FROM departments WHERE id = $1 AND school_id = $2 RETURNING id`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Department not found' });
  return res.json({ deleted: true });
});

// 9. GET /api/v1/school/departments/:id/employees
router.get('/:id/employees', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT de.*, u.full_name, u.phone, u.email, r.name AS role_name
     FROM department_employees de
     JOIN users u ON u.id = de.employee_id
     JOIN roles r ON r.id = u.role_id
     WHERE de.department_id = $1 AND de.school_id = $2 AND de.status = 'ACTIVE'
     ORDER BY u.full_name ASC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ employees: rows });
});

// 10. POST /api/v1/school/departments/:id/employees
router.post('/:id/employees', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.body);
  const schoolId = req.user.school_id;

  const empCheck = await query(
    `SELECT id FROM users WHERE id = $1 AND school_id = $2 AND is_active = TRUE`,
    [employeeId, schoolId]
  );
  if (empCheck.rows.length === 0) {
    return res.status(404).json({ message: 'Active school employee not found' });
  }

  const { rows } = await query(
    `INSERT INTO department_employees (school_id, department_id, employee_id, status)
     VALUES ($1, $2, $3, 'ACTIVE')
     ON CONFLICT (department_id, employee_id) WHERE status = 'ACTIVE' DO NOTHING
     RETURNING *`,
    [schoolId, req.params.id, employeeId]
  );

  return res.status(201).json({ assignment: rows[0] || { employee_id: employeeId } });
});

// 11. DELETE /api/v1/school/departments/:id/employees/:employeeId
router.delete('/:id/employees/:employeeId', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `UPDATE department_employees SET status = 'ENDED', ended_at = NOW()
     WHERE department_id = $1 AND employee_id = $2 AND school_id = $3 AND status = 'ACTIVE'`,
    [req.params.id, req.params.employeeId, req.user.school_id]
  );
  return res.json({ removed: true });
});

// 12. PUT /api/v1/school/departments/:id/head
router.put('/:id/head', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.body);
  const schoolId = req.user.school_id;

  const empCheck = await query(
    `SELECT id, full_name FROM users WHERE id = $1 AND school_id = $2 AND is_active = TRUE`,
    [employeeId, schoolId]
  );
  if (empCheck.rows.length === 0) {
    return res.status(404).json({ message: 'Eligible active employee not found in your school' });
  }

  const head = await withTransaction(async (client) => {
    await client.query(
      `UPDATE department_head_assignments
       SET status = 'ENDED', ended_at = NOW()
       WHERE department_id = $1 AND school_id = $2 AND is_primary = TRUE AND status = 'ACTIVE'`,
      [req.params.id, schoolId]
    );

    const ins = await client.query(
      `INSERT INTO department_head_assignments (school_id, department_id, employee_id, is_primary, status)
       VALUES ($1, $2, $3, TRUE, 'ACTIVE')
       RETURNING *`,
      [schoolId, req.params.id, employeeId]
    );

    return ins.rows[0];
  });

  return res.json({ head, employee: empCheck.rows[0] });
});

// 13. DELETE /api/v1/school/departments/:id/head
router.delete('/:id/head', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `UPDATE department_head_assignments
     SET status = 'ENDED', ended_at = NOW()
     WHERE department_id = $1 AND school_id = $2 AND status = 'ACTIVE'`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ removed: true });
});

// 14. GET /api/v1/school/departments/:id/history
router.get('/:id/history', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT ha.*, u.full_name AS employee_name
     FROM department_head_assignments ha
     JOIN users u ON u.id = ha.employee_id
     WHERE ha.department_id = $1 AND ha.school_id = $2
     ORDER BY ha.assigned_at DESC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ history: rows });
});

// 15. Responsibilities
router.post('/:id/responsibilities', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { title, description } = z
    .object({
      title: z.string().trim().min(2).max(150),
      description: z.string().max(400).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO department_responsibilities (school_id, department_id, title, description)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.user.school_id, req.params.id, title, description || null]
  );
  return res.status(201).json({ responsibility: rows[0] });
});

router.delete('/:id/responsibilities/:respId', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `DELETE FROM department_responsibilities WHERE id = $1 AND department_id = $2 AND school_id = $3`,
    [req.params.respId, req.params.id, req.user.school_id]
  );
  return res.json({ deleted: true });
});

module.exports = router;
