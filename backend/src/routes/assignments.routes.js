const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const { validateDocumentFile } = require('../utils/admissionHelpers');
const { isHolidayOrWeeklyOff } = require('../utils/attendanceHelpers');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

async function logActivity(client, req, assignmentId, action, notes) {
  await client.query(
    `INSERT INTO assignment_activity_history (school_id, assignment_id, action, notes, actor_id, actor_name)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [req.user.school_id, assignmentId, action, notes, req.user.id, req.user.full_name || 'Staff']
  );
}

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('assignments.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [countsRes, subRes, recentRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE assignment_type = 'HOMEWORK' AND status = 'PUBLISHED')::int AS active_homework,
         COUNT(*) FILTER (WHERE assignment_type = 'CLASSWORK' AND status = 'PUBLISHED')::int AS active_classwork,
         COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND due_date < CURRENT_DATE)::int AS overdue_work
       FROM academic_assignments WHERE school_id = $1 AND status != 'ARCHIVED'`,
      [schoolId]
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('SUBMITTED','LATE_SUBMITTED','RESUBMITTED'))::int AS submitted,
         COUNT(*) FILTER (WHERE status IN ('REVIEWED','COMPLETED'))::int AS completed,
         COUNT(*) FILTER (WHERE status IN ('NOT_STARTED','DRAFT','RETURNED_FOR_CORRECTION'))::int AS pending
       FROM assignment_submissions WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT a.*, c.name AS class_name, sub.name AS subject_name, u.full_name AS teacher_name
       FROM academic_assignments a
       JOIN classes c ON c.id = a.class_id
       LEFT JOIN subjects sub ON sub.id = a.subject_id
       LEFT JOIN users u ON u.id = a.teacher_id
       WHERE a.school_id = $1 AND a.status != 'ARCHIVED'
       ORDER BY a.created_at DESC LIMIT 6`,
      [schoolId]
    ),
  ]);

  const c = countsRes.rows[0] || {};
  const s = subRes.rows[0] || {};
  return res.json({
    stats: {
      totalAssignments: c.total ?? 0,
      activeHomework: c.active_homework ?? 0,
      activeClasswork: c.active_classwork ?? 0,
      pendingSubmissions: s.pending ?? 0,
      submittedAssignments: s.submitted ?? 0,
      overdueWork: c.overdue_work ?? 0,
      completedAssignments: s.completed ?? 0,
    },
    recentAssignments: recentRes.rows,
  });
});

// ==================== MISSED WORK (ATTENDANCE INTEGRATION) ====================

router.get('/missed-work', requirePermission('assignments.missed-work.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT mw.*, s.full_name AS student_name, s.admission_no,
            a.title AS assignment_title, a.assignment_type, a.due_date, c.name AS class_name
     FROM assignment_missed_work mw
     JOIN students s ON s.id = mw.student_id
     JOIN academic_assignments a ON a.id = mw.assignment_id
     JOIN classes c ON c.id = a.class_id
     WHERE mw.school_id = $1
     ORDER BY mw.absence_date DESC, mw.created_at DESC LIMIT 60`,
    [req.user.school_id]
  );
  return res.json({ missedWork: rows });
});

