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

const CATEGORIES = [
  'LEADERSHIP',
  'TEACHING',
  'ADMINISTRATIVE',
  'ACCOUNTS',
  'HR',
  'TECHNICAL',
  'TRANSPORT',
  'LIBRARY',
  'CANTEEN',
  'SECURITY',
  'SUPPORT',
  'OTHER',
];

const designationSchema = z.object({
  name: z.string().trim().min(2, 'Designation name is required').max(100),
  code: z.string().trim().max(40).optional().nullable(),
  category: z.enum(CATEGORIES).default('TEACHING'),
  description: z.string().max(400).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  gradeId: z.string().uuid().optional().nullable(),
  reportingDesignationId: z.string().uuid().optional().nullable(),
  employmentCategory: z.string().max(40).default('PERMANENT'),
  isTeaching: z.boolean().default(true),
  responsibilities: z.string().max(600).optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).default('ACTIVE'),
});

// ==================== DESIGNATION GRADES ====================

router.get('/designation-grades', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM designation_grades WHERE school_id = $1 ORDER BY display_order ASC, name ASC`,
    [req.user.school_id]
  );
  return res.json({ grades: rows });
});

router.post('/designation-grades', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(100),
      code: z.string().trim().max(40).optional().nullable(),
      displayOrder: z.coerce.number().int().min(1).default(1),
      description: z.string().max(300).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO designation_grades (school_id, name, code, display_order, description)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.user.school_id, data.name, data.code || null, data.displayOrder, data.description || null]
  );
  return res.status(201).json({ grade: rows[0] });
});

router.put('/designation-grades/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(100),
      code: z.string().trim().max(40).optional().nullable(),
      displayOrder: z.coerce.number().int().min(1).default(1),
      description: z.string().max(300).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `UPDATE designation_grades
     SET name = $1, code = $2, display_order = $3, description = $4, updated_at = NOW()
     WHERE id = $5 AND school_id = $6 RETURNING *`,
    [data.name, data.code || null, data.displayOrder, data.description || null, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Grade not found' });
  return res.json({ grade: rows[0] });
});

// ==================== DESIGNATIONS ====================

// 1. GET /api/v1/school/designations/summary
router.get('/designations/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [desigRes, empRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
         COUNT(*) FILTER (WHERE is_teaching = TRUE AND status = 'ACTIVE')::int AS teaching,
         COUNT(*) FILTER (WHERE is_teaching = FALSE AND status = 'ACTIVE')::int AS non_teaching,
         COUNT(*) FILTER (WHERE status = 'ACTIVE' AND NOT EXISTS (
           SELECT 1 FROM employees e WHERE e.designation_id = d.id AND e.status IN ('ACTIVE', 'PROBATION')
         ))::int AS unassigned
       FROM designations d
       WHERE d.school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS assigned
       FROM employees
       WHERE school_id = $1 AND designation_id IS NOT NULL AND status IN ('ACTIVE', 'PROBATION')`,
      [schoolId]
    ),
  ]);

  const d = desigRes.rows[0] || {};
  return res.json({
    summary: {
      totalDesignations: d.total ?? 0,
      activeDesignations: d.active ?? 0,
      teachingDesignations: d.teaching ?? 0,
      nonTeachingDesignations: d.non_teaching ?? 0,
      employeesAssigned: empRes.rows[0]?.assigned ?? 0,
      unassignedDesignations: d.unassigned ?? 0,
    },
  });
});

