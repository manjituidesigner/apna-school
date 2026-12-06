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

const DEFAULT_WORKING_DAYS = [
  { dayOfWeek: 1, dayName: 'Monday', dayType: 'WORKING' },
  { dayOfWeek: 2, dayName: 'Tuesday', dayType: 'WORKING' },
  { dayOfWeek: 3, dayName: 'Wednesday', dayType: 'WORKING' },
  { dayOfWeek: 4, dayName: 'Thursday', dayType: 'WORKING' },
  { dayOfWeek: 5, dayName: 'Friday', dayType: 'WORKING' },
  { dayOfWeek: 6, dayName: 'Saturday', dayType: 'HALF_DAY' },
  { dayOfWeek: 0, dayName: 'Sunday', dayType: 'WEEKLY_OFF' },
];

const holidaySchema = z
  .object({
    name: z.string().trim().min(2, 'Holiday name is required').max(150),
    category: z.string().trim().max(40).default('CUSTOM'),
    startDate: z.string().min(8),
    endDate: z.string().min(8),
    description: z.string().max(400).optional().nullable(),
    colour: z.string().max(20).default('#EF4444'),
    scope: z.enum(['ALL', 'CLASSES', 'DEPARTMENTS']).default('ALL'),
    notifyParents: z.boolean().default(false),
    notifyStaff: z.boolean().default(false),
    classIds: z.array(z.string().uuid()).default([]),
    departmentIds: z.array(z.string().uuid()).default([]),
  })
  .refine((d) => new Date(d.endDate) >= new Date(d.startDate), {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });

// ==================== CALENDAR OVERVIEW & VIEWS ====================

router.get('/calendar/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [holRes, upcomingHolRes, specRes, eventsRes, workingDaysRes] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS total FROM school_holidays WHERE school_id = $1 AND status = 'ACTIVE'`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS upcoming FROM school_holidays WHERE school_id = $1 AND status = 'ACTIVE' AND start_date >= CURRENT_DATE`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS special FROM special_working_days WHERE school_id = $1 AND status = 'ACTIVE'`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS events FROM school_events WHERE school_id = $1 AND event_date >= CURRENT_DATE`,
      [schoolId]
    ),
    query(
      `SELECT day_of_week, day_type FROM school_working_days WHERE school_id = $1`,
      [schoolId]
    ),
  ]);

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const wdMap = {};
  for (const r of workingDaysRes.rows) wdMap[r.day_of_week] = r.day_type;
  let workingDaysCount = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(now.getFullYear(), now.getMonth(), d).getDay();
    const dt = wdMap[dow] || (dow === 0 ? 'WEEKLY_OFF' : 'WORKING');
    if (dt !== 'WEEKLY_OFF') workingDaysCount++;
  }

  return res.json({
    summary: {
      totalCalendarDays: daysInMonth,
      workingDays: workingDaysCount,
      holidays: holRes.rows[0]?.total ?? 0,
      upcomingHolidays: upcomingHolRes.rows[0]?.upcoming ?? 0,
      specialWorkingDays: specRes.rows[0]?.special ?? 0,
      upcomingEvents: eventsRes.rows[0]?.events ?? 0,
    },
  });
});

router.get('/calendar/month', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;

  const firstDay = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDate = new Date(year, month, 0).getDate();
  const lastDay = `${year}-${String(month).padStart(2, '0')}-${String(lastDate).padStart(2, '0')}`;

  const [holidaysRes, vacationsRes, specialRes, workingRes, eventsRes] = await Promise.all([
    query(
      `SELECT * FROM school_holidays
       WHERE school_id = $1 AND status = 'ACTIVE'
         AND start_date <= $3::date AND end_date >= $2::date
       ORDER BY start_date ASC`,
      [schoolId, firstDay, lastDay]
    ),
    query(
      `SELECT * FROM school_vacations
       WHERE school_id = $1 AND status = 'ACTIVE'
         AND start_date <= $3::date AND end_date >= $2::date
       ORDER BY start_date ASC`,
      [schoolId, firstDay, lastDay]
    ),
    query(
      `SELECT * FROM special_working_days
       WHERE school_id = $1 AND status = 'ACTIVE'
         AND work_date BETWEEN $2::date AND $3::date
       ORDER BY work_date ASC`,
      [schoolId, firstDay, lastDay]
    ),
    query(`SELECT * FROM school_working_days WHERE school_id = $1 ORDER BY day_of_week ASC`, [
      schoolId,
    ]),
    query(
      `SELECT * FROM school_events
       WHERE school_id = $1 AND event_date BETWEEN $2::date AND $3::date
       ORDER BY event_date ASC`,
      [schoolId, firstDay, lastDay]
    ),
  ]);

  return res.json({
    year,
    month,
    holidays: holidaysRes.rows,
    vacations: vacationsRes.rows,
    specialWorkingDays: specialRes.rows,
    workingDays: workingRes.rows.length ? workingRes.rows : DEFAULT_WORKING_DAYS,
    events: eventsRes.rows,
  });
});

