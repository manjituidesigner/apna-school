const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

function hasPerm(req, perm) {
  if (req.user.user_type === 'SUPER_ADMIN' || req.user.user_type === 'SCHOOL_SUPER_ADMIN') {
    return true;
  }
  const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
  return perms.includes('*') || perms.includes(perm);
}

async function resolveEmployeeContext(schoolId, userId) {
  const empRes = await query(
    `SELECT e.*, d.name AS department_name, des.name AS designation_name,
            mgr.full_name AS reporting_manager_name
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN employees mgr ON mgr.id = e.reporting_manager_id
     WHERE e.school_id = $1 AND e.user_id = $2
     LIMIT 1`,
    [schoolId, userId]
  );
  const employee = empRes.rows[0] || null;

  const [classTeacherRes, subjectTeacherRes, deptHeadRes] = await Promise.all([
    query(
      `SELECT cta.section_id, cs.name AS section_name, c.id AS class_id, c.name AS class_name,
              s.name AS session_name
       FROM class_teacher_assignments cta
       JOIN class_sections cs ON cs.id = cta.section_id
       JOIN classes c ON c.id = cs.class_id
       LEFT JOIN academic_sessions s ON s.id = cta.academic_session_id
       WHERE cta.school_id = $1 AND cta.teacher_id = $2 AND cta.is_current = TRUE`,
      [schoolId, userId]
    ),
    query(
      `SELECT sta.id, cs_sub.class_id, c.name AS class_name, sub.id AS subject_id,
              sub.name AS subject_name, sub.code AS subject_code, cs_sub.weekly_periods,
              s.name AS session_name
       FROM subject_teacher_assignments sta
       JOIN class_subjects cs_sub ON cs_sub.id = sta.class_subject_id
       JOIN classes c ON c.id = cs_sub.class_id
       JOIN subjects sub ON sub.id = cs_sub.subject_id
       LEFT JOIN academic_sessions s ON s.id = sta.academic_session_id
       WHERE sta.school_id = $1 AND sta.teacher_id = $2 AND sta.status = 'ACTIVE'`,
      [schoolId, userId]
    ),
    query(
      `SELECT dha.department_id, d.name AS department_name
       FROM department_head_assignments dha
       JOIN departments d ON d.id = dha.department_id
       WHERE dha.school_id = $1 AND dha.employee_id = $2 AND dha.status = 'ACTIVE'`,
      [schoolId, userId]
    ),
  ]);

  const assignedClassIds = Array.from(
    new Set([
      ...classTeacherRes.rows.map((r) => r.class_id),
      ...subjectTeacherRes.rows.map((r) => r.class_id),
    ])
  );

  return {
    employee,
    classTeacherAssignments: classTeacherRes.rows,
    subjectTeacherAssignments: subjectTeacherRes.rows,
    departmentHeadOf: deptHeadRes.rows,
    assignedClassIds,
  };
}

// ==================== WORKSPACE & DASHBOARD ====================