// 2. GET /api/v1/school/designations/hierarchy
router.get('/designations/hierarchy', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const { rows } = await query(
    `SELECT d.id, d.name, d.code, d.category, d.is_teaching, d.reporting_designation_id,
            g.name AS grade_name, dept.name AS department_name,
            (SELECT COUNT(*)::int FROM employees e WHERE e.designation_id = d.id AND e.status IN ('ACTIVE', 'PROBATION')) AS employee_count
     FROM designations d
     LEFT JOIN designation_grades g ON g.id = d.grade_id
     LEFT JOIN departments dept ON dept.id = d.department_id
     WHERE d.school_id = $1 AND d.status <> 'ARCHIVED'
     ORDER BY COALESCE(g.display_order, 99) ASC, d.name ASC`,
    [schoolId]
  );

  const map = {};
  const roots = [];
  for (const r of rows) map[r.id] = { ...r, children: [] };
  for (const r of rows) {
    if (r.reporting_designation_id && map[r.reporting_designation_id]) {
      map[r.reporting_designation_id].children.push(map[r.id]);
    } else {
      roots.push(map[r.id]);
    }
  }
  return res.json({ hierarchy: roots });
});

// 3. GET /api/v1/school/designations
router.get('/designations', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
  const isTeaching = req.query.isTeaching;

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
  if (isTeaching === 'true' || isTeaching === 'false') {
    params.push(isTeaching === 'true');
    conditions.push(`d.is_teaching = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT d.*,
            dept.name AS department_name,
            g.name AS grade_name,
            rep.name AS reporting_to_name,
            (SELECT COUNT(*)::int FROM employees e WHERE e.designation_id = d.id AND e.status IN ('ACTIVE', 'PROBATION')) AS employee_count
     FROM designations d
     LEFT JOIN departments dept ON dept.id = d.department_id
     LEFT JOIN designation_grades g ON g.id = d.grade_id
     LEFT JOIN designations rep ON rep.id = d.reporting_designation_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY COALESCE(g.display_order, 99) ASC, d.name ASC`,
    params
  );

  return res.json({ designations: rows });
});

// 4. GET /api/v1/school/designations/:id
router.get('/designations/:id', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const desigRes = await query(
    `SELECT d.*, dept.name AS department_name, g.name AS grade_name, rep.name AS reporting_to_name
     FROM designations d
     LEFT JOIN departments dept ON dept.id = d.department_id
     LEFT JOIN designation_grades g ON g.id = d.grade_id
     LEFT JOIN designations rep ON rep.id = d.reporting_designation_id
     WHERE d.id = $1 AND d.school_id = $2 LIMIT 1`,
    [req.params.id, schoolId]
  );
  if (desigRes.rows.length === 0) return res.status(404).json({ message: 'Designation not found' });

  const [empRes, histRes] = await Promise.all([
    query(
      `SELECT id, employee_code, full_name, mobile, status
       FROM employees
       WHERE designation_id = $1 AND school_id = $2
       ORDER BY full_name ASC`,
      [req.params.id, schoolId]
    ),
    query(
      `SELECT h.*, e.full_name AS employee_name, e.employee_code
       FROM employee_designation_history h
       JOIN employees e ON e.id = h.employee_id
       WHERE h.designation_id = $1 AND h.school_id = $2
       ORDER BY h.effective_from DESC`,
      [req.params.id, schoolId]
    ),
  ]);

  return res.json({
    designation: desigRes.rows[0],
    employees: empRes.rows,
    history: histRes.rows,
  });
});

// 5. POST /api/v1/school/designations
router.post('/designations', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = designationSchema.parse(req.body);
  const schoolId = req.user.school_id;

  if (data.code) {
    const dup = await query(
      `SELECT id FROM designations WHERE school_id = $1 AND LOWER(code) = LOWER($2) LIMIT 1`,
      [schoolId, data.code]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({ message: `Designation code "${data.code}" already exists` });
    }
  }

  const { rows } = await query(
    `INSERT INTO designations (
       school_id, department_id, grade_id, reporting_designation_id, name, code,
       category, description, employment_category, is_teaching, responsibilities, status, is_active
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING *`,
    [
      schoolId,
      data.departmentId || null,
      data.gradeId || null,
      data.reportingDesignationId || null,
      data.name,
      data.code || null,
      data.category,
      data.description || null,
      data.employmentCategory,
      data.isTeaching,
      data.responsibilities || null,
      data.status,
      data.status === 'ACTIVE',
    ]
  );

  return res.status(201).json({ designation: rows[0] });
});

