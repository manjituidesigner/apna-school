const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const { periodsOverlap } = require('../utils/timetableEngine');
const { calculateExamResults, DEFAULT_BOUNDARIES } = require('../utils/examinationEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

// ==================== DASHBOARD & GRADING SCHEMES ====================

router.get('/dashboard', requirePermission('examinations.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [examRes, marksPendRes, resPubRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status IN ('DRAFT','SCHEDULED'))::int AS upcoming,
         COUNT(*) FILTER (WHERE status = 'ONGOING')::int AS ongoing,
         COUNT(*) FILTER (WHERE status IN ('COMPLETED','RESULTS_PUBLISHED'))::int AS completed,
         COUNT(*) FILTER (WHERE status = 'RESULTS_PUBLISHED')::int AS published
       FROM examinations WHERE school_id = $1 AND status != 'ARCHIVED'`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS cnt FROM examination_marks
       WHERE school_id = $1 AND verification_status IN ('DRAFT','CORRECTION_REQUIRED')`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS cnt FROM student_overall_results
       WHERE school_id = $1 AND is_published = FALSE`,
      [schoolId]
    ),
  ]);

  const e = examRes.rows[0] || {};
  return res.json({
    stats: {
      totalExaminations: e.total ?? 0,
      upcomingExaminations: e.upcoming ?? 0,
      ongoingExaminations: e.ongoing ?? 0,
      completedExaminations: e.completed ?? 0,
      marksEntryPending: marksPendRes.rows[0]?.cnt ?? 0,
      resultsPending: resPubRes.rows[0]?.cnt ?? 0,
      publishedResults: e.published ?? 0,
    },
  });
});

router.get('/grading-schemes', requirePermission('examinations.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM grading_schemes WHERE school_id = $1 ORDER BY is_default DESC, created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ gradingSchemes: rows });
});

router.post('/grading-schemes', requirePermission('examinations.configuration.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(150),
      gradingMethod: z.enum(['MARKS', 'GRADE_POINTS', 'LETTER_GRADE', 'PERCENTAGE', 'PASS_FAIL']).default('MARKS'),
      isDefault: z.boolean().default(false),
      boundaries: z.array(z.any()).default(DEFAULT_BOUNDARIES),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO grading_schemes (school_id, name, grading_method, is_default, boundaries)
     VALUES ($1,$2,$3,$4,$5::jsonb) RETURNING *`,
    [req.user.school_id, data.name, data.gradingMethod, data.isDefault, JSON.stringify(data.boundaries)]
  );
  return res.status(201).json({ gradingScheme: rows[0] });
});

// ==================== STUDENT PROFILE PUBLISHED RESULTS ====================

router.get('/student/:studentId/published-results', requirePermission('examinations.results.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT sor.*, e.name AS exam_name, e.exam_type, e.start_date
     FROM student_overall_results sor
     JOIN examinations e ON e.id = sor.examination_id
     WHERE sor.school_id = $1 AND sor.student_id = $2 AND sor.is_published = TRUE
     ORDER BY e.start_date DESC`,
    [req.user.school_id, req.params.studentId]
  );
  return res.json({ results: rows });
});

// ==================== RE-EVALUATION ====================

router.get('/re-evaluations', requirePermission('examinations.re-evaluation.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT rr.*, s.full_name AS student_name, s.admission_no, e.name AS exam_name
     FROM re_evaluation_requests rr
     JOIN students s ON s.id = rr.student_id
     JOIN examinations e ON e.id = rr.examination_id
     WHERE rr.school_id = $1 ORDER BY rr.created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ requests: rows });
});

// ==================== EXAMINATIONS CRUD & SCHEDULE ====================

router.get('/', requirePermission('examinations.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT e.*, s.name AS session_name,
            (SELECT COUNT(*)::int FROM examination_schedules es WHERE es.examination_id = e.id) AS schedules_count
     FROM examinations e
     JOIN academic_sessions s ON s.id = e.academic_session_id
     WHERE e.school_id = $1 AND e.status != 'ARCHIVED'
     ORDER BY e.start_date DESC`,
    [req.user.school_id]
  );
  return res.json({ examinations: rows });
});

