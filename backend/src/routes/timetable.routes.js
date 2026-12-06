const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  detectTimetableConflicts,
  generateDeterministicTimetable,
  periodsOverlap,
} = require('../utils/timetableEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [classesRes, sectionsRes, entriesRes, teachersRes, conflictsRes, pubRes, totalReqRes] =
    await Promise.all([
      query(`SELECT COUNT(*)::int AS cnt FROM classes WHERE school_id = $1`, [schoolId]),
      query(`SELECT COUNT(*)::int AS cnt FROM class_sections WHERE school_id = $1`, [schoolId]),
      query(`SELECT COUNT(*)::int AS cnt FROM timetable_entries WHERE school_id = $1`, [schoolId]),
      query(`SELECT COUNT(DISTINCT teacher_id)::int AS cnt FROM timetable_entries WHERE school_id = $1`, [schoolId]),
      query(`SELECT COUNT(*)::int AS cnt FROM timetable_conflicts WHERE school_id = $1 AND severity = 'CRITICAL'`, [schoolId]),
      query(`SELECT COUNT(*)::int AS cnt FROM timetables WHERE school_id = $1 AND status = 'PUBLISHED'`, [schoolId]),
      query(`SELECT COALESCE(SUM(weekly_periods),0)::int AS cnt FROM class_subjects WHERE school_id = $1`, [schoolId]),
    ]);

  const scheduled = entriesRes.rows[0]?.cnt ?? 0;
  const required = totalReqRes.rows[0]?.cnt ?? 0;

  return res.json({
    stats: {
      totalClasses: classesRes.rows[0]?.cnt ?? 0,
      totalSections: sectionsRes.rows[0]?.cnt ?? 0,
      scheduledPeriods: scheduled,
      assignedTeachers: teachersRes.rows[0]?.cnt ?? 0,
      unassignedPeriods: Math.max(0, required - scheduled),
      conflicts: conflictsRes.rows[0]?.cnt ?? 0,
      publishedTimetables: pubRes.rows[0]?.cnt ?? 0,
    },
  });
});

// ==================== PERIODS ====================

router.get('/periods', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM timetable_periods WHERE school_id = $1 ORDER BY period_number ASC, start_time ASC`,
    [req.user.school_id]
  );
  return res.json({ periods: rows });
});

router.post('/periods', requirePermission('timetable.periods.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      periodNumber: z.number().int().min(1).max(20),
      name: z.string().trim().min(2).max(100),
      startTime: z.string().min(4).max(10),
      endTime: z.string().min(4).max(10),
      durationMins: z.number().int().min(5).max(180).default(40),
      periodType: z
        .enum(['ASSEMBLY', 'TEACHING', 'SHORT_BREAK', 'LUNCH_BREAK', 'ACTIVITY', 'SPORTS', 'LIBRARY', 'EXAM', 'CUSTOM'])
        .default('TEACHING'),
      applicableDays: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5, 6]),
    })
    .parse(req.body);

  const existing = await query(`SELECT * FROM timetable_periods WHERE school_id = $1 AND is_active = TRUE`, [
    req.user.school_id,
  ]);
  for (const p of existing.rows) {
    if (periodsOverlap(data.startTime, data.endTime, p.start_time, p.end_time)) {
      return res.status(409).json({
        message: `Period timing overlaps with existing "${p.name}" (${p.start_time} - ${p.end_time})`,
      });
    }
  }

  const { rows } = await query(
    `INSERT INTO timetable_periods (
       school_id, period_number, name, start_time, end_time, duration_mins, period_type, applicable_days
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING *`,
    [
      req.user.school_id,
      data.periodNumber,
      data.name,
      data.startTime,
      data.endTime,
      data.durationMins,
      data.periodType,
      JSON.stringify(data.applicableDays),
    ]
  );
  return res.status(201).json({ period: rows[0] });
});

router.delete('/periods/:periodId', requirePermission('timetable.periods.manage'), async (req, res) => {
  await ensureDatabaseReady();
  await query(`DELETE FROM timetable_periods WHERE id = $1 AND school_id = $2`, [
    req.params.periodId,
    req.user.school_id,
  ]);
  return res.json({ deleted: true });
});

// ==================== ROOMS ====================

router.get('/rooms', requirePermission('timetable.rooms.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM school_rooms WHERE school_id = $1 ORDER BY room_number ASC`,
    [req.user.school_id]
  );
  return res.json({ rooms: rows });
});

