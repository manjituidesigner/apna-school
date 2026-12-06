const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  calculateAttendancePercentage,
  calculateLateMinutes,
  isHolidayOrWeeklyOff,
} = require('../utils/attendanceHelpers');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

// ==================== DASHBOARD & CONFIGURATION ====================

router.get('/dashboard', requirePermission('attendance.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);

  const [enrolledRes, todayStatsRes, classSummaryRes, pendingClassesRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS cnt FROM students WHERE school_id = $1 AND status = 'ACTIVE'`, [schoolId]),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'PRESENT')::int AS present,
         COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS absent,
         COUNT(*) FILTER (WHERE status = 'LATE')::int AS late,
         COUNT(*) FILTER (WHERE status = 'HALF_DAY')::int AS half_day,
         COUNT(*) FILTER (WHERE status = 'ON_LEAVE')::int AS on_leave
       FROM student_attendance
       WHERE school_id = $1 AND attendance_date = $2::date`,
      [schoolId, dateStr]
    ),
    query(
      `SELECT c.id AS class_id, c.name AS class_name,
              COUNT(sa.id) FILTER (WHERE sa.status IN ('PRESENT','LATE'))::int AS present_count,
              COUNT(sa.id) FILTER (WHERE sa.status = 'ABSENT')::int AS absent_count,
              COUNT(sa.id)::int AS marked_count
       FROM classes c
       LEFT JOIN student_attendance sa
         ON sa.class_id = c.id AND sa.school_id = $1 AND sa.attendance_date = $2::date
       WHERE c.school_id = $1
       GROUP BY c.id, c.name, c.display_order
       ORDER BY c.display_order ASC, c.name ASC`,
      [schoolId, dateStr]
    ),
    query(
      `SELECT c.id, c.name FROM classes c
       WHERE c.school_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM attendance_sessions s
           WHERE s.school_id = $1 AND s.class_id = c.id AND s.attendance_date = $2::date AND s.mode = 'DAILY'
         )
       ORDER BY c.display_order ASC`,
      [schoolId, dateStr]
    ),
  ]);

  const ts = todayStatsRes.rows[0] || {};
  const pct = calculateAttendancePercentage({
    present: ts.present ?? 0,
    late: ts.late ?? 0,
    halfDay: ts.half_day ?? 0,
    absent: ts.absent ?? 0,
    onLeave: ts.on_leave ?? 0,
  });

  return res.json({
    date: dateStr,
    stats: {
      totalEnrolled: enrolledRes.rows[0]?.cnt ?? 0,
      presentToday: ts.present ?? 0,
      absentToday: ts.absent ?? 0,
      lateToday: ts.late ?? 0,
      onLeaveToday: ts.on_leave ?? 0,
      attendancePercentage: pct,
    },
    classSummary: classSummaryRes.rows,
    pendingClasses: pendingClassesRes.rows,
  });
});

router.get('/configuration', requirePermission('attendance.view'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `INSERT INTO school_attendance_settings (school_id) VALUES ($1) ON CONFLICT (school_id) DO NOTHING`,
    [req.user.school_id]
  );
  const { rows } = await query(`SELECT * FROM school_attendance_settings WHERE school_id = $1`, [
    req.user.school_id,
  ]);
  return res.json({ configuration: rows[0] });
});

// ==================== DAILY ATTENDANCE MARKING ====================

router.get('/daily/students', requirePermission('attendance.daily.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { classId, sectionId, date } = req.query;
  const dateStr = String(date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!classId) return res.status(400).json({ message: 'classId is required' });

  const holidayInfo = await isHolidayOrWeeklyOff({ query }, req.user.school_id, dateStr);

  const params = [req.user.school_id, String(classId), dateStr];
  let secFilter = '';
  if (sectionId) {
    params.push(String(sectionId));
    secFilter = `AND s.section_id = $${params.length}`;
  }

  const { rows } = await query(
    `SELECT s.id AS student_id, s.admission_no, s.full_name, s.gender,
            sa.status AS attendance_status, sa.arrival_time, sa.late_minutes, sa.remarks,
            ses.id AS session_id, ses.is_locked
     FROM students s
     LEFT JOIN attendance_sessions ses
       ON ses.school_id = $1 AND ses.class_id = $2 AND ses.attendance_date = $3::date AND ses.mode = 'DAILY'
     LEFT JOIN student_attendance sa
       ON sa.session_id = ses.id AND sa.student_id = s.id
     WHERE s.school_id = $1 AND s.class_id = $2 AND s.status IN ('ACTIVE','ON_LEAVE') ${secFilter}
     ORDER BY s.full_name ASC`,
    params
  );

  return res.json({ date: dateStr, holidayInfo, students: rows });
});

