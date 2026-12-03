const express = require('express');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

function userHasPermission(user, perm) {
  if (user.user_type === 'SCHOOL_SUPER_ADMIN' || user.user_type === 'SUPER_ADMIN') {
    return true;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes('*') || perms.includes(perm);
}

router.use(authenticate, requireSchoolTenant);

// 1. GET /api/v1/school/dashboard/overview
router.get('/overview', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const canViewFees = userHasPermission(req.user, 'fees:read') || userHasPermission(req.user, 'fees:manage');

  const [
    schoolRes,
    sessionRes,
    studentsRes,
    staffRes,
    classesRes,
    attendanceTodayRes,
    feesPendingRes,
  ] = await Promise.all([
    query(
      `SELECT id, name, code, email, phone, address, theme_config, is_active FROM schools WHERE id = $1`,
      [schoolId]
    ),
    query(
      `SELECT id, name FROM academic_sessions WHERE school_id = $1 AND is_current = TRUE LIMIT 1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS total FROM students WHERE school_id = $1 AND is_active = TRUE`,
      [schoolId]
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE r.slug = 'teacher')::int AS teachers,
         COUNT(*) FILTER (WHERE u.user_type IN ('STAFF', 'SCHOOL_SUPER_ADMIN'))::int AS total_staff
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.school_id = $1 AND u.is_active = TRUE`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS total FROM classes WHERE school_id = $1 AND is_active = TRUE`,
      [schoolId]
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'PRESENT')::int AS present,
         COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS absent,
         COUNT(*) FILTER (WHERE status = 'LATE')::int AS late,
         COUNT(*)::int AS marked
       FROM attendance_records
       WHERE school_id = $1 AND attendance_date = CURRENT_DATE`,
      [schoolId]
    ),
    canViewFees
      ? query(
          `SELECT COALESCE(SUM(amount), 0)::float AS pending_total
           FROM fee_payments
           WHERE school_id = $1 AND status IN ('PENDING', 'OVERDUE')`,
          [schoolId]
        )
      : Promise.resolve({ rows: [{ pending_total: null }] }),
  ]);

  const totalStudents = studentsRes.rows[0]?.total ?? 0;
  const att = attendanceTodayRes.rows[0] || { present: 0, absent: 0, late: 0, marked: 0 };
  const attendancePercentage =
    att.marked > 0 ? Math.round(((att.present + att.late) / att.marked) * 100) : null;

  return res.json({
    school: schoolRes.rows[0] || null,
    currentSession: sessionRes.rows[0]?.name || '2026-27',
    kpis: {
      totalStudents,
      totalTeachers: staffRes.rows[0]?.teachers ?? 0,
      totalStaff: staffRes.rows[0]?.total_staff ?? 0,
      presentToday: att.present,
      absentToday: att.absent,
      lateToday: att.late,
      markedToday: att.marked,
      attendancePercentage,
      pendingFeeCollection: canViewFees ? feesPendingRes.rows[0]?.pending_total ?? 0 : null,
      activeClasses: classesRes.rows[0]?.total ?? 0,
    },
    permissions: {
      canViewFees,
    },
  });
});

// 2. GET /api/v1/school/dashboard/attendance
router.get('/attendance', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [studentsCountRes, todayRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM students WHERE school_id = $1 AND is_active = TRUE`, [
      schoolId,
    ]),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'PRESENT')::int AS present,
         COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS absent,
         COUNT(*) FILTER (WHERE status = 'LATE')::int AS late,
         COUNT(*) FILTER (WHERE status = 'HALF_DAY')::int AS half_day,
         COUNT(*)::int AS marked
       FROM attendance_records
       WHERE school_id = $1 AND attendance_date = CURRENT_DATE`,
      [schoolId]
    ),
  ]);

  const totalStudents = studentsCountRes.rows[0]?.total ?? 0;
  const stats = todayRes.rows[0] || { present: 0, absent: 0, late: 0, half_day: 0, marked: 0 };
  const unmarked = Math.max(0, totalStudents - stats.marked);
  const percentage =
    stats.marked > 0 ? Math.round(((stats.present + stats.late) / stats.marked) * 100) : null;

  return res.json({
    totalStudents,
    present: stats.present,
    absent: stats.absent,
    late: stats.late,
    halfDay: stats.half_day,
    marked: stats.marked,
    unmarked,
    percentage,
  });
});

// 3. GET /api/v1/school/dashboard/student-distribution
router.get('/student-distribution', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const { rows } = await query(
    `SELECT COALESCE(class_name, 'Unassigned') AS class_name,
            COALESCE(section, '-') AS section,
            COUNT(*)::int AS count
     FROM students
     WHERE school_id = $1 AND is_active = TRUE
     GROUP BY class_name, section
     ORDER BY class_name ASC, section ASC`,
    [schoolId]
  );

  return res.json({ distribution: rows });
});

// 4. GET /api/v1/school/dashboard/fee-summary
router.get('/fee-summary', async (req, res) => {
  await ensureDatabaseReady();
  if (!userHasPermission(req.user, 'fees:read') && !userHasPermission(req.user, 'fees:manage')) {
    return res.status(403).json({ message: 'Missing permission to view fee summary' });
  }

  const schoolId = req.user.school_id;
  const [summaryRes, recentRes] = await Promise.all([
    query(
      `SELECT
         COALESCE(SUM(amount) FILTER (WHERE status = 'PAID' AND paid_at::date = CURRENT_DATE), 0)::float AS today_collection,
         COALESCE(SUM(amount) FILTER (WHERE status = 'PAID' AND date_trunc('month', paid_at) = date_trunc('month', CURRENT_DATE)), 0)::float AS monthly_collection,
         COALESCE(SUM(amount) FILTER (WHERE status = 'PENDING'), 0)::float AS pending_fees,
         COALESCE(SUM(amount) FILTER (WHERE status = 'OVERDUE'), 0)::float AS overdue_fees
       FROM fee_payments
       WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT id, title, amount::float, status, paid_at, due_date
       FROM fee_payments
       WHERE school_id = $1
       ORDER BY created_at DESC
       LIMIT 5`,
      [schoolId]
    ),
  ]);

  return res.json({
    summary: summaryRes.rows[0] || {
      today_collection: 0,
      monthly_collection: 0,
      pending_fees: 0,
      overdue_fees: 0,
    },
    recentPayments: recentRes.rows,
  });
});

// 5. GET /api/v1/school/dashboard/activities
router.get('/activities', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const { rows } = await query(
    `SELECT id, title, description, department, actor_name, created_at
     FROM activity_logs
     WHERE school_id = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [schoolId, limit, offset]
  );

  return res.json({ activities: rows });
});