router.post('/rooms', requirePermission('timetable.rooms.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      roomName: z.string().trim().min(2).max(120),
      roomNumber: z.string().trim().min(1).max(40),
      building: z.string().optional().nullable(),
      floor: z.string().optional().nullable(),
      roomType: z.string().default('REGULAR_CLASSROOM'),
      seatingCapacity: z.number().int().min(1).default(40),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO school_rooms (school_id, room_name, room_number, building, floor, room_type, seating_capacity)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [
      req.user.school_id,
      data.roomName,
      data.roomNumber,
      data.building || null,
      data.floor || null,
      data.roomType,
      data.seatingCapacity,
    ]
  );
  return res.status(201).json({ room: rows[0] });
});

// ==================== TEMPLATES & TEACHER AVAILABILITY ====================

router.get('/templates', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM timetable_templates WHERE school_id = $1 ORDER BY created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ templates: rows });
});

router.post('/templates', requirePermission('timetable.templates.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(150),
      description: z.string().optional().nullable(),
      workingDays: z.array(z.number().int()).default([1, 2, 3, 4, 5, 6]),
    })
    .parse(req.body);
  const { rows } = await query(
    `INSERT INTO timetable_templates (school_id, name, description, working_days)
     VALUES ($1,$2,$3,$4::jsonb) RETURNING *`,
    [req.user.school_id, data.name, data.description || null, JSON.stringify(data.workingDays)]
  );
  return res.status(201).json({ template: rows[0] });
});

router.get('/teacher-availability', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT u.id AS teacher_id, u.full_name AS teacher_name,
            COALESCE(ta.max_daily_periods, 6)::int AS max_daily_periods,
            COALESCE(ta.max_weekly_periods, 30)::int AS max_weekly_periods,
            COALESCE(ta.unavailable_days, '[]'::jsonb) AS unavailable_days,
            (SELECT COUNT(*)::int FROM timetable_entries te WHERE te.teacher_id = u.id AND te.school_id = $1) AS assigned_periods
     FROM users u
     LEFT JOIN teacher_availability ta ON ta.teacher_id = u.id AND ta.school_id = $1
     WHERE u.school_id = $1 AND u.is_active = TRUE
     ORDER BY u.full_name ASC`,
    [req.user.school_id]
  );
  return res.json({ teachers: rows });
});

router.patch('/teacher-availability/:teacherId', requirePermission('timetable.teacher-availability.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      maxDailyPeriods: z.number().int().min(1).max(12).default(6),
      maxWeeklyPeriods: z.number().int().min(1).max(60).default(30),
      unavailableDays: z.array(z.number().int().min(0).max(6)).default([]),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO teacher_availability (school_id, teacher_id, max_daily_periods, max_weekly_periods, unavailable_days, updated_at)
     VALUES ($1,$2,$3,$4,$5::jsonb,NOW())
     ON CONFLICT (school_id, teacher_id) DO UPDATE SET
       max_daily_periods = EXCLUDED.max_daily_periods,
       max_weekly_periods = EXCLUDED.max_weekly_periods,
       unavailable_days = EXCLUDED.unavailable_days,
       updated_at = NOW()
     RETURNING *`,
    [req.user.school_id, req.params.teacherId, data.maxDailyPeriods, data.maxWeeklyPeriods, JSON.stringify(data.unavailableDays)]
  );
  return res.json({ availability: rows[0] });
});

// ==================== TIMETABLES, ENTRIES, GENERATION & PUBLISHING ====================

router.get('/', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT t.*, s.name AS session_name,
            (SELECT COUNT(*)::int FROM timetable_entries e WHERE e.timetable_id = t.id) AS entries_count,
            (SELECT COUNT(*)::int FROM timetable_conflicts c WHERE c.timetable_id = t.id AND c.severity = 'CRITICAL') AS critical_conflicts
     FROM timetables t
     JOIN academic_sessions s ON s.id = t.academic_session_id
     WHERE t.school_id = $1
     ORDER BY t.created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ timetables: rows });
});