router.post('/', requirePermission('examinations.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(180),
      academicSessionId: z.string().uuid(),
      gradingSchemeId: z.string().uuid().optional().nullable(),
      examType: z.string().default('MID_TERM'),
      category: z.string().default('WRITTEN'),
      description: z.string().optional().nullable(),
      startDate: z.string().min(8),
      endDate: z.string().min(8),
      rankingPolicy: z.enum(['COMPETITION', 'DENSE', 'NONE']).default('COMPETITION'),
    })
    .parse(req.body);

  if (new Date(data.endDate) < new Date(data.startDate)) {
    return res.status(400).json({ message: 'End date must be on or after start date' });
  }

  const { rows } = await query(
    `INSERT INTO examinations (
       school_id, academic_session_id, grading_scheme_id, name, exam_type, category,
       description, start_date, end_date, ranking_policy, status, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,'DRAFT',$11) RETURNING *`,
    [
      req.user.school_id,
      data.academicSessionId,
      data.gradingSchemeId || null,
      data.name,
      data.examType,
      data.category,
      data.description || null,
      data.startDate,
      data.endDate,
      data.rankingPolicy,
      req.user.id,
    ]
  );
  return res.status(201).json({ examination: rows[0] });
});

router.get('/:examId', requirePermission('examinations.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const examId = req.params.examId;

  const examRes = await query(
    `SELECT e.*, s.name AS session_name
     FROM examinations e
     JOIN academic_sessions s ON s.id = e.academic_session_id
     WHERE e.id = $1 AND e.school_id = $2`,
    [examId, schoolId]
  );
  if (examRes.rows.length === 0) return res.status(404).json({ message: 'Examination not found' });

  const [schedRes, docsRes, resultsRes] = await Promise.all([
    query(
      `SELECT es.*, c.name AS class_name, sub.name AS subject_name, sub.code AS subject_code,
              r.room_number, u.full_name AS invigilator_name
       FROM examination_schedules es
       JOIN classes c ON c.id = es.class_id
       JOIN subjects sub ON sub.id = es.subject_id
       LEFT JOIN school_rooms r ON r.id = es.room_id
       LEFT JOIN users u ON u.id = es.invigilator_id
       WHERE es.examination_id = $1 ORDER BY es.exam_date ASC, es.start_time ASC`,
      [examId]
    ),
    query(`SELECT * FROM examination_documents WHERE examination_id = $1 ORDER BY created_at DESC`, [examId]),
    query(
      `SELECT sor.*, st.full_name AS student_name, st.admission_no, c.name AS class_name
       FROM student_overall_results sor
       JOIN students st ON st.id = sor.student_id
       JOIN classes c ON c.id = sor.class_id
       WHERE sor.examination_id = $1 ORDER BY sor.percentage DESC`,
      [examId]
    ),
  ]);

  return res.json({
    examination: examRes.rows[0],
    schedules: schedRes.rows,
    documents: docsRes.rows,
    results: resultsRes.rows,
  });
});

router.post('/:examId/schedule', requirePermission('examinations.schedule.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      classId: z.string().uuid(),
      subjectId: z.string().uuid(),
      examDate: z.string().min(8),
      startTime: z.string().min(4),
      endTime: z.string().min(4),
      maxMarks: z.number().positive().default(100),
      passingMarks: z.number().min(0).default(33),
      roomId: z.string().uuid().optional().nullable(),
      invigilatorId: z.string().uuid().optional().nullable(),
    })
    .parse(req.body);

  const schedule = await withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT * FROM examination_schedules
       WHERE school_id = $1 AND examination_id = $2 AND exam_date = $3::date`,
      [req.user.school_id, req.params.examId, data.examDate]
    );
    for (const s of existing.rows) {
      if (periodsOverlap(data.startTime, data.endTime, s.start_time, s.end_time)) {
        if (s.class_id === data.classId) {
          throw Object.assign(new Error('Class already has an overlapping exam on this date/time'), { status: 409 });
        }
        if (data.roomId && s.room_id === data.roomId) {
          throw Object.assign(new Error('Room already allocated to another exam at this time'), { status: 409 });
        }
        if (data.invigilatorId && s.invigilator_id === data.invigilatorId) {
          throw Object.assign(new Error('Invigilator already assigned to an overlapping exam'), { status: 409 });
        }
      }
    }

    const ins = await client.query(
      `INSERT INTO examination_schedules (
         school_id, examination_id, class_id, subject_id, exam_date, start_time, end_time,
         max_marks, passing_marks, room_id, invigilator_id
       ) VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        req.user.school_id,
        req.params.examId,
        data.classId,
        data.subjectId,
        data.examDate,
        data.startTime,
        data.endTime,
        data.maxMarks,
        data.passingMarks,
        data.roomId || null,
        data.invigilatorId || null,
      ]
    );
    await client.query(
      `UPDATE examinations SET status = 'SCHEDULED', updated_at = NOW() WHERE id = $1 AND status = 'DRAFT'`,
      [req.params.examId]
    );
    return ins.rows[0];
  });

  return res.status(201).json({ schedule });
});

