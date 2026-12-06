function toMinutes(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function periodsOverlap(startA, endA, startB, endB) {
  const sA = toMinutes(startA);
  const eA = toMinutes(endA);
  const sB = toMinutes(startB);
  const eB = toMinutes(endB);
  return sA < eB && sB < eA;
}

async function detectTimetableConflicts(client, schoolId, timetableId) {
  const [entriesRes, availRes] = await Promise.all([
    client.query(
      `SELECT e.*, p.name AS period_name, p.period_type, p.period_number,
              c.name AS class_name, u.full_name AS teacher_name, r.room_name
       FROM timetable_entries e
       JOIN timetable_periods p ON p.id = e.period_id
       JOIN classes c ON c.id = e.class_id
       JOIN users u ON u.id = e.teacher_id
       LEFT JOIN school_rooms r ON r.id = e.room_id
       WHERE e.school_id = $1 AND e.timetable_id = $2`,
      [schoolId, timetableId]
    ),
    client.query(`SELECT * FROM teacher_availability WHERE school_id = $1`, [schoolId]),
  ]);

  const entries = entriesRes.rows;
  const availMap = new Map(availRes.rows.map((a) => [a.teacher_id, a]));
  const conflicts = [];

  const teacherSlotMap = new Map();
  const roomSlotMap = new Map();
  const teacherDayCount = new Map();
  const teacherWeekCount = new Map();

  for (const e of entries) {
    // 1. Break period assignment check
    if (['SHORT_BREAK', 'LUNCH_BREAK', 'ASSEMBLY'].includes(e.period_type)) {
      conflicts.push({
        conflictType: 'INVALID_BREAK_ASSIGNMENT',
        severity: 'CRITICAL',
        description: `${e.class_name} has a teaching entry scheduled during ${e.period_name} (${e.period_type})`,
        dayOfWeek: e.day_of_week,
        periodId: e.period_id,
        classId: e.class_id,
        teacherId: e.teacher_id,
        roomId: e.room_id,
        suggestedResolution: 'Move this subject to a TEACHING period.',
      });
    }

    // 2. Teacher simultaneous slot check
    const tKey = `${e.teacher_id}:${e.day_of_week}:${e.period_id}`;
    if (teacherSlotMap.has(tKey)) {
      const other = teacherSlotMap.get(tKey);
      conflicts.push({
        conflictType: 'TEACHER_CONFLICT',
        severity: 'CRITICAL',
        description: `${e.teacher_name} is double-booked in ${other.class_name} and ${e.class_name} on day ${e.day_of_week}, ${e.period_name}`,
        dayOfWeek: e.day_of_week,
        periodId: e.period_id,
        classId: e.class_id,
        teacherId: e.teacher_id,
        roomId: e.room_id,
        suggestedResolution: 'Reassign one of the classes to another eligible teacher or period.',
      });
    } else {
      teacherSlotMap.set(tKey, e);
    }

    // 3. Room simultaneous slot check
    if (e.room_id) {
      const rKey = `${e.room_id}:${e.day_of_week}:${e.period_id}`;
      if (roomSlotMap.has(rKey)) {
        const other = roomSlotMap.get(rKey);
        conflicts.push({
          conflictType: 'ROOM_CONFLICT',
          severity: 'CRITICAL',
          description: `Room ${e.room_name || e.room_id} is double-booked for ${other.class_name} and ${e.class_name}`,
          dayOfWeek: e.day_of_week,
          periodId: e.period_id,
          classId: e.class_id,
          teacherId: e.teacher_id,
          roomId: e.room_id,
          suggestedResolution: 'Assign a different available classroom.',
        });
      } else {
        roomSlotMap.set(rKey, e);
      }
    }

    // 4. Teacher availability & workload checks
    const avail = availMap.get(e.teacher_id);
    const tdKey = `${e.teacher_id}:${e.day_of_week}`;
    teacherDayCount.set(tdKey, (teacherDayCount.get(tdKey) || 0) + 1);
    teacherWeekCount.set(e.teacher_id, (teacherWeekCount.get(e.teacher_id) || 0) + 1);

    if (avail) {
      const unavailDays = Array.isArray(avail.unavailable_days) ? avail.unavailable_days : [];
      if (unavailDays.includes(e.day_of_week)) {
        conflicts.push({
          conflictType: 'TEACHER_UNAVAILABLE',
          severity: 'CRITICAL',
          description: `${e.teacher_name} is marked unavailable on day ${e.day_of_week}`,
          dayOfWeek: e.day_of_week,
          periodId: e.period_id,
          classId: e.class_id,
          teacherId: e.teacher_id,
          suggestedResolution: 'Move period to an available day for this teacher.',
        });
      }
      if (teacherDayCount.get(tdKey) > avail.max_daily_periods) {
        conflicts.push({
          conflictType: 'DAILY_WORKLOAD_EXCEEDED',
          severity: 'WARNING',
          description: `${e.teacher_name} exceeds max daily periods (${avail.max_daily_periods}) on day ${e.day_of_week}`,
          dayOfWeek: e.day_of_week,
          teacherId: e.teacher_id,
          suggestedResolution: 'Distribute periods across other weekdays.',
        });
      }
    }
  }

  for (const [teacherId, total] of teacherWeekCount.entries()) {
    const avail = availMap.get(teacherId);
    if (avail && total > avail.max_weekly_periods) {
      conflicts.push({
        conflictType: 'WEEKLY_WORKLOAD_EXCEEDED',
        severity: 'WARNING',
        description: `Teacher exceeds max weekly workload (${total} > ${avail.max_weekly_periods})`,
        teacherId,
        suggestedResolution: 'Reduce weekly periods or assign another teacher.',
      });
    }
  }

  await client.query(`DELETE FROM timetable_conflicts WHERE timetable_id = $1`, [timetableId]);
  for (const c of conflicts) {
    await client.query(
      `INSERT INTO timetable_conflicts (
         school_id, timetable_id, conflict_type, severity, description,
         day_of_week, period_id, class_id, teacher_id, room_id, suggested_resolution
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        schoolId,
        timetableId,
        c.conflictType,
        c.severity,
        c.description,
        c.dayOfWeek ?? null,
        c.periodId ?? null,
        c.classId ?? null,
        c.teacherId ?? null,
        c.roomId ?? null,
        c.suggestedResolution ?? null,
      ]
    );
  }

  const criticalCount = conflicts.filter((c) => c.severity === 'CRITICAL').length;
  const warningCount = conflicts.filter((c) => c.severity === 'WARNING').length;
  return { conflicts, criticalCount, warningCount };
}

async function generateDeterministicTimetable(client, schoolId, timetableId, { maxIterations = 5000 } = {}) {
  const [wdRes, periodsRes, reqsRes, availRes, roomsRes] = await Promise.all([
    client.query(
      `SELECT day_of_week FROM school_working_days WHERE school_id = $1 AND day_type != 'WEEKLY_OFF' ORDER BY day_of_week ASC`,
      [schoolId]
    ),
    client.query(
      `SELECT * FROM timetable_periods
       WHERE school_id = $1 AND is_active = TRUE AND period_type IN ('TEACHING','ACTIVITY','SPORTS','LIBRARY')
       ORDER BY period_number ASC`,
      [schoolId]
    ),
    client.query(
      `SELECT cs.class_id, c.name AS class_name, cs.subject_id, sub.name AS subject_name,
              COALESCE(cs.weekly_periods, 4)::int AS weekly_periods,
              sta.teacher_id
       FROM class_subjects cs
       JOIN classes c ON c.id = cs.class_id
       JOIN subjects sub ON sub.id = cs.subject_id
       LEFT JOIN subject_teacher_assignments sta ON sta.class_subject_id = cs.id AND sta.status = 'ACTIVE'
       WHERE cs.school_id = $1`,
      [schoolId]
    ),
    client.query(`SELECT * FROM teacher_availability WHERE school_id = $1`, [schoolId]),
    client.query(`SELECT id FROM school_rooms WHERE school_id = $1 AND is_active = TRUE ORDER BY room_number ASC`, [schoolId]),
  ]);

  const workingDays = wdRes.rows.length > 0 ? wdRes.rows.map((r) => r.day_of_week) : [1, 2, 3, 4, 5, 6];
  const periods = periodsRes.rows;
  const availMap = new Map(availRes.rows.map((a) => [a.teacher_id, a]));
  const rooms = roomsRes.rows;

  // Clear existing draft entries before deterministic generation
  await client.query(`DELETE FROM timetable_entries WHERE timetable_id = $1`, [timetableId]);

  const classBusy = new Set();
  const teacherBusy = new Set();
  const teacherDayCount = new Map();
  const teacherWeekCount = new Map();

  let scheduledCount = 0;
  let unscheduledCount = 0;
  const unsatisfied = [];
  let iterations = 0;

  for (const reqItem of reqsRes.rows) {
    if (!reqItem.teacher_id) {
      unscheduledCount += reqItem.weekly_periods;
      unsatisfied.push(`${reqItem.class_name} — ${reqItem.subject_name}: No teacher assigned`);
      continue;
    }

    const avail = availMap.get(reqItem.teacher_id);
    const maxDaily = avail?.max_daily_periods ?? 6;
    const maxWeekly = avail?.max_weekly_periods ?? 30;
    const unavailDays = Array.isArray(avail?.unavailable_days) ? avail.unavailable_days : [];

    let placed = 0;
    for (let k = 0; k < reqItem.weekly_periods; k++) {
      let placedThis = false;
      for (const day of workingDays) {
        if (unavailDays.includes(day)) continue;
        const tdKey = `${reqItem.teacher_id}:${day}`;
        if ((teacherDayCount.get(tdKey) || 0) >= maxDaily) continue;
        if ((teacherWeekCount.get(reqItem.teacher_id) || 0) >= maxWeekly) continue;

        for (const p of periods) {
          iterations++;
          if (iterations > maxIterations) break;
          const cKey = `${reqItem.class_id}:${day}:${p.id}`;
          const tKey = `${reqItem.teacher_id}:${day}:${p.id}`;
          if (classBusy.has(cKey) || teacherBusy.has(tKey)) continue;

          const roomId = rooms.length > 0 ? rooms[scheduledCount % rooms.length].id : null;
          await client.query(
            `INSERT INTO timetable_entries (
               school_id, timetable_id, class_id, day_of_week, period_id, subject_id, teacher_id, room_id
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [schoolId, timetableId, reqItem.class_id, day, p.id, reqItem.subject_id, reqItem.teacher_id, roomId]
          );

          classBusy.add(cKey);
          teacherBusy.add(tKey);
          teacherDayCount.set(tdKey, (teacherDayCount.get(tdKey) || 0) + 1);
          teacherWeekCount.set(reqItem.teacher_id, (teacherWeekCount.get(reqItem.teacher_id) || 0) + 1);
          placed++;
          scheduledCount++;
          placedThis = true;
          break;
        }
        if (placedThis || iterations > maxIterations) break;
      }
      if (!placedThis) {
        unscheduledCount++;
        unsatisfied.push(`${reqItem.class_name} — ${reqItem.subject_name}: Insufficient conflict-free slots`);
      }
    }
  }

  const conflictReport = await detectTimetableConflicts(client, schoolId, timetableId);
  await client.query(
    `UPDATE timetables SET status = $1, updated_at = NOW() WHERE id = $2`,
    [conflictReport.criticalCount > 0 ? 'CONFLICT_DETECTED' : 'GENERATED', timetableId]
  );

  const jobRes = await client.query(
    `INSERT INTO timetable_generation_jobs (
       school_id, timetable_id, status, scheduled_count, unscheduled_count, summary
     ) VALUES ($1,$2,'COMPLETED',$3,$4,$5::jsonb) RETURNING *`,
    [
      schoolId,
      timetableId,
      scheduledCount,
      unscheduledCount,
      JSON.stringify({ unsatisfied, criticalConflicts: conflictReport.criticalCount }),
    ]
  );

  return { job: jobRes.rows[0], conflictReport };
}

module.exports = {
  periodsOverlap,
  detectTimetableConflicts,
  generateDeterministicTimetable,
};
