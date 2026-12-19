const crypto = require('crypto');

const VALID_TRANSITIONS = {
  SUBMITTED: ['ACKNOWLEDGED', 'ASSIGNED', 'REJECTED', 'ESCALATED'],
  ACKNOWLEDGED: ['ASSIGNED', 'IN_PROGRESS', 'ESCALATED', 'REJECTED'],
  ASSIGNED: ['IN_PROGRESS', 'AWAITING_REPORTER', 'UNDER_REVIEW', 'ESCALATED'],
  IN_PROGRESS: ['AWAITING_REPORTER', 'UNDER_REVIEW', 'RESOLVED', 'ESCALATED'],
  AWAITING_REPORTER: ['IN_PROGRESS', 'ESCALATED', 'RESOLVED'],
  UNDER_REVIEW: ['IN_PROGRESS', 'RESOLVED', 'ESCALATED'],
  ESCALATED: ['ASSIGNED', 'IN_PROGRESS', 'UNDER_REVIEW', 'RESOLVED'],
  RESOLVED: ['CLOSED', 'REOPENED'],
  CLOSED: ['REOPENED'],
  REOPENED: ['ASSIGNED', 'IN_PROGRESS', 'ESCALATED'],
  REJECTED: [],
};

const REASON_REQUIRED_STATUSES = new Set(['REJECTED', 'REOPENED', 'ESCALATED']);

function isValidTransition(fromStatus, toStatus) {
  const from = String(fromStatus || '').toUpperCase();
  const to = String(toStatus || '').toUpperCase();
  return Array.isArray(VALID_TRANSITIONS[from]) && VALID_TRANSITIONS[from].includes(to);
}

function requiresReason(toStatus) {
  return REASON_REQUIRED_STATUSES.has(String(toStatus || '').toUpperCase());
}

function hasConflictOfInterest({ actorUserId, accusedUserId }) {
  if (!actorUserId || !accusedUserId) return false;
  return String(actorUserId) === String(accusedUserId);
}

function canViewComplaint({ userId, permissions = [], isSchoolAdmin = false, complaint }) {
  if (!complaint) return false;
  if (hasConflictOfInterest({ actorUserId: userId, accusedUserId: complaint.accused_user_id })) {
    return false;
  }
  const permSet = new Set(permissions);
  if (complaint.is_confidential) {
    if (String(complaint.reporter_user_id || '') === String(userId || '')) return true;
    return isSchoolAdmin || permSet.has('complaint.sensitive.view') || permSet.has('complaint.sensitive.manage');
  }
  return true;
}

function addHoursSkippingHolidays(startDate, hours, holidayDates = []) {
  const dt = new Date(startDate instanceof Date ? startDate.getTime() : startDate);
  const holidaySet = new Set((holidayDates || []).map((d) => String(d).slice(0, 10)));
  let remainingHours = Math.max(1, Number(hours || 1));
  let safety = 0;

  while (remainingHours > 0 && safety < 2000) {
    dt.setTime(dt.getTime() + 3600000);
    const iso = dt.toISOString().slice(0, 10);
    const day = dt.getUTCDay();
    if (day !== 0 && !holidaySet.has(iso)) {
      remainingHours -= 1;
    }
    safety += 1;
  }
  return dt;
}

function calculateSlaDueDates({ submittedAt = new Date(), ackHours = 24, resolveHours = 168, holidayDates = [] }) {
  return {
    slaAckDueAt: addHoursSkippingHolidays(submittedAt, ackHours, holidayDates),
    slaResolveDueAt: addHoursSkippingHolidays(submittedAt, resolveHours, holidayDates),
  };
}

function generateAnonymousToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function hashAnonymousToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

async function generateComplaintNumber(client, schoolId) {
  const year = new Date().getFullYear();
  const res = await client.query(
    `INSERT INTO complaint_sequences (school_id, year_num, last_seq)
     VALUES ($1, $2, 1)
     ON CONFLICT (school_id, year_num)
     DO UPDATE SET last_seq = complaint_sequences.last_seq + 1
     RETURNING last_seq`,
    [schoolId, year]
  );
  const seq = String(res.rows[0].last_seq).padStart(6, '0');
  return `CMP-${year}-${seq}`;
}

module.exports = {
  VALID_TRANSITIONS,
  isValidTransition,
  requiresReason,
  hasConflictOfInterest,
  canViewComplaint,
  addHoursSkippingHolidays,
  calculateSlaDueDates,
  generateAnonymousToken,
  hashAnonymousToken,
  generateComplaintNumber,
};
