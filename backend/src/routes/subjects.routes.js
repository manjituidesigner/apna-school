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
  'LANGUAGE',
  'MATHEMATICS',
  'SCIENCE',
  'SOCIAL_SCIENCE',
  'COMPUTER',
  'ARTS',
  'SPORTS',
  'GENERAL',
  'OTHER',
];

const TYPES = ['COMPULSORY', 'OPTIONAL', 'ELECTIVE', 'CO_CURRICULAR'];

const subjectSchema = z
  .object({
    name: z.string().trim().min(1, 'Subject name is required').max(100),
    code: z.string().trim().max(40).optional().nullable(),
    description: z.string().max(400).optional().nullable(),
    category: z.enum(CATEGORIES).default('GENERAL'),
    type: z.enum(TYPES).default('COMPULSORY'),
    icon: z.string().max(40).default('BookOpen'),
    colour: z.string().max(20).default('#2563EB'),
    defaultMaxMarks: z.coerce.number().int().min(1).max(1000).default(100),
    defaultPassingMarks: z.coerce.number().int().min(0).max(1000).default(33),
    status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).default('ACTIVE'),
  })
  .refine((d) => d.defaultPassingMarks <= d.defaultMaxMarks, {
    message: 'Passing marks cannot exceed maximum marks',
    path: ['defaultPassingMarks'],
  });

// 1. GET /api/v1/school/subjects/summary
router.get('/subjects/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [countsRes, classCountRes, noTeacherRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
         COUNT(*) FILTER (WHERE type = 'COMPULSORY' AND status = 'ACTIVE')::int AS compulsory,
         COUNT(*) FILTER (WHERE type IN ('OPTIONAL', 'ELECTIVE') AND status = 'ACTIVE')::int AS optional
       FROM subjects
       WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(DISTINCT class_id)::int AS classes_using FROM class_subjects WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS without_teachers
       FROM subjects s
       WHERE s.school_id = $1 AND s.status = 'ACTIVE'
         AND NOT EXISTS (
           SELECT 1 FROM class_subjects cs
           JOIN subject_teacher_assignments sta ON sta.class_subject_id = cs.id AND sta.status = 'ACTIVE'
           WHERE cs.subject_id = s.id
         )`,
      [schoolId]
    ),
  ]);

  return res.json({
    summary: {
      totalSubjects: countsRes.rows[0]?.total ?? 0,
      activeSubjects: countsRes.rows[0]?.active ?? 0,
      compulsorySubjects: countsRes.rows[0]?.compulsory ?? 0,
      optionalSubjects: countsRes.rows[0]?.optional ?? 0,
      classesUsingSubjects: classCountRes.rows[0]?.classes_using ?? 0,
      subjectsWithoutTeachers: noTeacherRes.rows[0]?.without_teachers ?? 0,
    },
  });
});

// 2. GET /api/v1/school/subjects
router.get('/subjects', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
  const type = typeof req.query.type === 'string' ? req.query.type.trim().toUpperCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

  const conditions = ['s.school_id = $1'];
  const params = [schoolId];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(s.name ILIKE $${params.length} OR COALESCE(s.code, '') ILIKE $${params.length})`);
  }
  if (category && CATEGORIES.includes(category)) {
    params.push(category);
    conditions.push(`s.category = $${params.length}`);
  }
  if (type && TYPES.includes(type)) {
    params.push(type);
    conditions.push(`s.type = $${params.length}`);
  }
  if (status && ['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(status)) {
    params.push(status);
    conditions.push(`s.status = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT s.*,
            (SELECT COUNT(DISTINCT cs.class_id)::int FROM class_subjects cs WHERE cs.subject_id = s.id) AS assigned_classes_count,
            (SELECT COUNT(DISTINCT sta.teacher_id)::int
             FROM class_subjects cs
             JOIN subject_teacher_assignments sta ON sta.class_subject_id = cs.id AND sta.status = 'ACTIVE'
             WHERE cs.subject_id = s.id) AS assigned_teachers_count
     FROM subjects s
     WHERE ${conditions.join(' AND ')}
     ORDER BY s.name ASC`,
    params
  );

  return res.json({ subjects: rows });
});