// 6. PUT /api/v1/school/designations/:id
router.put('/designations/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = designationSchema.parse(req.body);
  if (data.reportingDesignationId && data.reportingDesignationId === req.params.id) {
    return res.status(400).json({ message: 'Designation cannot report to itself' });
  }

  const { rows } = await query(
    `UPDATE designations
     SET department_id = $1, grade_id = $2, reporting_designation_id = $3, name = $4,
         code = $5, category = $6, description = $7, employment_category = $8,
         is_teaching = $9, responsibilities = $10, status = $11, is_active = $12, updated_at = NOW()
     WHERE id = $13 AND school_id = $14
     RETURNING *`,
    [
      data.departmentId || null,
      data.gradeId || null,
      data.reportingDesignationId || null,
      data.name,
      data.code || null,
      data.category,
      data.description || null,
      data.employmentCategory,
      data.isTeaching,
      data.responsibilities || null,
      data.status,
      data.status === 'ACTIVE',
      req.params.id,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Designation not found' });
  return res.json({ designation: rows[0] });
});

// 7. PATCH /api/v1/school/designations/:id/status
router.patch('/designations/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE designations SET status = $1, is_active = $2, updated_at = NOW()
     WHERE id = $3 AND school_id = $4 RETURNING *`,
    [status, status === 'ACTIVE', req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Designation not found' });
  return res.json({ designation: rows[0] });
});

// 8. GET /api/v1/school/designations/:id/employees & history
router.get('/designations/:id/employees', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT id, employee_code, full_name, mobile, status
     FROM employees WHERE designation_id = $1 AND school_id = $2 ORDER BY full_name ASC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ employees: rows });
});

router.get('/designations/:id/history', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT h.*, e.full_name AS employee_name
     FROM employee_designation_history h
     JOIN employees e ON e.id = h.employee_id
     WHERE h.designation_id = $1 AND h.school_id = $2
     ORDER BY h.effective_from DESC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ history: rows });
});

// 9. PUT /api/v1/school/employees/:employeeId/designation
router.put(
  '/employees/:employeeId/designation',
  requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    await ensureDatabaseReady();
    const { designationId, changeReason } = z
      .object({
        designationId: z.string().uuid(),
        changeReason: z.string().max(250).optional().nullable(),
      })
      .parse(req.body);
    const schoolId = req.user.school_id;

    const desigRes = await query(
      `SELECT id, name, status FROM designations WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [designationId, schoolId]
    );
    if (desigRes.rows.length === 0 || desigRes.rows[0].status === 'ARCHIVED') {
      return res.status(400).json({ message: 'Active designation not found in your school' });
    }
    const desig = desigRes.rows[0];

    const updated = await withTransaction(async (client) => {
      const empRes = await client.query(
        `UPDATE employees
         SET designation_id = $1, designation_name = $2, updated_at = NOW()
         WHERE id = $3 AND school_id = $4 AND status IN ('ACTIVE', 'PROBATION')
         RETURNING *`,
        [desig.id, desig.name, req.params.employeeId, schoolId]
      );
      if (empRes.rows.length === 0) {
        const err = new Error('Active employee not found');
        err.status = 404;
        throw err;
      }

      await client.query(
        `UPDATE employee_designation_history
         SET is_current = FALSE, effective_to = NOW()
         WHERE employee_id = $1 AND school_id = $2 AND is_current = TRUE`,
        [req.params.employeeId, schoolId]
      );

      await client.query(
        `INSERT INTO employee_designation_history (
           school_id, employee_id, designation_id, is_current, assigned_by, change_reason
         ) VALUES ($1, $2, $3, TRUE, $4, $5)`,
        [schoolId, req.params.employeeId, desig.id, req.user.full_name, changeReason || 'Assigned']
      );

      return empRes.rows[0];
    });

    return res.json({ employee: updated });
  }
);

module.exports = router;
