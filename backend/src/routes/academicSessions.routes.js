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

const sessionSchema = z
  .object({
    name: z.string().trim().min(4, 'Session name is required (e.g. 2026-2027)').max(50),
    code: z.string().trim().max(40).optional().nullable(),
    startDate: z.string().min(8, 'Start date is required (YYYY-MM-DD)'),
    endDate: z.string().min(8, 'End date is required (YYYY-MM-DD)'),
    admissionStartDate: z.string().optional().nullable(),
    admissionEndDate: z.string().optional().nullable(),
    description: z.string().max(500).optional().nullable(),
    status: z.enum(['DRAFT', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED']).default('DRAFT'),
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: 'End date must be after start date',
    path: ['endDate'],
  })
  .refine(
    (d) =>
      !d.admissionStartDate ||
      !d.admissionEndDate ||
      new Date(d.admissionEndDate) >= new Date(d.admissionStartDate),
    {
      message: 'Admission end date must not be before admission start date',
      path: ['admissionEndDate'],
    }
  );

// GET /api/v1/school/academic-sessions
router.get('/', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
  const sort = req.query.sort === 'oldest' ? 'ASC' : 'DESC';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const conditions = ['school_id = $1'];
  const params = [schoolId];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(name ILIKE $${params.length} OR COALESCE(code, '') ILIKE $${params.length})`);
  }
  if (status && ['DRAFT', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED'].includes(status)) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }

  const whereSql = conditions.join(' AND ');

  const [listRes, countRes, summaryRes, studentCountRes] = await Promise.all([
    query(
      `SELECT * FROM academic_sessions
       WHERE ${whereSql}
       ORDER BY start_date ${sort} NULLS LAST, created_at ${sort}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query(`SELECT COUNT(*)::int AS total FROM academic_sessions WHERE ${whereSql}`, params),
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
         COUNT(*) FILTER (WHERE status = 'UPCOMING')::int AS upcoming,
         COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
         MAX(name) FILTER (WHERE status = 'ACTIVE') AS active_name
       FROM academic_sessions
       WHERE school_id = $1`,
      [schoolId]
    ),
    query(`SELECT COUNT(*)::int AS total FROM students WHERE school_id = $1 AND is_active = TRUE`, [
      schoolId,
    ]),
  ]);

  return res.json({
    sessions: listRes.rows.map((s) => ({
      ...s,
      students_enrolled: s.status === 'ACTIVE' ? studentCountRes.rows[0]?.total ?? 0 : 0,
    })),
    pagination: {
      total: countRes.rows[0]?.total ?? 0,
      page,
      limit,
    },
    summary: summaryRes.rows[0] || {
      total: 0,
      active: 0,
      upcoming: 0,
      completed: 0,
      active_name: null,
    },
  });
});

// GET /api/v1/school/academic-sessions/:id
router.get('/:id', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM academic_sessions WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) {
    return res.status(404).json({ message: 'Academic session not found' });
  }
  return res.json({ session: rows[0] });
});

// GET /api/v1/school/academic-sessions/:id/summary
router.get('/:id/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const [sessionRes, studentsRes, classesRes] = await Promise.all([
    query(`SELECT * FROM academic_sessions WHERE id = $1 AND school_id = $2 LIMIT 1`, [
      req.params.id,
      schoolId,
    ]),
    query(`SELECT COUNT(*)::int AS total FROM students WHERE school_id = $1 AND is_active = TRUE`, [
      schoolId,
    ]),
    query(`SELECT COUNT(*)::int AS total FROM classes WHERE school_id = $1 AND is_active = TRUE`, [
      schoolId,
    ]),
  ]);

  if (sessionRes.rows.length === 0) {
    return res.status(404).json({ message: 'Academic session not found' });
  }

  return res.json({
    session: sessionRes.rows[0],
    counts: {
      students: studentsRes.rows[0]?.total ?? 0,
      classes: classesRes.rows[0]?.total ?? 0,
    },
  });
});

// POST /api/v1/school/academic-sessions
router.post('/', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = sessionSchema.parse(req.body);
  const schoolId = req.user.school_id;

  // Overlap check with non-archived sessions
  const overlap = await query(
    `SELECT id, name FROM academic_sessions
     WHERE school_id = $1
       AND status <> 'ARCHIVED'
       AND start_date IS NOT NULL AND end_date IS NOT NULL
       AND start_date <= $3::date AND end_date >= $2::date
     LIMIT 1`,
    [schoolId, data.startDate, data.endDate]
  );
  if (overlap.rows.length > 0) {
    return res.status(409).json({
      message: `Session dates overlap with existing session "${overlap.rows[0].name}"`,
    });
  }

  const session = await withTransaction(async (client) => {
    if (data.status === 'ACTIVE') {
      await client.query(
        `UPDATE academic_sessions
         SET status = 'COMPLETED', is_current = FALSE, updated_at = NOW()
         WHERE school_id = $1 AND status = 'ACTIVE'`,
        [schoolId]
      );
    }

    const inserted = await client.query(
      `INSERT INTO academic_sessions (
         school_id, name, code, start_date, end_date,
         admission_start_date, admission_end_date, description, status, is_current
       ) VALUES ($1, $2, $3, $4::date, $5::date, $6::date, $7::date, $8, $9, $10)
       RETURNING *`,
      [
        schoolId,
        data.name,
        data.code || null,
        data.startDate,
        data.endDate,
        data.admissionStartDate || null,
        data.admissionEndDate || null,
        data.description || null,
        data.status,
        data.status === 'ACTIVE',
      ]
    );

    await client.query(
      `INSERT INTO activity_logs (school_id, title, description, department, actor_name)
       VALUES ($1, $2, $3, 'Academic Setup', $4)`,
      [
        schoolId,
        `Academic Session Created: ${data.name}`,
        `Status: ${data.status}`,
        req.user.full_name,
      ]
    );

    return inserted.rows[0];
  });

  return res.status(201).json({ session });
});

// PUT /api/v1/school/academic-sessions/:id
router.put('/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = sessionSchema.parse(req.body);
  const schoolId = req.user.school_id;

  const overlap = await query(
    `SELECT id, name FROM academic_sessions
     WHERE school_id = $1 AND id <> $2
       AND status <> 'ARCHIVED'
       AND start_date IS NOT NULL AND end_date IS NOT NULL
       AND start_date <= $4::date AND end_date >= $3::date
     LIMIT 1`,
    [schoolId, req.params.id, data.startDate, data.endDate]
  );
  if (overlap.rows.length > 0) {
    return res.status(409).json({
      message: `Session dates overlap with existing session "${overlap.rows[0].name}"`,
    });
  }

  const session = await withTransaction(async (client) => {
    if (data.status === 'ACTIVE') {
      await client.query(
        `UPDATE academic_sessions
         SET status = 'COMPLETED', is_current = FALSE, updated_at = NOW()
         WHERE school_id = $1 AND status = 'ACTIVE' AND id <> $2`,
        [schoolId, req.params.id]
      );
    }

    const updated = await client.query(
      `UPDATE academic_sessions
       SET name = $1, code = $2, start_date = $3::date, end_date = $4::date,
           admission_start_date = $5::date, admission_end_date = $6::date,
           description = $7, status = $8, is_current = $9, updated_at = NOW()
       WHERE id = $10 AND school_id = $11
       RETURNING *`,
      [
        data.name,
        data.code || null,
        data.startDate,
        data.endDate,
        data.admissionStartDate || null,
        data.admissionEndDate || null,
        data.description || null,
        data.status,
        data.status === 'ACTIVE',
        req.params.id,
        schoolId,
      ]
    );

    if (updated.rows.length === 0) {
      const err = new Error('Academic session not found');
      err.status = 404;
      throw err;
    }

    return updated.rows[0];
  });

  return res.json({ session });
});

// PATCH /api/v1/school/academic-sessions/:id/activate
router.patch('/:id/activate', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const session = await withTransaction(async (client) => {
    const targetRes = await client.query(
      `SELECT * FROM academic_sessions WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [req.params.id, schoolId]
    );
    if (targetRes.rows.length === 0) {
      const err = new Error('Academic session not found');
      err.status = 404;
      throw err;
    }

    await client.query(
      `UPDATE academic_sessions
       SET status = 'COMPLETED', is_current = FALSE, updated_at = NOW()
       WHERE school_id = $1 AND status = 'ACTIVE' AND id <> $2`,
      [schoolId, req.params.id]
    );

    const activated = await client.query(
      `UPDATE academic_sessions
       SET status = 'ACTIVE', is_current = TRUE, updated_at = NOW()
       WHERE id = $1 AND school_id = $2
       RETURNING *`,
      [req.params.id, schoolId]
    );

    await client.query(
      `INSERT INTO school_academic_settings (school_id, current_session)
       VALUES ($1, $2)
       ON CONFLICT (school_id) DO UPDATE SET current_session = EXCLUDED.current_session, updated_at = NOW()`,
      [schoolId, activated.rows[0].name]
    );

    await client.query(
      `INSERT INTO activity_logs (school_id, title, description, department, actor_name)
       VALUES ($1, $2, $3, 'Academic Setup', $4)`,
      [
        schoolId,
        `Active Session Switched to ${activated.rows[0].name}`,
        'School academic operations updated to new active session',
        req.user.full_name,
      ]
    );

    return activated.rows[0];
  });

  return res.json({ session });
});

// PATCH /api/v1/school/academic-sessions/:id/archive
router.patch('/:id/archive', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE academic_sessions
     SET status = 'ARCHIVED', is_current = FALSE, updated_at = NOW()
     WHERE id = $1 AND school_id = $2 AND status <> 'ACTIVE'
     RETURNING *`,
    [req.params.id, req.user.school_id]
  );

  if (rows.length === 0) {
    return res.status(400).json({
      message: 'Session not found or cannot archive the currently active session',
    });
  }
  return res.json({ session: rows[0] });
});

// DELETE /api/v1/school/academic-sessions/:id
router.delete('/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `DELETE FROM academic_sessions
     WHERE id = $1 AND school_id = $2 AND status <> 'ACTIVE'
     RETURNING id`,
    [req.params.id, req.user.school_id]
  );

  if (rows.length === 0) {
    return res.status(400).json({
      message: 'Session not found or cannot delete the currently active session',
    });
  }
  return res.json({ deleted: true });
});

module.exports = router;
