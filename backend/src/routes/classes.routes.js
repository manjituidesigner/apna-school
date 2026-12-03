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

const LEVELS = ['PRE_PRIMARY', 'PRIMARY', 'MIDDLE', 'SECONDARY', 'SENIOR_SECONDARY'];

const classSchema = z.object({
  name: z.string().trim().min(1, 'Class name is required').max(50),
  code: z.string().trim().max(40).optional().nullable(),
  displayOrder: z.coerce.number().int().min(1).default(1),
  educationalLevel: z.enum(LEVELS).default('PRIMARY'),
  description: z.string().max(400).optional().nullable(),
  defaultCapacity: z.coerce.number().int().min(1).max(500).default(40),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).default('ACTIVE'),
});

const sectionSchema = z.object({
  name: z.string().trim().min(1, 'Section name is required').max(40),
  code: z.string().trim().max(40).optional().nullable(),
  capacity: z.coerce.number().int().min(1).max(500).default(40),
  roomNumber: z.string().trim().max(40).optional().nullable(),
  floor: z.string().trim().max(40).optional().nullable(),
  description: z.string().max(400).optional().nullable(),
  academicSessionId: z.string().uuid().optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).default('ACTIVE'),
});

// ==================== CLASSES ====================

// GET /api/v1/school/classes
router.get('/classes', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const level = typeof req.query.level === 'string' ? req.query.level.trim().toUpperCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

  const conditions = ['c.school_id = $1'];
  const params = [schoolId];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(c.name ILIKE $${params.length} OR COALESCE(c.code, '') ILIKE $${params.length})`);
  }
  if (level && LEVELS.includes(level)) {
    params.push(level);
    conditions.push(`c.educational_level = $${params.length}`);
  }
  if (status && ['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(status)) {
    params.push(status);
    conditions.push(`c.status = $${params.length}`);
  }

  const [classesRes, sectionsRes, studentsCountRes] = await Promise.all([
    query(
      `SELECT c.*
       FROM classes c
       WHERE ${conditions.join(' AND ')}
       ORDER BY c.display_order ASC, c.name ASC`,
      params
    ),
    query(
      `SELECT s.*,
              u.full_name AS teacher_name,
              u.phone AS teacher_phone,
              (SELECT COUNT(*)::int FROM students st
               WHERE st.school_id = s.school_id AND st.is_active = TRUE
                 AND LOWER(COALESCE(st.class_name, '')) = LOWER(c.name)
                 AND LOWER(COALESCE(st.section, '')) = LOWER(s.name)) AS enrolled_count
       FROM class_sections s
       JOIN classes c ON c.id = s.class_id
       LEFT JOIN users u ON u.id = s.class_teacher_id
       WHERE s.school_id = $1
       ORDER BY s.name ASC`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS total FROM students WHERE school_id = $1 AND is_active = TRUE`,
      [schoolId]
    ),
  ]);

  const sectionsByClass = {};
  for (const sec of sectionsRes.rows) {
    if (!sectionsByClass[sec.class_id]) sectionsByClass[sec.class_id] = [];
    sectionsByClass[sec.class_id].push(sec);
  }

  const classes = classesRes.rows.map((cls) => {
    const secs = sectionsByClass[cls.id] || [];
    const totalCapacity = secs.reduce((sum, s) => sum + (s.capacity || 0), 0);
    const totalStudents = secs.reduce((sum, s) => sum + (s.enrolled_count || 0), 0);
    return {
      ...cls,
      sections: secs,
      section_count: secs.length,
      total_capacity: totalCapacity,
      total_students: totalStudents,
    };
  });

  const activeSections = sectionsRes.rows.filter((s) => s.status === 'ACTIVE');
  const totalSeats = activeSections.reduce((sum, s) => sum + (s.capacity || 0), 0);
  const totalEnrolled = studentsCountRes.rows[0]?.total ?? 0;
  const withoutTeacher = activeSections.filter((s) => !s.class_teacher_id).length;
  const atFullCapacity = activeSections.filter(
    (s) => s.capacity > 0 && (s.enrolled_count || 0) >= s.capacity
  ).length;

  return res.json({
    classes,
    summary: {
      totalClasses: classesRes.rows.length,
      totalSections: sectionsRes.rows.length,
      totalEnrolledStudents: totalEnrolled,
      totalAvailableSeats: Math.max(0, totalSeats - totalEnrolled),
      sectionsWithoutTeacher: withoutTeacher,
      atFullCapacity,
    },
  });
});

// GET /api/v1/school/classes/:id
router.get('/classes/:id', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM classes WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Class not found' });
  return res.json({ schoolClass: rows[0] });
});

// GET /api/v1/school/classes/:id/summary
router.get('/classes/:id/summary', async (req, res) => {
  await ensureDatabaseReady();
  const [clsRes, secRes] = await Promise.all([
    query(`SELECT * FROM classes WHERE id = $1 AND school_id = $2 LIMIT 1`, [
      req.params.id,
      req.user.school_id,
    ]),
    query(`SELECT * FROM class_sections WHERE class_id = $1 AND school_id = $2`, [
      req.params.id,
      req.user.school_id,
    ]),
  ]);
  if (clsRes.rows.length === 0) return res.status(404).json({ message: 'Class not found' });
  return res.json({ schoolClass: clsRes.rows[0], sections: secRes.rows });
});