router.post('/reconcile-missed-work', requirePermission('assignments.missed-work.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const createdCount = await withTransaction(async (client) => {
    const absRes = await client.query(
      `SELECT sa.student_id, sa.class_id, sa.attendance_date, st.admission_date
       FROM student_attendance sa
       JOIN students st ON st.id = sa.student_id
       WHERE sa.school_id = $1 AND sa.status IN ('ABSENT','EXCUSED')
       ORDER BY sa.attendance_date DESC LIMIT 200`,
      [schoolId]
    );

    let count = 0;
    for (const row of absRes.rows) {
      const dateStr = new Date(row.attendance_date).toISOString().slice(0, 10);
      const holiday = await isHolidayOrWeeklyOff(client, schoolId, dateStr);
      if (holiday.isNonWorking) continue;

      const assignRes = await client.query(
        `SELECT id, assigned_date FROM academic_assignments
         WHERE school_id = $1 AND class_id = $2 AND status = 'PUBLISHED' AND assigned_date = $3::date`,
        [schoolId, row.class_id, dateStr]
      );

      for (const a of assignRes.rows) {
        if (row.admission_date && new Date(row.admission_date) > new Date(a.assigned_date)) {
          continue;
        }
        const subCheck = await client.query(
          `SELECT status FROM assignment_submissions WHERE assignment_id = $1 AND student_id = $2`,
          [a.id, row.student_id]
        );
        if (subCheck.rows[0] && ['SUBMITTED', 'REVIEWED', 'COMPLETED'].includes(subCheck.rows[0].status)) {
          continue;
        }

        const ins = await client.query(
          `INSERT INTO assignment_missed_work (school_id, assignment_id, student_id, absence_date, status)
           VALUES ($1,$2,$3,$4::date,'MISSED_DUE_TO_ABSENCE')
           ON CONFLICT (assignment_id, student_id) DO NOTHING
           RETURNING id`,
          [schoolId, a.id, row.student_id, dateStr]
        );
        if (ins.rows.length > 0) count++;
      }
    }
    return count;
  });

  return res.json({ reconciledCount: createdCount });
});

// ==================== REPORTS ====================