router.get('/dashboard', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const userId = req.user.id;
  const ctx = await resolveEmployeeContext(schoolId, userId);

  let studentCount = 0;
  if (ctx.assignedClassIds.length > 0) {
    const scRes = await query(
      `SELECT COUNT(*)::int AS cnt FROM students
       WHERE school_id = $1 AND class_id = ANY($2::uuid[]) AND status = 'ACTIVE'`,
      [schoolId, ctx.assignedClassIds]
    );
    studentCount = scRes.rows[0]?.cnt ?? 0;
  }

  const [tasksRes, announcementsRes] = await Promise.all([
    query(
      `SELECT t.* FROM employee_tasks t
       JOIN employee_task_assignments a ON a.task_id = t.id
       WHERE t.school_id = $1 AND a.employee_user_id = $2
       ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC
       LIMIT 6`,
      [schoolId, userId]
    ),
    query(
      `SELECT se.*, (ear.id IS NOT NULL) AS is_read
       FROM school_events se
       LEFT JOIN employee_announcement_reads ear
         ON ear.announcement_id = se.id AND ear.user_id = $2
       WHERE se.school_id = $1 AND se.status = 'PUBLISHED'
       ORDER BY se.event_date DESC
       LIMIT 5`,
      [schoolId, userId]
    ),
  ]);

  const isTeacher =
    ctx.classTeacherAssignments.length > 0 ||
    ctx.subjectTeacherAssignments.length > 0 ||
    Boolean(ctx.employee?.is_teaching);
  const isDeptHead = ctx.departmentHeadOf.length > 0;

  return res.json({
    workspaceRole: isDeptHead ? 'DEPARTMENT_HEAD' : isTeacher ? 'TEACHER' : 'STAFF',
    user: {
      id: req.user.id,
      fullName: req.user.full_name,
      roleName: req.user.role_name,
      userType: req.user.user_type,
    },
    employee: ctx.employee,
    stats: {
      assignedClasses: ctx.assignedClassIds.length,
      assignedSubjects: ctx.subjectTeacherAssignments.length,
      assignedStudents: studentCount,
      pendingTasks: tasksRes.rows.filter((t) => ['PENDING', 'IN_PROGRESS'].includes(t.status)).length,
      unreadAnnouncements: announcementsRes.rows.filter((a) => !a.is_read).length,
    },
    assignedClasses: ctx.classTeacherAssignments,
    assignedSubjects: ctx.subjectTeacherAssignments,
    departmentHeadOf: ctx.departmentHeadOf,
    recentTasks: tasksRes.rows,
    recentAnnouncements: announcementsRes.rows,
  });
});

router.get('/navigation', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  const isTeacher =
    ctx.classTeacherAssignments.length > 0 ||
    ctx.subjectTeacherAssignments.length > 0 ||
    req.user.user_type === 'SCHOOL_SUPER_ADMIN';

  const items = [
    { key: 'dashboard', label: 'Dashboard', visible: true },
    { key: 'profile', label: 'My Profile', visible: hasPerm(req, 'employee.profile.view') || true },
    { key: 'classes', label: 'My Classes', visible: isTeacher && (hasPerm(req, 'employee.classes.view') || true) },
    { key: 'subjects', label: 'My Subjects', visible: isTeacher && (hasPerm(req, 'employee.subjects.view') || true) },
    { key: 'students', label: 'My Students', visible: isTeacher && (hasPerm(req, 'employee.students.view') || true) },
    { key: 'timetable', label: 'My Timetable', visible: hasPerm(req, 'employee.timetable.view') || isTeacher },
    { key: 'tasks', label: 'My Tasks', visible: hasPerm(req, 'employee.tasks.view') || true },
    { key: 'department', label: 'My Department', visible: Boolean(ctx.employee?.department_id) || ctx.departmentHeadOf.length > 0 },
    { key: 'documents', label: 'My Documents', visible: hasPerm(req, 'employee.documents.view') || Boolean(ctx.employee) },
    { key: 'announcements', label: 'Announcements', visible: hasPerm(req, 'employee.announcements.view') || true },
    { key: 'settings', label: 'My Settings', visible: hasPerm(req, 'employee.preferences.manage') || true },
  ];
  return res.json({ navigation: items.filter((i) => i.visible) });
});

// ==================== PROFILE & DOCUMENTS ====================

router.get('/profile', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  return res.json({ employee: ctx.employee, user: req.user });
});

router.patch('/profile', async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      email: z.string().email().optional().nullable(),
      currentAddress: z.string().max(400).optional().nullable(),
      emergencyName: z.string().max(120).optional().nullable(),
      emergencyPhone: z.string().max(30).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `UPDATE employees
     SET email = COALESCE($1, email),
         current_address = COALESCE($2, current_address),
         emergency_name = COALESCE($3, emergency_name),
         emergency_phone = COALESCE($4, emergency_phone),
         updated_at = NOW()
     WHERE school_id = $5 AND user_id = $6
     RETURNING *`,
    [data.email, data.currentAddress, data.emergencyName, data.emergencyPhone, req.user.school_id, req.user.id]
  );
  if (rows.length === 0) {
    return res.status(404).json({ message: 'No linked employee record found for your account' });
  }
  return res.json({ employee: rows[0] });
});