// 3. GET /api/v1/school/subjects/:id
router.get('/subjects/:id', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const subRes = await query(
    `SELECT * FROM subjects WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [req.params.id, schoolId]
  );
  if (subRes.rows.length === 0) return res.status(404).json({ message: 'Subject not found' });

  const [classesRes, teachersRes] = await Promise.all([
    query(
      `SELECT cs.*, c.name AS class_name, sec.name AS section_name
       FROM class_subjects cs
       JOIN classes c ON c.id = cs.class_id
       LEFT JOIN class_sections sec ON sec.id = cs.section_id
       WHERE cs.subject_id = $1 AND cs.school_id = $2
       ORDER BY c.display_order ASC, cs.display_order ASC`,
      [req.params.id, schoolId]
    ),
    query(
      `SELECT sta.*, u.full_name AS teacher_name, u.phone AS teacher_phone,
              c.name AS class_name, sec.name AS section_name
       FROM subject_teacher_assignments sta
       JOIN class_subjects cs ON cs.id = sta.class_subject_id
       JOIN classes c ON c.id = cs.class_id
       LEFT JOIN class_sections sec ON sec.id = cs.section_id
       JOIN users u ON u.id = sta.teacher_id
       WHERE cs.subject_id = $1 AND sta.school_id = $2 AND sta.status = 'ACTIVE'
       ORDER BY sta.assigned_at DESC`,
      [req.params.id, schoolId]
    ),
  ]);

  return res.json({
    subject: subRes.rows[0],
    assignedClasses: classesRes.rows,
    assignedTeachers: teachersRes.rows,
  });
});

// 4. POST /api/v1/school/subjects
router.post('/subjects', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = subjectSchema.parse(req.body);
  const schoolId = req.user.school_id;

  if (data.code) {
    const dup = await query(
      `SELECT id FROM subjects WHERE school_id = $1 AND LOWER(code) = LOWER($2) LIMIT 1`,
      [schoolId, data.code]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({ message: `Subject code "${data.code}" already exists` });
    }
  }

  const { rows } = await query(
    `INSERT INTO subjects (
       school_id, name, code, description, category, type, icon, colour,
       default_max_marks, default_passing_marks, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      schoolId,
      data.name,
      data.code || null,
      data.description || null,
      data.category,
      data.type,
      data.icon,
      data.colour,
      data.defaultMaxMarks,
      data.defaultPassingMarks,
      data.status,
    ]
  );

  return res.status(201).json({ subject: rows[0] });
});

// 5. PUT /api/v1/school/subjects/:id
router.put('/subjects/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = subjectSchema.parse(req.body);
  const { rows } = await query(
    `UPDATE subjects
     SET name = $1, code = $2, description = $3, category = $4, type = $5,
         icon = $6, colour = $7, default_max_marks = $8, default_passing_marks = $9,
         status = $10, updated_at = NOW()
     WHERE id = $11 AND school_id = $12
     RETURNING *`,
    [
      data.name,
      data.code || null,
      data.description || null,
      data.category,
      data.type,
      data.icon,
      data.colour,
      data.defaultMaxMarks,
      data.defaultPassingMarks,
      data.status,
      req.params.id,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Subject not found' });
  return res.json({ subject: rows[0] });
});

// 6. PATCH /api/v1/school/subjects/:id/status
router.patch('/subjects/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE subjects SET status = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [status, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Subject not found' });
  return res.json({ subject: rows[0] });
});