router.get('/reports/class-wise', requirePermission('assignments.reports.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT c.id AS class_id, c.name AS class_name,
            COUNT(DISTINCT a.id)::int AS total_assignments,
            COUNT(sub.id) FILTER (WHERE sub.status IN ('SUBMITTED','LATE_SUBMITTED','RESUBMITTED','REVIEWED','COMPLETED'))::int AS submitted_count,
            COUNT(sub.id) FILTER (WHERE sub.status IN ('REVIEWED','COMPLETED'))::int AS completed_count
     FROM classes c
     LEFT JOIN academic_assignments a ON a.class_id = c.id AND a.school_id = $1 AND a.status = 'PUBLISHED'
     LEFT JOIN assignment_submissions sub ON sub.assignment_id = a.id
     WHERE c.school_id = $1
     GROUP BY c.id, c.name, c.display_order
     ORDER BY c.display_order ASC, c.name ASC`,
    [req.user.school_id]
  );
  return res.json({ report: rows });
});

// ==================== DIRECTORY & CRUD ====================

router.get('/', requirePermission('assignments.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { q, type, status, classId } = req.query;
  const params = [req.user.school_id];
  const where = ['a.school_id = $1'];

  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    where.push(`(a.title ILIKE $${params.length} OR COALESCE(a.description,'') ILIKE $${params.length})`);
  }
  if (type && type !== 'ALL') {
    params.push(String(type));
    where.push(`a.assignment_type = $${params.length}`);
  }
  if (status && status !== 'ALL') {
    params.push(String(status));
    where.push(`a.status = $${params.length}`);
  }
  if (classId) {
    params.push(String(classId));
    where.push(`a.class_id = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT a.*, c.name AS class_name, cs.name AS section_name,
            sub.name AS subject_name, u.full_name AS teacher_name,
            (SELECT COUNT(*)::int FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status IN ('SUBMITTED','LATE_SUBMITTED','RESUBMITTED','REVIEWED','COMPLETED')) AS submitted_count,
            (SELECT COUNT(*)::int FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status IN ('REVIEWED','COMPLETED')) AS reviewed_count
     FROM academic_assignments a
     JOIN classes c ON c.id = a.class_id
     LEFT JOIN class_sections cs ON cs.id = a.section_id
     LEFT JOIN subjects sub ON sub.id = a.subject_id
     LEFT JOIN users u ON u.id = a.teacher_id
     WHERE ${where.join(' AND ')}
     ORDER BY a.created_at DESC LIMIT 60`,
    params
  );

  return res.json({ assignments: rows });
});

const createAssignmentSchema = z.object({
  title: z.string().trim().min(2).max(200),
  assignmentType: z.enum(['HOMEWORK', 'CLASSWORK', 'PRACTICE_WORK', 'PROJECT_WORK', 'READING_TASK']).default('HOMEWORK'),
  description: z.string().optional().nullable(),
  instructions: z.string().optional().nullable(),
  academicSessionId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  classId: z.string().uuid(),
  sectionId: z.string().uuid().optional().nullable(),
  assignedDate: z.string().optional(),
  dueDate: z.string().min(8),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  submissionRequired: z.boolean().default(true),
  submissionType: z.enum(['TEXT', 'FILE', 'IMAGE', 'TEXT_AND_FILE', 'OFFLINE', 'NONE']).default('TEXT_AND_FILE'),
  maxMarks: z.number().min(0).optional().nullable(),
  gradingMethod: z.enum(['MARKS', 'GRADE', 'PASS_FAIL', 'FEEDBACK_ONLY']).default('MARKS'),
  allowLateSubmission: z.boolean().default(true),
  allowResubmission: z.boolean().default(true),
  publishNow: z.boolean().default(true),
  attachmentUrl: z.string().url().optional().nullable().or(z.literal('')),
  attachmentName: z.string().optional().nullable(),
});

router.post('/', requirePermission('assignments.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = createAssignmentSchema.parse(req.body);
  const schoolId = req.user.school_id;

  const assignment = await withTransaction(async (client) => {
    const status = data.publishNow ? 'PUBLISHED' : 'DRAFT';
    const ins = await client.query(
      `INSERT INTO academic_assignments (
         school_id, academic_session_id, subject_id, class_id, section_id, teacher_id,
         title, assignment_type, description, instructions, assigned_date, due_date,
         priority, submission_required, submission_type, max_marks, grading_method,
         allow_late_submission, allow_resubmission, status, published_at, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::date, CURRENT_DATE),$12::date,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       RETURNING *`,
      [
        schoolId,
        data.academicSessionId || null,
        data.subjectId || null,
        data.classId,
        data.sectionId || null,
        req.user.id,
        data.title,
        data.assignmentType,
        data.description || null,
        data.instructions || null,
        data.assignedDate || null,
        data.dueDate,
        data.priority,
        data.submissionRequired,
        data.submissionType,
        data.maxMarks ?? null,
        data.gradingMethod,
        data.allowLateSubmission,
        data.allowResubmission,
        status,
        data.publishNow ? new Date() : null,
        req.user.id,
      ]
    );
    const a = ins.rows[0];

    await client.query(
      `INSERT INTO assignment_targets (school_id, assignment_id, target_type, class_id, section_id)
       VALUES ($1,$2,$3,$4,$5)`,
      [schoolId, a.id, data.sectionId ? 'SECTION' : 'CLASS', data.classId, data.sectionId || null]
    );

    if (data.attachmentUrl) {
      const fName = data.attachmentName || 'resource.pdf';
      const err = validateDocumentFile({ fileName: fName });
      if (err) throw Object.assign(new Error(err), { status: 400 });
      await client.query(
        `INSERT INTO assignment_attachments (school_id, assignment_id, file_name, file_url, uploaded_by)
         VALUES ($1,$2,$3,$4,$5)`,
        [schoolId, a.id, fName, data.attachmentUrl, req.user.id]
      );
    }

    await logActivity(client, req, a.id, status === 'PUBLISHED' ? 'CREATED_AND_PUBLISHED' : 'DRAFT_CREATED', a.title);
    return a;
  });

  return res.status(201).json({ assignment });
});

router.get('/:assignmentId', requirePermission('assignments.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const aId = req.params.assignmentId;

  const aRes = await query(
    `SELECT a.*, c.name AS class_name, sub.name AS subject_name, u.full_name AS teacher_name
     FROM academic_assignments a
     JOIN classes c ON c.id = a.class_id
     LEFT JOIN subjects sub ON sub.id = a.subject_id
     LEFT JOIN users u ON u.id = a.teacher_id
     WHERE a.id = $1 AND a.school_id = $2`,
    [aId, schoolId]
  );
  if (aRes.rows.length === 0) return res.status(404).json({ message: 'Assignment not found' });

  const [attachRes, subsRes, extRes, histRes, studentsRes] = await Promise.all([
    query(`SELECT * FROM assignment_attachments WHERE assignment_id = $1`, [aId]),
    query(
      `SELECT sub.*, st.full_name AS student_name, st.admission_no
       FROM assignment_submissions sub
       JOIN students st ON st.id = sub.student_id
       WHERE sub.assignment_id = $1 ORDER BY sub.submitted_at DESC`,
      [aId]
    ),
    query(
      `SELECT ex.*, st.full_name AS student_name
       FROM assignment_deadline_extensions ex
       JOIN students st ON st.id = ex.student_id
       WHERE ex.assignment_id = $1`,
      [aId]
    ),
    query(`SELECT * FROM assignment_activity_history WHERE assignment_id = $1 ORDER BY created_at DESC`, [aId]),
    query(
      `SELECT id, full_name, admission_no FROM students
       WHERE school_id = $1 AND class_id = $2 AND status = 'ACTIVE' ORDER BY full_name ASC`,
      [schoolId, aRes.rows[0].class_id]
    ),
  ]);

  return res.json({
    assignment: aRes.rows[0],
    attachments: attachRes.rows,
    submissions: subsRes.rows,
    extensions: extRes.rows,
    history: histRes.rows,
    classStudents: studentsRes.rows,
  });
});

router.post('/:assignmentId/publish', requirePermission('assignments.publish'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE academic_assignments SET status = 'PUBLISHED', published_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [req.params.assignmentId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Assignment not found' });
  return res.json({ assignment: rows[0] });
});

router.post('/:assignmentId/archive', requirePermission('assignments.archive'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE academic_assignments SET status = 'ARCHIVED', updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [req.params.assignmentId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Assignment not found' });
  return res.json({ assignment: rows[0] });
});

// ==================== SUBMISSIONS, REVIEW & EXTENSIONS ====================

router.post('/:assignmentId/submissions/:studentId/submit', requirePermission('assignments.submissions.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { textAnswer, fileUrls = [] } = z
    .object({
      textAnswer: z.string().optional().nullable(),
      fileUrls: z.array(z.string().url()).default([]),
    })
    .parse(req.body);

  const sub = await withTransaction(async (client) => {
    const aRes = await client.query(
      `SELECT due_date, allow_late_submission FROM academic_assignments WHERE id = $1 AND school_id = $2`,
      [req.params.assignmentId, req.user.school_id]
    );
    if (aRes.rows.length === 0) throw Object.assign(new Error('Assignment not found'), { status: 404 });

    const extRes = await client.query(
      `SELECT extended_due_date FROM assignment_deadline_extensions WHERE assignment_id = $1 AND student_id = $2`,
      [req.params.assignmentId, req.params.studentId]
    );
    const effectiveDue = extRes.rows[0]?.extended_due_date || aRes.rows[0].due_date;
    const isLate = new Date().toISOString().slice(0, 10) > new Date(effectiveDue).toISOString().slice(0, 10);
    if (isLate && !aRes.rows[0].allow_late_submission) {
      throw Object.assign(new Error('Submission deadline has passed and late submissions are disabled'), { status: 400 });
    }

    const { rows } = await client.query(
      `INSERT INTO assignment_submissions (
         school_id, assignment_id, student_id, text_answer, file_urls, version_number, status, submitted_at
       ) VALUES ($1,$2,$3,$4,$5::jsonb,1,$6,NOW())
       ON CONFLICT (assignment_id, student_id) DO UPDATE SET
         text_answer = EXCLUDED.text_answer,
         file_urls = EXCLUDED.file_urls,
         version_number = assignment_submissions.version_number + 1,
         status = 'RESUBMITTED',
         submitted_at = NOW(),
         updated_at = NOW()
       RETURNING *`,
      [
        req.user.school_id,
        req.params.assignmentId,
        req.params.studentId,
        textAnswer || null,
        JSON.stringify(fileUrls),
        isLate ? 'LATE_SUBMITTED' : 'SUBMITTED',
      ]
    );

    await client.query(
      `UPDATE assignment_missed_work SET status = 'SUBMITTED', updated_at = NOW()
       WHERE assignment_id = $1 AND student_id = $2`,
      [req.params.assignmentId, req.params.studentId]
    );
    return rows[0];
  });

  return res.json({ submission: sub });
});

router.post('/:assignmentId/submissions/:submissionId/review', requirePermission('assignments.submissions.review'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      marksAwarded: z.number().min(0).optional().nullable(),
      gradeAwarded: z.string().max(20).optional().nullable(),
      feedback: z.string().optional().nullable(),
      status: z.enum(['REVIEWED', 'COMPLETED', 'RETURNED_FOR_CORRECTION']).default('REVIEWED'),
      releaseFeedback: z.boolean().default(true),
    })
    .parse(req.body);

  const aRes = await query(`SELECT max_marks FROM academic_assignments WHERE id = $1 AND school_id = $2`, [
    req.params.assignmentId,
    req.user.school_id,
  ]);
  const maxMarks = aRes.rows[0]?.max_marks != null ? Number(aRes.rows[0].max_marks) : null;
  if (maxMarks !== null && data.marksAwarded != null && data.marksAwarded > maxMarks) {
    return res.status(400).json({ message: `Marks cannot exceed maximum marks (${maxMarks})` });
  }

  const { rows } = await query(
    `UPDATE assignment_submissions
     SET marks_awarded = $1, grade_awarded = $2, feedback = $3,
         status = $4, feedback_released = $5, reviewed_by = $6, reviewed_at = NOW(), updated_at = NOW()
     WHERE id = $7 AND assignment_id = $8 AND school_id = $9
     RETURNING *`,
    [
      data.marksAwarded ?? null,
      data.gradeAwarded || null,
      data.feedback || null,
      data.status,
      data.releaseFeedback,
      req.user.id,
      req.params.submissionId,
      req.params.assignmentId,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Submission not found' });
  return res.json({ submission: rows[0] });
});

router.post('/:assignmentId/students/:studentId/extend-deadline', requirePermission('assignments.deadline.extend'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      extendedDueDate: z.string().min(8),
      reason: z.string().trim().min(3),
    })
    .parse(req.body);

  const aRes = await query(`SELECT due_date FROM academic_assignments WHERE id = $1 AND school_id = $2`, [
    req.params.assignmentId,
    req.user.school_id,
  ]);
  if (aRes.rows.length === 0) return res.status(404).json({ message: 'Assignment not found' });

  const { rows } = await query(
    `INSERT INTO assignment_deadline_extensions (
       school_id, assignment_id, student_id, original_due_date, extended_due_date, reason, approved_by
     ) VALUES ($1,$2,$3,$4,$5::date,$6,$7)
     ON CONFLICT (assignment_id, student_id) DO UPDATE SET
       extended_due_date = EXCLUDED.extended_due_date, reason = EXCLUDED.reason, approved_by = EXCLUDED.approved_by
     RETURNING *`,
    [
      req.user.school_id,
      req.params.assignmentId,
      req.params.studentId,
      aRes.rows[0].due_date,
      data.extendedDueDate,
      data.reason,
      req.user.id,
    ]
  );
  return res.json({ extension: rows[0] });
});

router.post('/:assignmentId/students/:studentId/waive', requirePermission('assignments.missed-work.waive'), async (req, res) => {
  await ensureDatabaseReady();
  const { reason } = z.object({ reason: z.string().trim().min(3) }).parse(req.body);
  const { rows } = await query(
    `UPDATE assignment_missed_work
     SET status = 'WAIVED_BY_TEACHER', waiver_reason = $1, waived_by = $2, updated_at = NOW()
     WHERE assignment_id = $3 AND student_id = $4 AND school_id = $5 RETURNING *`,
    [reason, req.user.id, req.params.assignmentId, req.params.studentId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Missed work record not found' });
  return res.json({ missedWork: rows[0] });
});

module.exports = router;