router.get('/profile/documents', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  if (!ctx.employee) return res.json({ documents: [] });

  const { rows } = await query(
    `SELECT id, title, category, file_url, verification_status, expiry_date, created_at
     FROM employee_documents
     WHERE school_id = $1 AND employee_id = $2
     ORDER BY created_at DESC`,
    [req.user.school_id, ctx.employee.id]
  );
  return res.json({ documents: rows });
});

// ==================== CLASSES, SUBJECTS, STUDENTS (ASSIGNMENT-SCOPED) ====================

router.get('/classes', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  return res.json({
    classTeacherAssignments: ctx.classTeacherAssignments,
    subjectClasses: ctx.subjectTeacherAssignments,
  });
});

router.get('/classes/:classId/students', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const classId = req.params.classId;
  const ctx = await resolveEmployeeContext(schoolId, req.user.id);

  if (
    req.user.user_type !== 'SCHOOL_SUPER_ADMIN' &&
    req.user.user_type !== 'SUPER_ADMIN' &&
    !ctx.assignedClassIds.includes(classId)
  ) {
    return res.status(403).json({ message: 'You are not assigned to this class' });
  }

  const canSeeGuardian = hasPerm(req, 'students.guardians.view') || hasPerm(req, 'guardians.view');
  const { rows } = await query(
    `SELECT s.id, s.admission_no, s.full_name, s.gender, s.class_name, s.section, s.status
            ${canSeeGuardian ? `, g.full_name AS guardian_name, g.mobile AS guardian_mobile` : ''}
     FROM students s
     ${
       canSeeGuardian
         ? `LEFT JOIN LATERAL (
              SELECT gu.full_name, gu.mobile FROM student_guardians sg
              JOIN guardians gu ON gu.id = sg.guardian_id
              WHERE sg.student_id = s.id AND sg.status = 'ACTIVE'
              ORDER BY sg.is_primary DESC LIMIT 1
            ) g ON TRUE`
         : ''
     }
     WHERE s.school_id = $1 AND s.class_id = $2 AND s.status = 'ACTIVE'
     ORDER BY s.full_name ASC`,
    [schoolId, classId]
  );
  return res.json({ students: rows });
});

router.get('/subjects', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  return res.json({ subjects: ctx.subjectTeacherAssignments });
});

router.get('/students', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const ctx = await resolveEmployeeContext(schoolId, req.user.id);
  const isAdmin = req.user.user_type === 'SCHOOL_SUPER_ADMIN' || req.user.user_type === 'SUPER_ADMIN';

  if (!isAdmin && ctx.assignedClassIds.length === 0) {
    return res.json({ students: [] });
  }

  const params = [schoolId];
  let classClause = '';
  if (!isAdmin) {
    params.push(ctx.assignedClassIds);
    classClause = `AND s.class_id = ANY($2::uuid[])`;
  }

  const { rows } = await query(
    `SELECT s.id, s.admission_no, s.full_name, s.gender, s.class_name, s.section, s.status
     FROM students s
     WHERE s.school_id = $1 ${classClause} AND s.status = 'ACTIVE'
     ORDER BY s.full_name ASC LIMIT 100`,
    params
  );
  return res.json({ students: rows });
});

// ==================== TIMETABLE CONTRACT ====================

router.get('/timetable', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const [timingsRes, entriesRes] = await Promise.all([
    query(`SELECT * FROM school_timings WHERE school_id = $1 ORDER BY timing_type ASC`, [schoolId]),
    query(
      `SELECT e.*, p.name AS period_name, p.period_number, p.start_time, p.end_time,
              c.name AS class_name, cs.name AS section_name,
              sub.name AS subject_name, sub.code AS subject_code,
              r.room_name, r.room_number, t.name AS timetable_name, t.version_number
       FROM timetable_entries e
       JOIN timetables t ON t.id = e.timetable_id AND t.status = 'PUBLISHED'
       JOIN timetable_periods p ON p.id = e.period_id
       JOIN classes c ON c.id = e.class_id
       LEFT JOIN class_sections cs ON cs.id = e.section_id
       JOIN subjects sub ON sub.id = e.subject_id
       LEFT JOIN school_rooms r ON r.id = e.room_id
       WHERE e.school_id = $1 AND e.teacher_id = $2
       ORDER BY e.day_of_week ASC, p.period_number ASC`,
      [schoolId, req.user.id]
    ),
  ]);

  const todayDow = new Date().getDay();
  const todayPeriods = entriesRes.rows.filter((r) => r.day_of_week === todayDow);

  return res.json({
    timetableConfigured: entriesRes.rows.length > 0,
    integrationNote:
      entriesRes.rows.length > 0
        ? 'Showing your currently published school timetable.'
        : 'No published timetable entries assigned to you yet.',
    schoolTimings: timingsRes.rows,
    periods: entriesRes.rows,
    todayPeriods,
  });
});