router.post('/daily/mark', requirePermission('attendance.daily.mark'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      classId: z.string().uuid(),
      sectionId: z.string().uuid().optional().nullable(),
      academicSessionId: z.string().uuid().optional().nullable(),
      date: z.string().min(8),
      idempotencyKey: z.string().max(120).optional().nullable(),
      records: z
        .array(
          z.object({
            studentId: z.string().uuid(),
            status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'EXCUSED', 'HOLIDAY']),
            arrivalTime: z.string().optional().nullable(),
            remarks: z.string().optional().nullable(),
          })
        )
        .min(1),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  const dateStr = data.date.slice(0, 10);

  const result = await withTransaction(async (client) => {
    const holidayInfo = await isHolidayOrWeeklyOff(client, schoolId, dateStr);
    if (holidayInfo.isNonWorking && data.records.some((r) => r.status === 'ABSENT')) {
      throw Object.assign(
        new Error(`Cannot mark students ABSENT on ${holidayInfo.reason}`),
        { status: 400 }
      );
    }

    const sesIns = await client.query(
      `INSERT INTO attendance_sessions (
         school_id, academic_session_id, class_id, section_id, attendance_date, mode,
         status, submitted_by, submitted_at, idempotency_key
       ) VALUES ($1,$2,$3,$4,$5::date,'DAILY','SUBMITTED',$6,NOW(),$7)
       ON CONFLICT (school_id, class_id, COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid), attendance_date, mode, COALESCE(period_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET updated_at = NOW(), submitted_by = EXCLUDED.submitted_by
       RETURNING *`,
      [
        schoolId,
        data.academicSessionId || null,
        data.classId,
        data.sectionId || null,
        dateStr,
        req.user.id,
        data.idempotencyKey || null,
      ]
    );
    const ses = sesIns.rows[0];
    if (ses.is_locked) {
      throw Object.assign(new Error('This attendance session is locked and cannot be modified'), {
        status: 423,
      });
    }

    const cfgRes = await client.query(
      `SELECT late_arrival_threshold_mins, parent_absence_notification FROM school_attendance_settings WHERE school_id = $1`,
      [schoolId]
    );
    const grace = cfgRes.rows[0]?.late_arrival_threshold_mins ?? 15;
    const notifyParents = cfgRes.rows[0]?.parent_absence_notification ?? true;

    for (const r of data.records) {
      const lateMins =
        r.status === 'LATE' && r.arrivalTime ? calculateLateMinutes(r.arrivalTime, '08:00', grace) : 0;

      await client.query(
        `INSERT INTO student_attendance (
           school_id, session_id, student_id, academic_session_id, class_id, section_id,
           attendance_date, status, arrival_time, late_minutes, remarks, marked_by, marked_by_name, marked_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,NOW())
         ON CONFLICT (session_id, student_id) DO UPDATE SET
           status = EXCLUDED.status, arrival_time = EXCLUDED.arrival_time,
           late_minutes = EXCLUDED.late_minutes, remarks = EXCLUDED.remarks,
           marked_by = EXCLUDED.marked_by, marked_by_name = EXCLUDED.marked_by_name, marked_at = NOW()`,
        [
          schoolId,
          ses.id,
          r.studentId,
          data.academicSessionId || null,
          data.classId,
          data.sectionId || null,
          dateStr,
          r.status,
          r.arrivalTime || null,
          lateMins,
          r.remarks || null,
          req.user.id,
          req.user.full_name || 'Teacher',
        ]
      );

      // Queue non-duplicate guardian notification for ABSENT or LATE
      if (notifyParents && (r.status === 'ABSENT' || r.status === 'LATE')) {
        const guards = await client.query(
          `SELECT g.id, g.mobile FROM student_guardians sg
           JOIN guardians g ON g.id = sg.guardian_id
           WHERE sg.student_id = $1 AND sg.status = 'ACTIVE' AND sg.is_primary = TRUE`,
          [r.studentId]
        );
        for (const g of guards.rows) {
          await client.query(
            `INSERT INTO attendance_notification_logs (
               school_id, student_id, guardian_id, attendance_date, event_type, channel, destination, status
             ) VALUES ($1,$2,$3,$4::date,$5,'SMS',$6,'QUEUED')
             ON CONFLICT (school_id, student_id, guardian_id, attendance_date, event_type) DO NOTHING`,
            [schoolId, r.studentId, g.id, dateStr, `MARKED_${r.status}`, g.mobile]
          );
        }
      }
    }

    return { session: ses, markedCount: data.records.length };
  });

  return res.json(result);
});

// ==================== PERIOD ATTENDANCE ====================

