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

const STATUSES = [
  'ACTIVE',
  'PROBATION',
  'ON_LEAVE',
  'SUSPENDED',
  'RESIGNED',
  'TERMINATED',
  'RETIRED',
  'DRAFT',
];

const employeeSchema = z.object({
  employeeCode: z.string().trim().max(40).optional().nullable(),
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  middleName: z.string().trim().max(80).optional().nullable(),
  lastName: z.string().trim().max(80).optional().nullable(),
  photoUrl: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().max(20).optional().nullable(),
  bloodGroup: z.string().max(10).optional().nullable(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  mobile: z.string().trim().min(8, 'Valid mobile number is required').max(30),
  altMobile: z.string().trim().max(30).optional().nullable(),
  maritalStatus: z.string().max(20).optional().nullable(),
  designationName: z.string().trim().max(100).optional().nullable(),
  category: z.string().trim().max(40).default('TEACHING'),
  employmentType: z.string().trim().max(30).default('PERMANENT'),
  departmentId: z.string().uuid().optional().nullable(),
  reportingManagerId: z.string().uuid().optional().nullable(),
  joiningDate: z.string().optional().nullable(),
  probationMonths: z.coerce.number().int().min(0).max(36).default(6),
  qualification: z.string().max(150).optional().nullable(),
  specialization: z.string().max(150).optional().nullable(),
  experienceYears: z.coerce.number().min(0).max(60).default(0),
  previousEmployer: z.string().max(150).optional().nullable(),
  currentAddress: z.string().max(400).optional().nullable(),
  permanentAddress: z.string().max(400).optional().nullable(),
  city: z.string().max(80).optional().nullable(),
  state: z.string().max(80).optional().nullable(),
  country: z.string().max(80).default('India'),
  postalCode: z.string().max(20).optional().nullable(),
  emergencyName: z.string().max(120).optional().nullable(),
  emergencyPhone: z.string().max(30).optional().nullable(),
  emergencyRelation: z.string().max(60).optional().nullable(),
  status: z.enum(STATUSES).default('ACTIVE'),
});

// 1. GET /api/v1/school/employees/summary
router.get('/employees/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [empRes, pendingDocsRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE category = 'TEACHING')::int AS teaching,
         COUNT(*) FILTER (WHERE category <> 'TEACHING')::int AS non_teaching,
         COUNT(*) FILTER (WHERE status IN ('ACTIVE', 'PROBATION'))::int AS active,
         COUNT(*) FILTER (WHERE status = 'ON_LEAVE')::int AS on_leave,
         COUNT(*) FILTER (WHERE date_trunc('month', joining_date) = date_trunc('month', CURRENT_DATE))::int AS new_joiners,
         COUNT(*) FILTER (WHERE status IN ('SUSPENDED', 'RESIGNED', 'TERMINATED', 'RETIRED'))::int AS inactive
       FROM employees
       WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS pending FROM employee_documents WHERE school_id = $1 AND verification_status = 'PENDING'`,
      [schoolId]
    ),
  ]);

  const r = empRes.rows[0] || {};
  return res.json({
    summary: {
      totalEmployees: r.total ?? 0,
      teachingStaff: r.teaching ?? 0,
      nonTeachingStaff: r.non_teaching ?? 0,
      activeEmployees: r.active ?? 0,
      onLeaveToday: r.on_leave ?? 0,
      newJoinersThisMonth: r.new_joiners ?? 0,
      pendingVerification: pendingDocsRes.rows[0]?.pending ?? 0,
      inactiveEmployees: r.inactive ?? 0,
    },
  });
});

// 2. GET /api/v1/school/employees/available-managers
router.get('/employees/available-managers', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT id, employee_code, full_name, designation_name
     FROM employees
     WHERE school_id = $1 AND status IN ('ACTIVE', 'PROBATION')
     ORDER BY full_name ASC`,
    [req.user.school_id]
  );
  return res.json({ managers: rows });
});

// 3. GET /api/v1/school/employees/export
router.get('/employees/export', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT e.employee_code, e.full_name, e.designation_name, e.category,
            e.employment_type, e.mobile, e.email, e.joining_date, e.status,
            d.name AS department_name
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.school_id = $1
     ORDER BY e.created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ employees: rows, count: rows.length });
});