// 7. POST /api/v1/school/subjects/bulk-allocation
router.post('/subjects/bulk-allocation', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { classId, sectionId, subjectIds, subjectType, weeklyPeriods } = z
    .object({
      classId: z.string().uuid(),
      sectionId: z.string().uuid().optional().nullable(),
      subjectIds: z.array(z.string().uuid()).min(1),
      subjectType: z.enum(TYPES).default('COMPULSORY'),
      weeklyPeriods: z.coerce.number().int().min(1).max(40).default(5),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  const clsRes = await query(`SELECT id FROM classes WHERE id = $1 AND school_id = $2`, [
    classId,
    schoolId,
  ]);
  if (clsRes.rows.length === 0) return res.status(404).json({ message: 'Class not found' });

  const allocated = await withTransaction(async (client) => {
    const out = [];
    for (let i = 0; i < subjectIds.length; i++) {
      const subId = subjectIds[i];
      const existing = await client.query(
        `SELECT id FROM class_subjects
         WHERE school_id = $1 AND class_id = $2 AND subject_id = $3
           AND COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE($4::uuid, '00000000-0000-0000-0000-000000000000'::uuid)`,
        [schoolId, classId, subId, sectionId || null]
      );
      if (existing.rows.length === 0) {
        const ins = await client.query(
          `INSERT INTO class_subjects (
             school_id, class_id, section_id, subject_id, subject_type, weekly_periods, display_order
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [schoolId, classId, sectionId || null, subId, subjectType, weeklyPeriods, i + 1]
        );
        out.push(ins.rows[0]);
      }
    }
    return out;
  });

  return res.status(201).json({ allocated, count: allocated.length });
});

// 8. GET /api/v1/school/classes/:classId/subjects
router.get('/classes/:classId/subjects', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT cs.*, s.name AS subject_name, s.code AS subject_code, s.colour,
            sec.name AS section_name
     FROM class_subjects cs
     JOIN subjects s ON s.id = cs.subject_id
     LEFT JOIN class_sections sec ON sec.id = cs.section_id
     WHERE cs.class_id = $1 AND cs.school_id = $2
     ORDER BY cs.display_order ASC, s.name ASC`,
    [req.params.classId, req.user.school_id]
  );
  return res.json({ classSubjects: rows });
});

// 9. POST /api/v1/school/classes/:classId/subjects
router.post('/classes/:classId/subjects', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      subjectId: z.string().uuid(),
      sectionId: z.string().uuid().optional().nullable(),
      subjectType: z.enum(TYPES).default('COMPULSORY'),
      maximumMarks: z.coerce.number().int().min(1).default(100),
      passingMarks: z.coerce.number().int().min(0).default(33),
      weeklyPeriods: z.coerce.number().int().min(1).default(5),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO class_subjects (
       school_id, class_id, section_id, subject_id, subject_type,
       maximum_marks, passing_marks, weekly_periods
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      req.user.school_id,
      req.params.classId,
      data.sectionId || null,
      data.subjectId,
      data.subjectType,
      data.maximumMarks,
      data.passingMarks,
      data.weeklyPeriods,
    ]
  );

  return res.status(201).json({ classSubject: rows[0] });
});

// 10. DELETE /api/v1/school/class-subjects/:id
router.delete('/class-subjects/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `DELETE FROM class_subjects WHERE id = $1 AND school_id = $2 RETURNING id`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Allocation not found' });
  return res.json({ deleted: true });
});

// 11. GET /api/v1/school/subjects/:id/teachers
router.get('/subjects/:id/teachers', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT sta.*, u.full_name AS teacher_name, u.phone AS teacher_phone,
            c.name AS class_name, sec.name AS section_name
     FROM subject_teacher_assignments sta
     JOIN class_subjects cs ON cs.id = sta.class_subject_id
     JOIN classes c ON c.id = cs.class_id
     LEFT JOIN class_sections sec ON sec.id = cs.section_id
     JOIN users u ON u.id = sta.teacher_id
     WHERE cs.subject_id = $1 AND sta.school_id = $2 AND sta.status = 'ACTIVE'
     ORDER BY sta.assigned_at DESC`,
    [req.params.id, req.user.school_id]
  );
  return res.json({ teachers: rows });
});

// 12. POST /api/v1/school/subjects/:id/teachers
router.post('/subjects/:id/teachers', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { classSubjectId, teacherId } = z
    .object({
      classSubjectId: z.string().uuid(),
      teacherId: z.string().uuid(),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  const [csRes, teacherRes] = await Promise.all([
    query(`SELECT id FROM class_subjects WHERE id = $1 AND school_id = $2 AND subject_id = $3`, [
      classSubjectId,
      schoolId,
      req.params.id,
    ]),
    query(
      `SELECT id, full_name FROM users
       WHERE id = $1 AND school_id = $2 AND is_active = TRUE AND user_type IN ('STAFF', 'SCHOOL_SUPER_ADMIN')`,
      [teacherId, schoolId]
    ),
  ]);

  if (csRes.rows.length === 0) {
    return res.status(404).json({ message: 'Class subject allocation not found' });
  }
  if (teacherRes.rows.length === 0) {
    return res.status(404).json({ message: 'Eligible active teacher not found in your school' });
  }

  const { rows } = await query(
    `INSERT INTO subject_teacher_assignments (school_id, class_subject_id, teacher_id, status)
     VALUES ($1, $2, $3, 'ACTIVE')
     ON CONFLICT (class_subject_id, teacher_id) WHERE status = 'ACTIVE' DO NOTHING
     RETURNING *`,
    [schoolId, classSubjectId, teacherId]
  );

  return res.status(201).json({
    assignment: rows[0] || { class_subject_id: classSubjectId, teacher_id: teacherId },
  });
});

// 13. DELETE /api/v1/school/subject-teacher-assignments/:id
router.delete(
  '/subject-teacher-assignments/:id',
  requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    await ensureDatabaseReady();
    const { rows } = await query(
      `DELETE FROM subject_teacher_assignments WHERE id = $1 AND school_id = $2 RETURNING id`,
      [req.params.id, req.user.school_id]
    );
    if (rows.length === 0) return res.status(404).json({ message: 'Assignment not found' });
    return res.json({ deleted: true });
  }
);

module.exports = router;