router.post('/periods/:periodId/mark', requirePermission('attendance.period.mark'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      classId: z.string().uuid(),
      sectionId: z.string().uuid().optional().nullable(),
      subjectId: z.string().uuid().optional().nullable(),
      date: z.string().min(8),
      records: z
        .array(
          z.object({
            studentId: z.string().uuid(),
            status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'EXCUSED']),
          })
        )
        .min(1),
    })
    .parse(req.body);

  const pRes = await query(`SELECT period_type, name FROM timetable_periods WHERE id = $1 AND school_id = $2`, [
    req.params.periodId,
    req.user.school_id,
  ]);
  if (pRes.rows.length === 0) return res.status(404).json({ message: 'Period not found' });
  if (['SHORT_BREAK', 'LUNCH_BREAK', 'ASSEMBLY'].includes(pRes.rows[0].period_type)) {
    return res.status(400).json({ message: `Cannot mark attendance during ${pRes.rows[0].name}` });
  }

  const dateStr = data.date.slice(0, 10);
  const sesRes = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO attendance_sessions (
         school_id, class_id, section_id, attendance_date, mode, period_id, subject_id, status, submitted_by, submitted_at
       ) VALUES ($1,$2,$3,$4::date,'PERIOD',$5,$6,'SUBMITTED',$7,NOW())
       ON CONFLICT (school_id, class_id, COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid), attendance_date, mode, COALESCE(period_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET updated_at = NOW()
       RETURNING *`,
      [req.user.school_id, data.classId, data.sectionId || null, dateStr, req.params.periodId, data.subjectId || null, req.user.id]
    );
    const ses = ins.rows[0];
    for (const r of data.records) {
      await client.query(
        `INSERT INTO student_attendance (
           school_id, session_id, student_id, class_id, section_id, attendance_date, status, marked_by, marked_by_name
         ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9)
         ON CONFLICT (session_id, student_id) DO UPDATE SET status = EXCLUDED.status, marked_at = NOW()`,
        [req.user.school_id, ses.id, r.studentId, data.classId, data.sectionId || null, dateStr, r.status, req.user.id, req.user.full_name || 'Teacher']
      );
    }
    return ses;
  });

  return res.json({ session: sesRes, markedCount: data.records.length });
});

// ==================== REGISTERS & REPORTS ====================

router.get('/register/daily', requirePermission('attendance.register.view'), async (req, res) => {
  await ensureDatabaseReady();
  const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const { classId } = req.query;
  const params = [req.user.school_id, dateStr];
  let where = 'sa.school_id = $1 AND sa.attendance_date = $2::date';
  if (classId) {
    params.push(String(classId));
    where += ` AND sa.class_id = $${params.length}`;
  }
  const { rows } = await query(
    `SELECT sa.*, st.admission_no, st.full_name, c.name AS class_name
     FROM student_attendance sa
     JOIN students st ON st.id = sa.student_id
     JOIN classes c ON c.id = sa.class_id
     WHERE ${where}
     ORDER BY c.name ASC, st.full_name ASC`,
    params
  );
  return res.json({ date: dateStr, records: rows });
});

router.get('/register/student/:studentId', requirePermission('attendance.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT sa.* FROM student_attendance sa
     WHERE sa.school_id = $1 AND sa.student_id = $2
     ORDER BY sa.attendance_date DESC LIMIT 60`,
    [req.user.school_id, req.params.studentId]
  );

  const counts = { present: 0, late: 0, halfDay: 0, absent: 0, onLeave: 0 };
  for (const r of rows) {
    if (r.status === 'PRESENT') counts.present++;
    else if (r.status === 'LATE') counts.late++;
    else if (r.status === 'HALF_DAY') counts.halfDay++;
    else if (r.status === 'ABSENT') counts.absent++;
    else if (r.status === 'ON_LEAVE') counts.onLeave++;
  }
  const percentage = calculateAttendancePercentage(counts);
  return res.json({ summary: { ...counts, percentage }, records: rows });
});

// ==================== LEAVES, CORRECTIONS & LOCKING ====================

router.get('/leaves', requirePermission('attendance.leave.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT l.*, s.full_name AS student_name, s.admission_no, s.class_name
     FROM student_leave_requests l
     JOIN students s ON s.id = l.student_id
     WHERE l.school_id = $1
     ORDER BY l.created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ leaves: rows });
});

router.post('/leaves', requirePermission('attendance.leave.view'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      studentId: z.string().uuid(),
      leaveType: z.string().default('SICK'),
      startDate: z.string().min(8),
      endDate: z.string().min(8),
      reason: z.string().trim().min(3),
    })
    .parse(req.body);
  const { rows } = await query(
    `INSERT INTO student_leave_requests (school_id, student_id, leave_type, start_date, end_date, reason)
     VALUES ($1,$2,$3,$4::date,$5::date,$6) RETURNING *`,
    [req.user.school_id, data.studentId, data.leaveType, data.startDate, data.endDate, data.reason]
  );
  return res.status(201).json({ leave: rows[0] });
});