// 4. POST /api/v1/school/employees/import
router.post('/employees/import', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { records } = z
    .object({
      records: z
        .array(
          z.object({
            employeeCode: z.string().optional(),
            firstName: z.string().min(1),
            lastName: z.string().optional(),
            mobile: z.string().min(8),
            email: z.string().optional(),
            designationName: z.string().optional(),
            category: z.string().default('TEACHING'),
          })
        )
        .min(1),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  let imported = 0;
  let skipped = 0;

  await withTransaction(async (client) => {
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const code = rec.employeeCode?.trim() || `EMP-${Date.now().toString().slice(-4)}-${i + 1}`;
      const fullName = [rec.firstName.trim(), rec.lastName?.trim()].filter(Boolean).join(' ');

      const dup = await client.query(
        `SELECT id FROM employees WHERE school_id = $1 AND LOWER(employee_code) = LOWER($2) LIMIT 1`,
        [schoolId, code]
      );
      if (dup.rows.length > 0) {
        skipped++;
        continue;
      }

      await client.query(
        `INSERT INTO employees (
           school_id, employee_code, first_name, last_name, full_name,
           mobile, email, designation_name, category, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACTIVE')`,
        [
          schoolId,
          code,
          rec.firstName.trim(),
          rec.lastName?.trim() || null,
          fullName,
          rec.mobile.trim(),
          rec.email?.trim() || null,
          rec.designationName?.trim() || null,
          rec.category,
        ]
      );
      imported++;
    }
  });

  return res.status(201).json({ imported, skipped });
});

// 5. GET /api/v1/school/employees
router.get('/employees', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
  const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const conditions = ['e.school_id = $1'];
  const params = [schoolId];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(
      `(e.full_name ILIKE $${params.length} OR e.employee_code ILIKE $${params.length} OR e.mobile ILIKE $${params.length})`
    );
  }
  if (category) {
    params.push(category);
    conditions.push(`e.category = $${params.length}`);
  }
  if (status && STATUSES.includes(status)) {
    params.push(status);
    conditions.push(`e.status = $${params.length}`);
  }
  if (departmentId) {
    params.push(departmentId);
    conditions.push(`e.department_id = $${params.length}`);
  }

  const whereSql = conditions.join(' AND ');
  const [listRes, countRes] = await Promise.all([
    query(
      `SELECT e.*, d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE ${whereSql}
       ORDER BY e.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query(`SELECT COUNT(*)::int AS total FROM employees e WHERE ${whereSql}`, params),
  ]);

  return res.json({
    employees: listRes.rows,
    pagination: { total: countRes.rows[0]?.total ?? 0, page, limit },
  });
});

// 6. GET /api/v1/school/employees/:id
router.get('/employees/:id', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const empRes = await query(
    `SELECT e.*, d.name AS department_name, m.full_name AS manager_name
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN employees m ON m.id = e.reporting_manager_id
     WHERE e.id = $1 AND e.school_id = $2 LIMIT 1`,
    [req.params.id, schoolId]
  );
  if (empRes.rows.length === 0) return res.status(404).json({ message: 'Employee not found' });

  const [docsRes, histRes] = await Promise.all([
    query(
      `SELECT * FROM employee_documents WHERE employee_id = $1 AND school_id = $2 ORDER BY created_at DESC`,
      [req.params.id, schoolId]
    ),
    query(
      `SELECT * FROM employee_history WHERE employee_id = $1 AND school_id = $2 ORDER BY created_at DESC`,
      [req.params.id, schoolId]
    ),
  ]);

  return res.json({
    employee: empRes.rows[0],
    documents: docsRes.rows,
    history: histRes.rows,
  });
});

// 7. POST /api/v1/school/employees
router.post('/employees', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = employeeSchema.parse(req.body);
  const schoolId = req.user.school_id;

  const fullName = [data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ');
  let code = data.employeeCode;
  if (!code) {
    const cntRes = await query(`SELECT COUNT(*)::int AS cnt FROM employees WHERE school_id = $1`, [
      schoolId,
    ]);
    code = `EMP-${String((cntRes.rows[0]?.cnt ?? 0) + 1).padStart(4, '0')}`;
  }

  const dup = await query(
    `SELECT id FROM employees WHERE school_id = $1 AND LOWER(employee_code) = LOWER($2) LIMIT 1`,
    [schoolId, code]
  );
  if (dup.rows.length > 0) {
    return res.status(409).json({ message: `Employee ID "${code}" already exists` });
  }

  const employee = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO employees (
         school_id, employee_code, first_name, middle_name, last_name, full_name,
         photo_url, dob, gender, blood_group, email, mobile, alt_mobile, marital_status,
         designation_name, category, employment_type, department_id, reporting_manager_id,
         joining_date, probation_months, qualification, specialization, experience_years,
         previous_employer, current_address, permanent_address, city, state, country,
         postal_code, emergency_name, emergency_phone, emergency_relation, status
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8::date, $9, $10, $11, $12, $13, $14,
         $15, $16, $17, $18, $19,
         COALESCE($20::date, CURRENT_DATE), $21, $22, $23, $24,
         $25, $26, $27, $28, $29, $30,
         $31, $32, $33, $34, $35
       ) RETURNING *`,
      [
        schoolId,
        code,
        data.firstName,
        data.middleName || null,
        data.lastName || null,
        fullName,
        data.photoUrl || null,
        data.dob || null,
        data.gender || null,
        data.bloodGroup || null,
        data.email || null,
        data.mobile,
        data.altMobile || null,
        data.maritalStatus || null,
        data.designationName || null,
        data.category,
        data.employmentType,
        data.departmentId || null,
        data.reportingManagerId || null,
        data.joiningDate || null,
        data.probationMonths,
        data.qualification || null,
        data.specialization || null,
        data.experienceYears,
        data.previousEmployer || null,
        data.currentAddress || null,
        data.permanentAddress || null,
        data.city || null,
        data.state || null,
        data.country,
        data.postalCode || null,
        data.emergencyName || null,
        data.emergencyPhone || null,
        data.emergencyRelation || null,
        data.status,
      ]
    );

    await client.query(
      `INSERT INTO employee_history (school_id, employee_id, action, notes, actor_name)
       VALUES ($1, $2, 'Employee Registered', $3, $4)`,
      [schoolId, ins.rows[0].id, `Status: ${data.status}`, req.user.full_name]
    );

    return ins.rows[0];
  });

  return res.status(201).json({ employee });
});