router.post('/', requirePermission('timetable.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(180),
      academicSessionId: z.string().uuid(),
      effectiveFrom: z.string().optional().nullable(),
      effectiveTo: z.string().optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO timetables (school_id, academic_session_id, name, version_number, effective_from, effective_to, status, created_by)
     VALUES ($1,$2,$3,1,$4::date,$5::date,'DRAFT',$6) RETURNING *`,
    [req.user.school_id, data.academicSessionId, data.name, data.effectiveFrom || null, data.effectiveTo || null, req.user.id]
  );
  return res.status(201).json({ timetable: rows[0] });
});

router.get('/:timetableId/entries', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { classId } = req.query;
  const params = [req.user.school_id, req.params.timetableId];
  let where = 'e.school_id = $1 AND e.timetable_id = $2';
  if (classId) {
    params.push(String(classId));
    where += ` AND e.class_id = $${params.length}`;
  }
  const { rows } = await query(
    `SELECT e.*, p.name AS period_name, p.period_number, p.start_time, p.end_time,
            c.name AS class_name, cs.name AS section_name,
            sub.name AS subject_name, sub.code AS subject_code,
            u.full_name AS teacher_name, r.room_name, r.room_number
     FROM timetable_entries e
     JOIN timetable_periods p ON p.id = e.period_id
     JOIN classes c ON c.id = e.class_id
     LEFT JOIN class_sections cs ON cs.id = e.section_id
     JOIN subjects sub ON sub.id = e.subject_id
     JOIN users u ON u.id = e.teacher_id
     LEFT JOIN school_rooms r ON r.id = e.room_id
     WHERE ${where}
     ORDER BY e.day_of_week ASC, p.period_number ASC`,
    params
  );
  return res.json({ entries: rows });
});

router.post('/:timetableId/entries', requirePermission('timetable.entries.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      classId: z.string().uuid(),
      sectionId: z.string().uuid().optional().nullable(),
      dayOfWeek: z.number().int().min(0).max(6),
      periodId: z.string().uuid(),
      subjectId: z.string().uuid(),
      teacherId: z.string().uuid(),
      roomId: z.string().uuid().optional().nullable(),
    })
    .parse(req.body);

  const entry = await withTransaction(async (client) => {
    const ttRes = await client.query(`SELECT status FROM timetables WHERE id = $1 AND school_id = $2`, [
      req.params.timetableId,
      req.user.school_id,
    ]);
    if (ttRes.rows.length === 0) throw Object.assign(new Error('Timetable not found'), { status: 404 });
    if (ttRes.rows[0].status === 'PUBLISHED') {
      throw Object.assign(new Error('Published timetables cannot be edited directly. Create a new version.'), { status: 400 });
    }

    const pRes = await client.query(`SELECT period_type, name FROM timetable_periods WHERE id = $1`, [data.periodId]);
    if (pRes.rows[0] && ['SHORT_BREAK', 'LUNCH_BREAK', 'ASSEMBLY'].includes(pRes.rows[0].period_type)) {
      throw Object.assign(new Error(`Cannot assign teaching entry to ${pRes.rows[0].name}`), { status: 400 });
    }

    const tConflict = await client.query(
      `SELECT 1 FROM timetable_entries
       WHERE timetable_id = $1 AND teacher_id = $2 AND day_of_week = $3 AND period_id = $4`,
      [req.params.timetableId, data.teacherId, data.dayOfWeek, data.periodId]
    );
    if (tConflict.rows.length > 0) {
      throw Object.assign(new Error('Teacher already assigned during this period'), { status: 409 });
    }

    if (data.roomId) {
      const rConflict = await client.query(
        `SELECT 1 FROM timetable_entries
         WHERE timetable_id = $1 AND room_id = $2 AND day_of_week = $3 AND period_id = $4`,
        [req.params.timetableId, data.roomId, data.dayOfWeek, data.periodId]
      );
      if (rConflict.rows.length > 0) {
        throw Object.assign(new Error('Room already occupied during this period'), { status: 409 });
      }
    }

    const ins = await client.query(
      `INSERT INTO timetable_entries (
         school_id, timetable_id, class_id, section_id, day_of_week, period_id, subject_id, teacher_id, room_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        req.user.school_id,
        req.params.timetableId,
        data.classId,
        data.sectionId || null,
        data.dayOfWeek,
        data.periodId,
        data.subjectId,
        data.teacherId,
        data.roomId || null,
      ]
    );
    await detectTimetableConflicts(client, req.user.school_id, req.params.timetableId);
    return ins.rows[0];
  });

  return res.status(201).json({ entry });
});