router.post('/leaves/:leaveId/approve', requirePermission('attendance.leave.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE student_leave_requests SET status = 'APPROVED', decided_by = $1, decided_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [req.user.id, req.params.leaveId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Leave request not found' });
  return res.json({ leave: rows[0] });
});

router.post('/leaves/:leaveId/reject', requirePermission('attendance.leave.reject'), async (req, res) => {
  await ensureDatabaseReady();
  const { reason } = z.object({ reason: z.string().trim().min(3) }).parse(req.body);
  const { rows } = await query(
    `UPDATE student_leave_requests SET status = 'REJECTED', decision_reason = $1, decided_by = $2, decided_at = NOW()
     WHERE id = $3 AND school_id = $4 RETURNING *`,
    [reason, req.user.id, req.params.leaveId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Leave request not found' });
  return res.json({ leave: rows[0] });
});

router.get('/corrections', requirePermission('attendance.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT c.*, s.full_name AS student_name, s.admission_no
     FROM attendance_corrections c
     JOIN students s ON s.id = c.student_id
     WHERE c.school_id = $1 ORDER BY c.created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ corrections: rows });
});

router.post('/corrections', requirePermission('attendance.correction.request'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      attendanceId: z.string().uuid(),
      requestedStatus: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'EXCUSED']),
      reason: z.string().trim().min(3),
    })
    .parse(req.body);

  const curRes = await query(`SELECT * FROM student_attendance WHERE id = $1 AND school_id = $2`, [
    data.attendanceId,
    req.user.school_id,
  ]);
  if (curRes.rows.length === 0) return res.status(404).json({ message: 'Attendance record not found' });
  const att = curRes.rows[0];

  const { rows } = await query(
    `INSERT INTO attendance_corrections (
       school_id, attendance_id, student_id, attendance_date, original_status,
       requested_status, reason, requested_by, requested_by_name
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      req.user.school_id,
      att.id,
      att.student_id,
      att.attendance_date,
      att.status,
      data.requestedStatus,
      data.reason,
      req.user.id,
      req.user.full_name || 'Staff',
    ]
  );
  return res.status(201).json({ correction: rows[0] });
});

router.post('/corrections/:correctionId/approve', requirePermission('attendance.correction.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const updated = await withTransaction(async (client) => {
    const cRes = await client.query(
      `SELECT * FROM attendance_corrections WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [req.params.correctionId, req.user.school_id]
    );
    if (cRes.rows.length === 0) return null;
    const c = cRes.rows[0];
    await client.query(`UPDATE student_attendance SET status = $1 WHERE id = $2`, [
      c.requested_status,
      c.attendance_id,
    ]);
    const { rows } = await client.query(
      `UPDATE attendance_corrections SET status = 'APPROVED', decided_by = $1, decided_at = NOW()
       WHERE id = $2 RETURNING *`,
      [req.user.id, c.id]
    );
    return rows[0];
  });
  if (!updated) return res.status(404).json({ message: 'Correction request not found' });
  return res.json({ correction: updated });
});

router.post('/:sessionId/lock', requirePermission('attendance.lock'), async (req, res) => {
  await ensureDatabaseReady();
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE attendance_sessions SET is_locked = TRUE, status = 'LOCKED', locked_at = NOW(), locked_by = $1
       WHERE id = $2 AND school_id = $3`,
      [req.user.id, req.params.sessionId, req.user.school_id]
    );
    await client.query(
      `INSERT INTO attendance_lock_history (school_id, session_id, action, reason, actor_id, actor_name)
       VALUES ($1,$2,'LOCKED','Session locked',$3,$4)`,
      [req.user.school_id, req.params.sessionId, req.user.id, req.user.full_name || 'Admin']
    );
  });
  return res.json({ locked: true });
});

router.post('/:sessionId/unlock', requirePermission('attendance.unlock'), async (req, res) => {
  await ensureDatabaseReady();
  const { reason } = z.object({ reason: z.string().trim().min(3) }).parse(req.body);
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE attendance_sessions SET is_locked = FALSE, status = 'SUBMITTED', unlock_reason = $1
       WHERE id = $2 AND school_id = $3`,
      [reason, req.params.sessionId, req.user.school_id]
    );
    await client.query(
      `INSERT INTO attendance_lock_history (school_id, session_id, action, reason, actor_id, actor_name)
       VALUES ($1,$2,'UNLOCKED',$3,$4,$5)`,
      [req.user.school_id, req.params.sessionId, reason, req.user.id, req.user.full_name || 'Admin']
    );
  });
  return res.json({ unlocked: true });
});

module.exports = router;