// 8. PUT /api/v1/school/employees/:id
router.put('/employees/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = employeeSchema.parse(req.body);
  const fullName = [data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ');

  const { rows } = await query(
    `UPDATE employees
     SET first_name = $1, middle_name = $2, last_name = $3, full_name = $4,
         email = $5, mobile = $6, designation_name = $7, category = $8,
         employment_type = $9, department_id = $10, qualification = $11,
         experience_years = $12, city = $13, state = $14, status = $15, updated_at = NOW()
     WHERE id = $16 AND school_id = $17
     RETURNING *`,
    [
      data.firstName,
      data.middleName || null,
      data.lastName || null,
      fullName,
      data.email || null,
      data.mobile,
      data.designationName || null,
      data.category,
      data.employmentType,
      data.departmentId || null,
      data.qualification || null,
      data.experienceYears,
      data.city || null,
      data.state || null,
      data.status,
      req.params.id,
      req.user.school_id,
    ]
  );

  if (rows.length === 0) return res.status(404).json({ message: 'Employee not found' });
  return res.json({ employee: rows[0] });
});

// 9. PATCH /api/v1/school/employees/:id/status
router.patch('/employees/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(STATUSES) }).parse(req.body);
  const { rows } = await query(
    `UPDATE employees SET status = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [status, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Employee not found' });

  await query(
    `INSERT INTO employee_history (school_id, employee_id, action, notes, actor_name)
     VALUES ($1, $2, 'Status Changed', $3, $4)`,
    [req.user.school_id, req.params.id, `New Status: ${status}`, req.user.full_name]
  );

  return res.json({ employee: rows[0] });
});

// 10. Documents
router.get('/employees/:id/documents', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM employee_documents WHERE employee_id = $1 AND school_id = $2 ORDER BY created_at DESC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ documents: rows });
});

router.post('/employees/:id/documents', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { title, category, fileUrl } = z
    .object({
      title: z.string().trim().min(2).max(150),
      category: z.string().default('OTHER'),
      fileUrl: z.string().trim().min(5),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO employee_documents (school_id, employee_id, title, category, file_url)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.user.school_id, req.params.id, title, category, fileUrl]
  );
  return res.status(201).json({ document: rows[0] });
});

router.delete('/employees/:id/documents/:documentId', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `DELETE FROM employee_documents WHERE id = $1 AND employee_id = $2 AND school_id = $3`,
    [req.params.documentId, req.params.id, req.user.school_id]
  );
  return res.json({ deleted: true });
});

// 11. History & Department allocation
router.get('/employees/:id/history', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM employee_history WHERE employee_id = $1 AND school_id = $2 ORDER BY created_at DESC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ history: rows });
});

router.put('/employees/:id/departments', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { departmentId } = z.object({ departmentId: z.string().uuid().nullable() }).parse(req.body);
  const { rows } = await query(
    `UPDATE employees SET department_id = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [departmentId, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Employee not found' });
  return res.json({ employee: rows[0] });
});

module.exports = router;