// 6. GET /api/v1/school/dashboard/upcoming-events
router.get('/upcoming-events', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const { rows } = await query(
    `SELECT id, title, category, event_date, status
     FROM school_events
     WHERE school_id = $1 AND event_date >= CURRENT_DATE
     ORDER BY event_date ASC
     LIMIT 8`,
    [schoolId]
  );

  return res.json({ events: rows });
});

// 7. GET /api/v1/school/dashboard/pending-approvals
router.get('/pending-approvals', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [countsRes, listRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*) FILTER (WHERE applicant_type = 'STUDENT')::int AS student_leaves,
         COUNT(*) FILTER (WHERE applicant_type = 'STAFF')::int AS staff_leaves,
         COUNT(*)::int AS total
       FROM leave_requests
       WHERE school_id = $1 AND status = 'PENDING'`,
      [schoolId]
    ),
    query(
      `SELECT id, applicant_name, applicant_type, reason, priority, status, created_at
       FROM leave_requests
       WHERE school_id = $1 AND status = 'PENDING'
       ORDER BY created_at DESC
       LIMIT 6`,
      [schoolId]
    ),
  ]);

  return res.json({
    counts: countsRes.rows[0] || { student_leaves: 0, staff_leaves: 0, total: 0 },
    approvals: listRes.rows,
  });
});

// 8. GET /api/v1/school/dashboard/quick-actions
router.get('/quick-actions', async (req, res) => {
  const catalog = [
    { key: 'add-student', label: 'Add Student', perm: 'students:manage', target: 'students' },
    { key: 'add-teacher', label: 'Add Teacher', perm: 'users:manage', target: 'users' },
    { key: 'mark-attendance', label: 'Mark Attendance', perm: 'attendance:mark', target: 'attendance' },
    { key: 'create-homework', label: 'Create Homework', perm: 'homework:manage', target: 'homework' },
    { key: 'add-announcement', label: 'Add Announcement', perm: 'homework:manage', target: 'events' },
    { key: 'create-event', label: 'Create Event', perm: 'homework:manage', target: 'events' },
    { key: 'add-fee', label: 'Add Fee Structure', perm: 'fees:manage', target: 'fees' },
    { key: 'manage-roles', label: 'Custom Roles', perm: 'roles:manage', target: 'roles' },
    { key: 'school-branding', label: 'School Theme', perm: 'roles:manage', target: 'theme' },
  ];

  const allowed = catalog.filter((item) => userHasPermission(req.user, item.perm));
  return res.json({ quickActions: allowed });
});

module.exports = router;
