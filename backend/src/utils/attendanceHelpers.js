function toMins(hhmm) {
  const [h, m] = String(hhmm || '08:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function calculateLateMinutes(arrivalTime, expectedTime = '08:00', graceMinutes = 15) {
  const diff = toMins(arrivalTime) - toMins(expectedTime);
  if (diff <= graceMinutes) return 0;
  return diff;
}

function calculateAttendancePercentage({
  present = 0,
  late = 0,
  halfDay = 0,
  absent = 0,
  onLeave = 0,
  treatLeaveAsPresent = false,
}) {
  const eligible = present + late + halfDay + absent + onLeave;
  if (eligible <= 0) return 0;
  const attended = present + late + halfDay * 0.5 + (treatLeaveAsPresent ? onLeave : 0);
  return Math.round((attended / eligible) * 1000) / 10;
}

async function isHolidayOrWeeklyOff(client, schoolId, dateStr) {
  const holRes = await client.query(
    `SELECT name FROM school_holidays
     WHERE school_id = $1 AND status = 'ACTIVE' AND $2::date BETWEEN start_date AND end_date
     LIMIT 1`,
    [schoolId, dateStr]
  );
  if (holRes.rows.length > 0) {
    return { isNonWorking: true, reason: `Holiday: ${holRes.rows[0].name}` };
  }

  const dow = new Date(`${dateStr}T00:00:00`).getDay();
  const wdRes = await client.query(
    `SELECT day_type FROM school_working_days WHERE school_id = $1 AND day_of_week = $2`,
    [schoolId, dow]
  );
  const dayType = wdRes.rows[0]?.day_type || (dow === 0 ? 'WEEKLY_OFF' : 'WORKING');
  if (dayType === 'WEEKLY_OFF') {
    return { isNonWorking: true, reason: 'Scheduled Weekly Off' };
  }
  return { isNonWorking: false, reason: null };
}

module.exports = {
  calculateLateMinutes,
  calculateAttendancePercentage,
  isHolidayOrWeeklyOff,
};