// ==================== MARKS ENTRY, VERIFICATION & LOCKING ====================

router.get('/:examId/marks', requirePermission('examinations.marks.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { scheduleId } = req.query;
  if (!scheduleId) return res.status(400).json({ message: 'scheduleId is required' });

  const schedRes = await query(`SELECT * FROM examination_schedules WHERE id = $1 AND school_id = $2`, [
    String(scheduleId),
    req.user.school_id,
  ]);
  if (schedRes.rows.length === 0) return res.status(404).json({ message: 'Schedule not found' });
  const sched = schedRes.rows[0];

  const { rows } = await query(
    `SELECT st.id AS student_id, st.admission_no, st.full_name,
            em.id AS marks_id, em.marks_obtained, em.result_status, em.verification_status, em.remarks
     FROM students st
     LEFT JOIN examination_marks em
       ON em.schedule_id = $1 AND em.student_id = st.id
     WHERE st.school_id = $2 AND st.class_id = $3 AND st.status = 'ACTIVE'
     ORDER BY st.full_name ASC`,
    [sched.id, req.user.school_id, sched.class_id]
  );

  return res.json({ schedule: sched, students: rows });
});

router.post('/:examId/marks', requirePermission('examinations.marks.enter'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      scheduleId: z.string().uuid(),
      entries: z
        .array(
          z.object({
            studentId: z.string().uuid(),
            marksObtained: z.number().min(0),
            resultStatus: z.enum(['APPEARED', 'ABSENT', 'MEDICAL_LEAVE', 'EXEMPTED', 'NOT_ELIGIBLE', 'WITHHELD']).default('APPEARED'),
            remarks: z.string().optional().nullable(),
          })
        )
        .min(1),
      submitNow: z.boolean().default(false),
    })
    .parse(req.body);

  const saved = await withTransaction(async (client) => {
    const schedRes = await client.query(
      `SELECT * FROM examination_schedules WHERE id = $1 AND examination_id = $2 AND school_id = $3`,
      [data.scheduleId, req.params.examId, req.user.school_id]
    );
    if (schedRes.rows.length === 0) throw Object.assign(new Error('Schedule not found'), { status: 404 });
    const sched = schedRes.rows[0];
    const maxMarks = Number(sched.max_marks);
    const passingMarks = Number(sched.passing_marks);

    for (const e of data.entries) {
      if (e.marksObtained > maxMarks) {
        throw Object.assign(new Error(`Marks (${e.marksObtained}) cannot exceed maximum marks (${maxMarks})`), {
          status: 400,
        });
      }

      const existing = await client.query(
        `SELECT id, marks_obtained, verification_status FROM examination_marks
         WHERE schedule_id = $1 AND student_id = $2`,
        [sched.id, e.studentId]
      );
      if (existing.rows[0]?.verification_status === 'LOCKED') {
        throw Object.assign(new Error('Marks are LOCKED and cannot be modified'), { status: 423 });
      }

      const verStatus = data.submitNow ? 'SUBMITTED' : 'DRAFT';
      const ins = await client.query(
        `INSERT INTO examination_marks (
           school_id, examination_id, schedule_id, student_id, class_id, subject_id,
           marks_obtained, max_marks, passing_marks, result_status, verification_status, remarks, entered_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (schedule_id, student_id) DO UPDATE SET
           marks_obtained = EXCLUDED.marks_obtained,
           result_status = EXCLUDED.result_status,
           verification_status = EXCLUDED.verification_status,
           remarks = EXCLUDED.remarks,
           updated_at = NOW()
         RETURNING id`,
        [
          req.user.school_id,
          req.params.examId,
          sched.id,
          e.studentId,
          sched.class_id,
          sched.subject_id,
          e.resultStatus === 'ABSENT' ? 0 : e.marksObtained,
          maxMarks,
          passingMarks,
          e.resultStatus,
          verStatus,
          e.remarks || null,
          req.user.id,
        ]
      );

      if (existing.rows[0]) {
        await client.query(
          `INSERT INTO examination_marks_history (school_id, marks_id, previous_marks, new_marks, reason, actor_id, actor_name)
           VALUES ($1,$2,$3,$4,'Marks updated',$5,$6)`,
          [
            req.user.school_id,
            ins.rows[0].id,
            existing.rows[0].marks_obtained,
            e.marksObtained,
            req.user.id,
            req.user.full_name || 'Examiner',
          ]
        );
      }
    }
    return data.entries.length;
  });

  return res.json({ savedCount: saved });
});

