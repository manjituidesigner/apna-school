const test = require('node:test');
const assert = require('node:assert/strict');

const {
  toPaise,
  fromPaise,
  calculateDueDate,
  calculateOverdueDays,
  calculateLibraryFinePaise,
  canMemberBorrow,
  canRenewLoan,
  generateLibraryBarcodePayload,
} = require('../src/utils/libraryEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('calculateDueDate skips configured school holidays', () => {
  const due = calculateDueDate({
    issueDate: '2026-08-01',
    issueDays: 14,
    holidayDates: ['2026-08-15'],
  });
  assert.equal(due, '2026-08-16');
});

test('calculateLibraryFinePaise respects grace period and maxFineCap', () => {
  const withinGrace = calculateLibraryFinePaise({
    dueDate: '2026-09-01',
    returnDate: '2026-09-03',
    graceDays: 2,
    finePerDay: 5,
    maxFineCap: 200,
  });
  assert.equal(withinGrace.overdueDays, 0);
  assert.equal(withinGrace.finePaise, 0);

  const late = calculateLibraryFinePaise({
    dueDate: '2026-09-01',
    returnDate: '2026-09-08',
    graceDays: 2,
    finePerDay: 5,
    maxFineCap: 200,
  });
  assert.equal(late.overdueDays, 5);
  assert.equal(late.finePaise, toPaise(25));

  const capped = calculateLibraryFinePaise({
    dueDate: '2026-09-01',
    returnDate: '2026-12-01',
    graceDays: 2,
    finePerDay: 5,
    maxFineCap: 200,
  });
  assert.equal(fromPaise(capped.finePaise), 200);
});

test('canMemberBorrow and canRenewLoan enforce limits, status, and reservation priority', () => {
  assert.equal(canMemberBorrow({ activeLoansCount: 2, maxBooks: 3, membershipStatus: 'ACTIVE' }).allowed, true);
  assert.equal(canMemberBorrow({ activeLoansCount: 3, maxBooks: 3, membershipStatus: 'ACTIVE' }).allowed, false);
  assert.equal(canMemberBorrow({ activeLoansCount: 0, maxBooks: 3, membershipStatus: 'SUSPENDED' }).allowed, false);

  assert.equal(canRenewLoan({ renewalCount: 1, maxRenewals: 2, hasBlockingReservation: false, isOverdue: false }).allowed, true);
  assert.equal(canRenewLoan({ renewalCount: 2, maxRenewals: 2, hasBlockingReservation: false, isOverdue: false }).allowed, false);
  assert.equal(canRenewLoan({ renewalCount: 0, maxRenewals: 2, hasBlockingReservation: true, isOverdue: false }).allowed, false);
  assert.equal(canRenewLoan({ renewalCount: 0, maxRenewals: 2, hasBlockingReservation: false, isOverdue: true, allowOverdueRenewal: false }).allowed, false);
});

test('generateLibraryBarcodePayload creates school-scoped code without exposing UUIDs', () => {
  const payload = generateLibraryBarcodePayload({ schoolCode: 'st-soldier', accessionNumber: 'LIB-2026-000001' });
  assert.equal(payload, 'APNALIB:ST-SOLDIER:LIB-2026-000001');
});

test('All 32 library.* RBAC permissions are registered', () => {
  const libKeys = AVAILABLE_PERMISSIONS.filter((p) => String(p.key).startsWith('library.'));
  assert.equal(libKeys.length, 32);
});