router.delete('/:timetableId/entries/:entryId', requirePermission('timetable.entries.manage'), async (req, res) => {
  await ensureDatabaseReady();
  await query(`DELETE FROM timetable_entries WHERE id = $1 AND timetable_id = $2 AND school_id = $3`, [
    req.params.entryId,
    req.params.timetableId,
    req.user.school_id,
  ]);
  return res.json({ deleted: true });
});

router.post('/:timetableId/generate', requirePermission('timetable.generate'), async (req, res) => {
  await ensureDatabaseReady();
  const result = await withTransaction(async (client) => {
    const ttRes = await client.query(`SELECT status FROM timetables WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      req.params.timetableId,
      req.user.school_id,
    ]);
    if (ttRes.rows.length === 0) throw Object.assign(new Error('Timetable not found'), { status: 404 });
    if (ttRes.rows[0].status === 'PUBLISHED') {
      throw Object.assign(new Error('Cannot regenerate a published timetable. Create a new version.'), { status: 400 });
    }
    return generateDeterministicTimetable(client, req.user.school_id, req.params.timetableId);
  });
  return res.json(result);
});

router.post('/:timetableId/validate', requirePermission('timetable.validate'), async (req, res) => {
  await ensureDatabaseReady();
  const report = await withTransaction(async (client) =>
    detectTimetableConflicts(client, req.user.school_id, req.params.timetableId)
  );
  return res.json(report);
});

router.get('/:timetableId/conflicts', requirePermission('timetable.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM timetable_conflicts WHERE timetable_id = $1 AND school_id = $2 ORDER BY severity ASC, created_at DESC`,
    [req.params.timetableId, req.user.school_id]
  );
  return res.json({ conflicts: rows });
});

router.post('/:timetableId/publish', requirePermission('timetable.publish'), async (req, res) => {
  await ensureDatabaseReady();
  const published = await withTransaction(async (client) => {
    const report = await detectTimetableConflicts(client, req.user.school_id, req.params.timetableId);
    if (report.criticalCount > 0) {
      throw Object.assign(
        new Error(`Cannot publish timetable with ${report.criticalCount} critical conflict(s)`),
        { status: 409 }
      );
    }
    await client.query(
      `UPDATE timetables SET status = 'SUPERSEDED', updated_at = NOW()
       WHERE school_id = $1 AND status = 'PUBLISHED' AND id != $2`,
      [req.user.school_id, req.params.timetableId]
    );
    const { rows } = await client.query(
      `UPDATE timetables SET status = 'PUBLISHED', published_by = $1, published_at = NOW(), updated_at = NOW()
       WHERE id = $2 AND school_id = $3 RETURNING *`,
      [req.user.id, req.params.timetableId, req.user.school_id]
    );
    return rows[0];
  });
  return res.json({ timetable: published });
});

router.post('/:timetableId/create-version', requirePermission('timetable.create'), async (req, res) => {
  await ensureDatabaseReady();
  const newTt = await withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM timetables WHERE id = $1 AND school_id = $2`, [
      req.params.timetableId,
      req.user.school_id,
    ]);
    if (curRes.rows.length === 0) throw Object.assign(new Error('Timetable not found'), { status: 404 });
    const cur = curRes.rows[0];
    const ins = await client.query(
      `INSERT INTO timetables (school_id, academic_session_id, name, version_number, effective_from, effective_to, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',$7) RETURNING *`,
      [req.user.school_id, cur.academic_session_id, cur.name, cur.version_number + 1, cur.effective_from, cur.effective_to, req.user.id]
    );
    const next = ins.rows[0];
    await client.query(
      `INSERT INTO timetable_entries (school_id, timetable_id, class_id, section_id, day_of_week, period_id, subject_id, teacher_id, room_id)
       SELECT school_id, $1, class_id, section_id, day_of_week, period_id, subject_id, teacher_id, room_id
       FROM timetable_entries WHERE timetable_id = $2`,
      [next.id, cur.id]
    );
    return next;
  });
  return res.status(201).json({ timetable: newTt });
});

module.exports = router;