router.post('/:examId/marks/:marksId/lock', requirePermission('examinations.marks.lock'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `UPDATE examination_marks SET verification_status = 'LOCKED', approved_by = $1, updated_at = NOW()
     WHERE id = $2 AND examination_id = $3 AND school_id = $4`,
    [req.user.id, req.params.marksId, req.params.examId, req.user.school_id]
  );
  return res.json({ locked: true });
});

// ==================== RESULT CALCULATION & PUBLICATION ====================

router.post('/:examId/results/calculate', requirePermission('examinations.results.calculate'), async (req, res) => {
  await ensureDatabaseReady();
  const report = await withTransaction(async (client) =>
    calculateExamResults(client, req.user.school_id, req.params.examId)
  );
  return res.json(report);
});

router.post('/:examId/results/publish', requirePermission('examinations.results.publish'), async (req, res) => {
  await ensureDatabaseReady();
  await withTransaction(async (client) => {
    await calculateExamResults(client, req.user.school_id, req.params.examId);
    await client.query(
      `UPDATE student_overall_results SET is_published = TRUE WHERE examination_id = $1 AND school_id = $2`,
      [req.params.examId, req.user.school_id]
    );
    await client.query(
      `UPDATE examinations
       SET status = 'RESULTS_PUBLISHED', results_published_at = NOW(), published_by = $1, updated_at = NOW()
       WHERE id = $2 AND school_id = $3`,
      [req.user.id, req.params.examId, req.user.school_id]
    );
  });
  return res.json({ published: true });
});

router.get('/:examId/results/student/:studentId', requirePermission('examinations.results.view'), async (req, res) => {
  await ensureDatabaseReady();
  const [overallRes, subjectsRes, studentRes] = await Promise.all([
    query(
      `SELECT sor.*, e.name AS exam_name, e.exam_type, s.name AS session_name
       FROM student_overall_results sor
       JOIN examinations e ON e.id = sor.examination_id
       JOIN academic_sessions s ON s.id = e.academic_session_id
       WHERE sor.examination_id = $1 AND sor.student_id = $2 AND sor.school_id = $3`,
      [req.params.examId, req.params.studentId, req.user.school_id]
    ),
    query(
      `SELECT em.*, sub.name AS subject_name, sub.code AS subject_code
       FROM examination_marks em
       JOIN subjects sub ON sub.id = em.subject_id
       WHERE em.examination_id = $1 AND em.student_id = $2 AND em.school_id = $3
       ORDER BY sub.name ASC`,
      [req.params.examId, req.params.studentId, req.user.school_id]
    ),
    query(`SELECT full_name, admission_no, class_name, section FROM students WHERE id = $1`, [
      req.params.studentId,
    ]),
  ]);

  return res.json({
    student: studentRes.rows[0] || null,
    overall: overallRes.rows[0] || null,
    subjects: subjectsRes.rows,
  });
});

module.exports = router;