// POST /api/v1/school/classes
router.post('/classes', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = classSchema.parse(req.body);
  const schoolId = req.user.school_id;

  const existing = await query(
    `SELECT id FROM classes WHERE school_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
    [schoolId, data.name]
  );
  if (existing.rows.length > 0) {
    return res.status(409).json({ message: `Class "${data.name}" already exists` });
  }

  const { rows } = await query(
    `INSERT INTO classes (
       school_id, name, code, display_order, educational_level,
       description, default_capacity, status, is_active, section
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'DEFAULT')
     RETURNING *`,
    [
      schoolId,
      data.name,
      data.code || null,
      data.displayOrder,
      data.educationalLevel,
      data.description || null,
      data.defaultCapacity,
      data.status,
      data.status === 'ACTIVE',
    ]
  );

  return res.status(201).json({ schoolClass: rows[0] });
});

// PUT /api/v1/school/classes/:id
router.put('/classes/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = classSchema.parse(req.body);
  const { rows } = await query(
    `UPDATE classes
     SET name = $1, code = $2, display_order = $3, educational_level = $4,
         description = $5, default_capacity = $6, status = $7, is_active = $8, updated_at = NOW()
     WHERE id = $9 AND school_id = $10
     RETURNING *`,
    [
      data.name,
      data.code || null,
      data.displayOrder,
      data.educationalLevel,
      data.description || null,
      data.defaultCapacity,
      data.status,
      data.status === 'ACTIVE',
      req.params.id,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Class not found' });
  return res.json({ schoolClass: rows[0] });
});

// PATCH /api/v1/school/classes/:id/status
router.patch('/classes/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE classes SET status = $1, is_active = $2, updated_at = NOW()
     WHERE id = $3 AND school_id = $4 RETURNING *`,
    [status, status === 'ACTIVE', req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Class not found' });
  return res.json({ schoolClass: rows[0] });
});

// POST /api/v1/school/classes/bulk-sections
router.post('/classes/bulk-sections', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { classId, sections, capacity } = z
    .object({
      classId: z.string().uuid(),
      sections: z.array(z.string().trim().min(1)).min(1),
      capacity: z.coerce.number().int().min(1).max(500).default(40),
    })
    .parse(req.body);

  const clsRes = await query(`SELECT id, name, code FROM classes WHERE id = $1 AND school_id = $2`, [
    classId,
    req.user.school_id,
  ]);
  if (clsRes.rows.length === 0) return res.status(404).json({ message: 'Class not found' });
  const cls = clsRes.rows[0];

  const created = await withTransaction(async (client) => {
    const out = [];
    for (const secName of sections) {
      const code = `${cls.code || cls.name.replace(/\s+/g, '')}-${secName.toUpperCase()}`;
      const ins = await client.query(
        `INSERT INTO class_sections (school_id, class_id, name, code, capacity, status)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [req.user.school_id, classId, secName, code, capacity]
      );
      if (ins.rows[0]) out.push(ins.rows[0]);
    }
    return out;
  });

  return res.status(201).json({ sections: created, count: created.length });
});

// ==================== SECTIONS ====================

// GET /api/v1/school/classes/:classId/sections
router.get('/classes/:classId/sections', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT s.*, u.full_name AS teacher_name
     FROM class_sections s
     LEFT JOIN users u ON u.id = s.class_teacher_id
     WHERE s.class_id = $1 AND s.school_id = $2
     ORDER BY s.name ASC`,
    [req.params.classId, req.user.school_id]
  );
  return res.json({ sections: rows });
});

// POST /api/v1/school/classes/:classId/sections
router.post('/classes/:classId/sections', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = sectionSchema.parse(req.body);
  const clsRes = await query(`SELECT id FROM classes WHERE id = $1 AND school_id = $2`, [
    req.params.classId,
    req.user.school_id,
  ]);
  if (clsRes.rows.length === 0) return res.status(404).json({ message: 'Class not found' });

  const { rows } = await query(
    `INSERT INTO class_sections (
       school_id, class_id, academic_session_id, name, code, capacity,
       room_number, floor, description, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      req.user.school_id,
      req.params.classId,
      data.academicSessionId || null,
      data.name,
      data.code || null,
      data.capacity,
      data.roomNumber || null,
      data.floor || null,
      data.description || null,
      data.status,
    ]
  );
  return res.status(201).json({ section: rows[0] });
});

// GET /api/v1/school/sections/:id
router.get('/sections/:id', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const secRes = await query(
    `SELECT s.*, c.name AS class_name, u.full_name AS teacher_name, u.phone AS teacher_phone
     FROM class_sections s
     JOIN classes c ON c.id = s.class_id
     LEFT JOIN users u ON u.id = s.class_teacher_id
     WHERE s.id = $1 AND s.school_id = $2 LIMIT 1`,
    [req.params.id, schoolId]
  );
  if (secRes.rows.length === 0) return res.status(404).json({ message: 'Section not found' });
  const section = secRes.rows[0];

  const [studentsRes, historyRes] = await Promise.all([
    query(
      `SELECT id, full_name, admission_no, class_name, section
       FROM students
       WHERE school_id = $1 AND is_active = TRUE
         AND LOWER(COALESCE(class_name, '')) = LOWER($2)
         AND LOWER(COALESCE(section, '')) = LOWER($3)
       ORDER BY full_name ASC`,
      [schoolId, section.class_name, section.name]
    ),
    query(
      `SELECT a.*, u.full_name AS teacher_name
       FROM class_teacher_assignments a
       JOIN users u ON u.id = a.teacher_id
       WHERE a.section_id = $1 AND a.school_id = $2
       ORDER BY a.assigned_at DESC`,
      [req.params.id, schoolId]
    ),
  ]);

  return res.json({
    section,
    students: studentsRes.rows,
    teacherHistory: historyRes.rows,
  });
});

// PUT /api/v1/school/sections/:id
router.put('/sections/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = sectionSchema.parse(req.body);
  const { rows } = await query(
    `UPDATE class_sections
     SET name = $1, code = $2, capacity = $3, room_number = $4, floor = $5,
         description = $6, status = $7, updated_at = NOW()
     WHERE id = $8 AND school_id = $9
     RETURNING *`,
    [
      data.name,
      data.code || null,
      data.capacity,
      data.roomNumber || null,
      data.floor || null,
      data.description || null,
      data.status,
      req.params.id,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Section not found' });
  return res.json({ section: rows[0] });
});

// PATCH /api/v1/school/sections/bulk-status
router.patch('/sections/bulk-status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { sectionIds, status } = z
    .object({
      sectionIds: z.array(z.string().uuid()).min(1),
      status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
    })
    .parse(req.body);

  const { rowCount } = await query(
    `UPDATE class_sections SET status = $1, updated_at = NOW()
     WHERE school_id = $2 AND id = ANY($3::uuid[])`,
    [status, req.user.school_id, sectionIds]
  );
  return res.json({ updatedCount: rowCount });
});

// PATCH /api/v1/school/sections/:id/status
router.patch('/sections/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE class_sections SET status = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [status, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Section not found' });
  return res.json({ section: rows[0] });
});

// DELETE /api/v1/school/sections/:id
router.delete('/sections/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `DELETE FROM class_sections WHERE id = $1 AND school_id = $2 RETURNING id`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Section not found' });
  return res.json({ deleted: true });
});

// ==================== TEACHER ASSIGNMENT ====================

// GET /api/v1/school/teachers/available
router.get('/teachers/available', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.phone, u.email, r.name AS role_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.school_id = $1 AND u.is_active = TRUE
       AND u.user_type IN ('STAFF', 'SCHOOL_SUPER_ADMIN')
     ORDER BY u.full_name ASC`,
    [req.user.school_id]
  );
  return res.json({ teachers: rows });
});

// GET /api/v1/school/sections/:id/teachers
router.get('/sections/:id/teachers', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT a.*, u.full_name AS teacher_name, u.phone AS teacher_phone
     FROM class_teacher_assignments a
     JOIN users u ON u.id = a.teacher_id
     WHERE a.section_id = $1 AND a.school_id = $2
     ORDER BY a.assigned_at DESC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ history: rows });
});