router.get('/timetable/today', async (req, res) => {
  await ensureDatabaseReady();
  const todayDow = new Date().getDay();
  const { rows } = await query(
    `SELECT e.*, p.name AS period_name, p.period_number, p.start_time, p.end_time,
            c.name AS class_name, sub.name AS subject_name, r.room_name
     FROM timetable_entries e
     JOIN timetables t ON t.id = e.timetable_id AND t.status = 'PUBLISHED'
     JOIN timetable_periods p ON p.id = e.period_id
     JOIN classes c ON c.id = e.class_id
     JOIN subjects sub ON sub.id = e.subject_id
     LEFT JOIN school_rooms r ON r.id = e.room_id
     WHERE e.school_id = $1 AND e.teacher_id = $2 AND e.day_of_week = $3
     ORDER BY p.period_number ASC`,
    [req.user.school_id, req.user.id, todayDow]
  );
  return res.json({ periods: rows });
});

// ==================== TASKS ====================

router.get('/tasks', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT t.*, d.name AS department_name
     FROM employee_tasks t
     JOIN employee_task_assignments a ON a.task_id = t.id
     LEFT JOIN departments d ON d.id = t.department_id
     WHERE t.school_id = $1 AND a.employee_user_id = $2
     ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC`,
    [req.user.school_id, req.user.id]
  );
  return res.json({ tasks: rows });
});

router.patch('/tasks/:taskId/status', async (req, res) => {
  await ensureDatabaseReady();
  const { status, completionNotes } = z
    .object({
      status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
      completionNotes: z.string().max(1000).optional().nullable(),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    const assignCheck = await client.query(
      `SELECT 1 FROM employee_task_assignments WHERE task_id = $1 AND employee_user_id = $2`,
      [req.params.taskId, req.user.id]
    );
    if (assignCheck.rows.length === 0 && !hasPerm(req, 'employee.tasks.assign')) {
      throw Object.assign(new Error('You are not assigned to this task'), { status: 403 });
    }

    const { rows } = await client.query(
      `UPDATE employee_tasks
       SET status = $1, completion_notes = COALESCE($2, completion_notes), updated_at = NOW()
       WHERE id = $3 AND school_id = $4 RETURNING *`,
      [status, completionNotes || null, req.params.taskId, req.user.school_id]
    );
    if (rows.length === 0) return null;

    await client.query(
      `INSERT INTO employee_task_history (school_id, task_id, action, notes, actor_id, actor_name)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        req.user.school_id,
        req.params.taskId,
        `STATUS_${status}`,
        completionNotes || null,
        req.user.id,
        req.user.full_name || 'Employee',
      ]
    );
    return rows[0];
  });

  if (!updated) return res.status(404).json({ message: 'Task not found' });
  return res.json({ task: updated });
});

// ==================== DEPARTMENT, ANNOUNCEMENTS & PREFERENCES ====================