router.get('/calendar/year', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const year = Number(req.query.year) || new Date().getFullYear();
  const [holidaysRes, vacationsRes] = await Promise.all([
    query(
      `SELECT * FROM school_holidays
       WHERE school_id = $1 AND status = 'ACTIVE'
         AND EXTRACT(YEAR FROM start_date) = $2
       ORDER BY start_date ASC`,
      [schoolId, year]
    ),
    query(
      `SELECT * FROM school_vacations
       WHERE school_id = $1 AND status = 'ACTIVE'
         AND EXTRACT(YEAR FROM start_date) = $2
       ORDER BY start_date ASC`,
      [schoolId, year]
    ),
  ]);
  return res.json({ year, holidays: holidaysRes.rows, vacations: vacationsRes.rows });
});

router.get('/calendar', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM school_holidays WHERE school_id = $1 AND status = 'ACTIVE' ORDER BY start_date ASC`,
    [req.user.school_id]
  );
  return res.json({ holidays: rows });
});

// ==================== HOLIDAYS ====================

router.get('/holidays', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';

  const conditions = ['school_id = $1'];
  const params = [schoolId];
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`name ILIKE $${params.length}`);
  }
  if (category) {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT * FROM school_holidays WHERE ${conditions.join(' AND ')} ORDER BY start_date ASC`,
    params
  );
  return res.json({ holidays: rows });
});

router.get('/holidays/:id', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM school_holidays WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Holiday not found' });
  return res.json({ holiday: rows[0] });
});

router.post('/holidays', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = holidaySchema.parse(req.body);
  const schoolId = req.user.school_id;

  const overlapRes = await query(
    `SELECT name FROM school_holidays
     WHERE school_id = $1 AND status = 'ACTIVE'
       AND start_date <= $3::date AND end_date >= $2::date
     LIMIT 1`,
    [schoolId, data.startDate, data.endDate]
  );

  const holiday = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO school_holidays (
         school_id, name, category, start_date, end_date, description,
         colour, scope, notify_parents, notify_staff, status
       ) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, 'ACTIVE')
       RETURNING *`,
      [
        schoolId,
        data.name,
        data.category,
        data.startDate,
        data.endDate,
        data.description || null,
        data.colour,
        data.scope,
        data.notifyParents,
        data.notifyStaff,
      ]
    );
    const h = ins.rows[0];
    for (const cid of data.classIds) {
      await client.query(
        `INSERT INTO school_holiday_classes (holiday_id, class_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [h.id, cid]
      );
    }
    for (const did of data.departmentIds) {
      await client.query(
        `INSERT INTO school_holiday_departments (holiday_id, department_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [h.id, did]
      );
    }
    return h;
  });

  return res.status(201).json({
    holiday,
    overlapWarning: overlapRes.rows[0]?.name
      ? `Note: Dates overlap with "${overlapRes.rows[0].name}"`
      : null,
  });
});

router.put('/holidays/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = holidaySchema.parse(req.body);
  const { rows } = await query(
    `UPDATE school_holidays
     SET name = $1, category = $2, start_date = $3::date, end_date = $4::date,
         description = $5, colour = $6, scope = $7, notify_parents = $8, notify_staff = $9,
         updated_at = NOW()
     WHERE id = $10 AND school_id = $11 RETURNING *`,
    [
      data.name,
      data.category,
      data.startDate,
      data.endDate,
      data.description || null,
      data.colour,
      data.scope,
      data.notifyParents,
      data.notifyStaff,
      req.params.id,
      req.user.school_id,
    ]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Holiday not found' });
  return res.json({ holiday: rows[0] });
});

router.patch('/holidays/:id/status', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { status } = z.object({ status: z.enum(['ACTIVE', 'ARCHIVED']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE school_holidays SET status = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [status, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Holiday not found' });
  return res.json({ holiday: rows[0] });
});

router.delete('/holidays/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  await query(`DELETE FROM school_holidays WHERE id = $1 AND school_id = $2`, [
    req.params.id,
    req.user.school_id,
  ]);
  return res.json({ deleted: true });
});

// ==================== WORKING DAYS ====================

router.get('/working-days', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT day_of_week AS "dayOfWeek", day_name AS "dayName", day_type AS "dayType"
     FROM school_working_days WHERE school_id = $1 ORDER BY day_of_week ASC`,
    [req.user.school_id]
  );
  return res.json({ workingDays: rows.length === 7 ? rows : DEFAULT_WORKING_DAYS });
});