// PUT /api/v1/school/sections/:id/class-teacher
router.put('/sections/:id/class-teacher', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { teacherId } = z.object({ teacherId: z.string().uuid() }).parse(req.body);
  const schoolId = req.user.school_id;

  const teacherRes = await query(
    `SELECT id, full_name FROM users
     WHERE id = $1 AND school_id = $2 AND is_active = TRUE AND user_type IN ('STAFF', 'SCHOOL_SUPER_ADMIN')`,
    [teacherId, schoolId]
  );
  if (teacherRes.rows.length === 0) {
    return res.status(404).json({ message: 'Eligible active teacher not found in your school' });
  }

  const updated = await withTransaction(async (client) => {
    const secRes = await client.query(
      `UPDATE class_sections SET class_teacher_id = $1, updated_at = NOW()
       WHERE id = $2 AND school_id = $3 RETURNING *`,
      [teacherId, req.params.id, schoolId]
    );
    if (secRes.rows.length === 0) {
      const err = new Error('Section not found');
      err.status = 404;
      throw err;
    }

    await client.query(
      `UPDATE class_teacher_assignments
       SET is_current = FALSE, unassigned_at = NOW()
       WHERE section_id = $1 AND is_current = TRUE`,
      [req.params.id]
    );

    await client.query(
      `INSERT INTO class_teacher_assignments (school_id, section_id, teacher_id, is_current, assigned_by)
       VALUES ($1, $2, $3, TRUE, $4)`,
      [schoolId, req.params.id, teacherId, req.user.id]
    );

    return secRes.rows[0];
  });

  return res.json({ section: updated, teacher: teacherRes.rows[0] });
});

module.exports = router;