router.get('/department', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  const deptId = ctx.departmentHeadOf[0]?.department_id || ctx.employee?.department_id;
  if (!deptId) return res.json({ department: null, members: [], responsibilities: [] });

  const [deptRes, respRes, membersRes] = await Promise.all([
    query(`SELECT * FROM departments WHERE id = $1 AND school_id = $2`, [deptId, req.user.school_id]),
    query(`SELECT * FROM department_responsibilities WHERE department_id = $1`, [deptId]),
    ctx.departmentHeadOf.length > 0 || hasPerm(req, 'employee.department.manage')
      ? query(
          `SELECT id, full_name, employee_code, email, mobile, status
           FROM employees WHERE school_id = $1 AND department_id = $2 ORDER BY full_name ASC`,
          [req.user.school_id, deptId]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  return res.json({
    department: deptRes.rows[0] || null,
    isDepartmentHead: ctx.departmentHeadOf.length > 0,
    responsibilities: respRes.rows,
    members: membersRes.rows,
  });
});

router.get('/announcements', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT se.*, (ear.id IS NOT NULL) AS is_read
     FROM school_events se
     LEFT JOIN employee_announcement_reads ear
       ON ear.announcement_id = se.id AND ear.user_id = $2
     WHERE se.school_id = $1 AND se.status = 'PUBLISHED'
     ORDER BY se.event_date DESC LIMIT 25`,
    [req.user.school_id, req.user.id]
  );
  return res.json({ announcements: rows });
});

router.post('/announcements/:announcementId/read', async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `INSERT INTO employee_announcement_reads (school_id, announcement_id, user_id)
     VALUES ($1,$2,$3) ON CONFLICT (announcement_id, user_id) DO NOTHING`,
    [req.user.school_id, req.params.announcementId, req.user.id]
  );
  return res.json({ read: true });
});

router.get('/preferences', async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `INSERT INTO employee_workspace_preferences (school_id, user_id)
     VALUES ($1,$2) ON CONFLICT (user_id) DO NOTHING`,
    [req.user.school_id, req.user.id]
  );
  const { rows } = await query(
    `SELECT * FROM employee_workspace_preferences WHERE user_id = $1 AND school_id = $2`,
    [req.user.id, req.user.school_id]
  );
  return res.json({ preferences: rows[0] });
});

router.patch('/preferences', async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      languagePreference: z.string().default('English'),
      timezoneDisplay: z.string().default('Asia/Kolkata'),
      emailNotifications: z.boolean().default(true),
      pushNotifications: z.boolean().default(true),
      compactSidebar: z.boolean().default(false),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO employee_workspace_preferences (
       school_id, user_id, language_preference, timezone_display,
       email_notifications, push_notifications, compact_sidebar, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       language_preference = EXCLUDED.language_preference,
       timezone_display = EXCLUDED.timezone_display,
       email_notifications = EXCLUDED.email_notifications,
       push_notifications = EXCLUDED.push_notifications,
       compact_sidebar = EXCLUDED.compact_sidebar,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      req.user.id,
      data.languagePreference,
      data.timezoneDisplay,
      data.emailNotifications,
      data.pushNotifications,
      data.compactSidebar,
    ]
  );
  return res.json({ preferences: rows[0] });
});

// ==================== ATTENDANCE INTEGRATION ====================

router.get('/attendance/today', async (req, res) => {
  await ensureDatabaseReady();
  const ctx = await resolveEmployeeContext(req.user.school_id, req.user.id);
  const dateStr = new Date().toISOString().slice(0, 10);
  if (ctx.assignedClassIds.length === 0) {
    return res.json({ date: dateStr, classes: [] });
  }
  const { rows } = await query(
    `SELECT c.id AS class_id, c.name AS class_name,
            ses.id AS session_id, ses.status AS attendance_status,
            (SELECT COUNT(*)::int FROM student_attendance sa
             WHERE sa.session_id = ses.id AND sa.status IN ('PRESENT','LATE')) AS present_count,
            (SELECT COUNT(*)::int FROM student_attendance sa
             WHERE sa.session_id = ses.id AND sa.status = 'ABSENT') AS absent_count
     FROM classes c
     LEFT JOIN attendance_sessions ses
       ON ses.school_id = $1 AND ses.class_id = c.id AND ses.attendance_date = $3::date AND ses.mode = 'DAILY'
     WHERE c.school_id = $1 AND c.id = ANY($2::uuid[])`,
    [req.user.school_id, ctx.assignedClassIds, dateStr]
  );
  return res.json({ date: dateStr, classes: rows });
});

module.exports = router;