router.put('/working-days', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { days } = z
    .object({
      days: z.array(
        z.object({
          dayOfWeek: z.number().int().min(0).max(6),
          dayName: z.string(),
          dayType: z.enum(['WORKING', 'WEEKLY_OFF', 'HALF_DAY', 'OPTIONAL_WORKING']),
        })
      ),
    })
    .parse(req.body);

  await withTransaction(async (client) => {
    for (const d of days) {
      await client.query(
        `INSERT INTO school_working_days (school_id, day_of_week, day_name, day_type)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (school_id, day_of_week) DO UPDATE SET
           day_type = EXCLUDED.day_type, updated_at = NOW()`,
        [req.user.school_id, d.dayOfWeek, d.dayName, d.dayType]
      );
    }
  });

  return res.json({ workingDays: days });
});

// ==================== SPECIAL WORKING DAYS ====================

router.get('/special-working-days', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM special_working_days WHERE school_id = $1 ORDER BY work_date ASC`,
    [req.user.school_id]
  );
  return res.json({ specialWorkingDays: rows });
});

router.post('/special-working-days', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      title: z.string().trim().min(2).max(150),
      workDate: z.string().min(8),
      workingHours: z.string().max(40).default('08:00 - 14:00'),
      reason: z.string().max(300).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO special_working_days (school_id, title, work_date, working_hours, reason)
     VALUES ($1, $2, $3::date, $4, $5) RETURNING *`,
    [req.user.school_id, data.title, data.workDate, data.workingHours, data.reason || null]
  );
  return res.status(201).json({ specialWorkingDay: rows[0] });
});

router.put('/special-working-days/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      title: z.string().trim().min(2).max(150),
      workDate: z.string().min(8),
      workingHours: z.string().max(40).default('08:00 - 14:00'),
      reason: z.string().max(300).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `UPDATE special_working_days
     SET title = $1, work_date = $2::date, working_hours = $3, reason = $4, updated_at = NOW()
     WHERE id = $5 AND school_id = $6 RETURNING *`,
    [data.title, data.workDate, data.workingHours, data.reason || null, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Record not found' });
  return res.json({ specialWorkingDay: rows[0] });
});

// ==================== VACATIONS ====================

router.get('/vacations', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM school_vacations WHERE school_id = $1 ORDER BY start_date ASC`,
    [req.user.school_id]
  );
  return res.json({ vacations: rows });
});

router.post('/vacations', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(150),
      vacationType: z.string().default('SUMMER'),
      startDate: z.string().min(8),
      endDate: z.string().min(8),
      description: z.string().max(400).optional().nullable(),
    })
    .refine((d) => new Date(d.endDate) >= new Date(d.startDate), {
      message: 'End date must be on or after start date',
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO school_vacations (school_id, name, vacation_type, start_date, end_date, description)
     VALUES ($1, $2, $3, $4::date, $5::date, $6) RETURNING *`,
    [req.user.school_id, data.name, data.vacationType, data.startDate, data.endDate, data.description || null]
  );
  return res.status(201).json({ vacation: rows[0] });
});

router.put('/vacations/:id', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(150),
      vacationType: z.string().default('SUMMER'),
      startDate: z.string().min(8),
      endDate: z.string().min(8),
      description: z.string().max(400).optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `UPDATE school_vacations
     SET name = $1, vacation_type = $2, start_date = $3::date, end_date = $4::date,
         description = $5, updated_at = NOW()
     WHERE id = $6 AND school_id = $7 RETURNING *`,
    [data.name, data.vacationType, data.startDate, data.endDate, data.description || null, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Vacation not found' });
  return res.json({ vacation: rows[0] });
});

// ==================== SCHOOL TIMINGS ====================

router.get('/calendar/timings', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT * FROM school_timings WHERE school_id = $1 ORDER BY timing_type ASC`,
    [req.user.school_id]
  );
  return res.json({ timings: rows });
});

router.put('/calendar/timings', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      timingType: z.enum(['WEEKDAY', 'SATURDAY', 'HALF_DAY', 'SPECIAL']).default('WEEKDAY'),
      openingTime: z.string().default('08:00'),
      closingTime: z.string().default('14:00'),
      assemblyTime: z.string().default('08:10'),
      firstPeriodStart: z.string().default('08:30'),
      lunchBreak: z.string().default('11:30 - 12:00'),
      lastPeriodEnd: z.string().default('13:50'),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO school_timings (
       school_id, timing_type, opening_time, closing_time, assembly_time,
       first_period_start, lunch_break, last_period_end
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (school_id, timing_type) DO UPDATE SET
       opening_time = EXCLUDED.opening_time,
       closing_time = EXCLUDED.closing_time,
       assembly_time = EXCLUDED.assembly_time,
       first_period_start = EXCLUDED.first_period_start,
       lunch_break = EXCLUDED.lunch_break,
       last_period_end = EXCLUDED.last_period_end,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      data.timingType,
      data.openingTime,
      data.closingTime,
      data.assemblyTime,
      data.firstPeriodStart,
      data.lunchBreak,
      data.lastPeriodEnd,
    ]
  );
  return res.json({ timing: rows[0] });
});

module.exports = router;
