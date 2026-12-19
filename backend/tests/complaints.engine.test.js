const test = require('node:test');
const assert = require('node:assert/strict');

const {
  isValidTransition,
  requiresReason,
  hasConflictOfInterest,
  canViewComplaint,
  calculateSlaDueDates,
  generateAnonymousToken,
  hashAnonymousToken,
} = require('../src/utils/complaintsEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('Workflow state machine validates transitions and mandatory reasons', () => {
  assert.equal(isValidTransition('SUBMITTED', 'ACKNOWLEDGED'), true);
  assert.equal(isValidTransition('SUBMITTED', 'CLOSED'), false);
  assert.equal(isValidTransition('RESOLVED', 'REOPENED'), true);
  assert.equal(isValidTransition('REJECTED', 'IN_PROGRESS'), false);

  assert.equal(requiresReason('REJECTED'), true);
  assert.equal(requiresReason('REOPENED'), true);
  assert.equal(requiresReason('ESCALATED'), true);
  assert.equal(requiresReason('ACKNOWLEDGED'), false);
});

test('Conflict of interest and confidential case visibility are strictly enforced', () => {
  assert.equal(hasConflictOfInterest({ actorUserId: 'u-1', accusedUserId: 'u-1' }), true);
  assert.equal(hasConflictOfInterest({ actorUserId: 'u-2', accusedUserId: 'u-1' }), false);

  const confidentialCase = { is_confidential: true, reporter_user_id: 'u-rep', accused_user_id: 'u-acc' };
  assert.equal(canViewComplaint({ userId: 'u-acc', isSchoolAdmin: true, complaint: confidentialCase }), false);
  assert.equal(canViewComplaint({ userId: 'u-staff', permissions: ['complaint.view'], complaint: confidentialCase }), false);
  assert.equal(canViewComplaint({ userId: 'u-dso', permissions: ['complaint.sensitive.view'], complaint: confidentialCase }), true);
  assert.equal(canViewComplaint({ userId: 'u-rep', permissions: [], complaint: confidentialCase }), true);
});

test('calculateSlaDueDates skips Sundays and configured school holidays', () => {
  const { slaAckDueAt, slaResolveDueAt } = calculateSlaDueDates({
    submittedAt: new Date('2026-12-19T10:00:00Z'), // Saturday
    ackHours: 24,
    resolveHours: 48,
    holidayDates: ['2026-12-21'],
  });
  assert.ok(slaAckDueAt > new Date('2026-12-20T10:00:00Z'));
  assert.ok(slaResolveDueAt > slaAckDueAt);
});

test('Anonymous tokens are unguessable and hashed with SHA-256', () => {
  const t1 = generateAnonymousToken();
  const t2 = generateAnonymousToken();
  assert.notEqual(t1, t2);
  const h1 = hashAnonymousToken(t1);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, t1);
});

test('All 22 complaint.* RBAC permissions are registered', () => {
  const keys = AVAILABLE_PERMISSIONS.filter((p) => String(p.key).startsWith('complaint.'));
  assert.equal(keys.length, 22);
});
