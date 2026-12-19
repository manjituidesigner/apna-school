const test = require('node:test');
const assert = require('node:assert/strict');

const {
  toPaise,
  fromPaise,
  calculateLeaveDays,
  hasOverlappingLeave,
  canApproveLeave,
  calculateMonthlyPayrollPaise,
  canTransitionPayroll,
  maskBankAccount,
} = require('../src/utils/hrEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('calculateLeaveDays skips Sundays and holidays and supports half-day', () => {
  assert.equal(
    calculateLeaveDays({ startDate: '2026-12-21', endDate: '2026-12-21', isHalfDay: true }),
    0.5
  );
  // 2026-12-20 is Sunday; 2026-12-25 is holiday
  const days = calculateLeaveDays({
    startDate: '2026-12-19',
    endDate: '2026-12-26',
    holidayDates: ['2026-12-25'],
  });
  assert.equal(days, 6);
});

test('hasOverlappingLeave and canApproveLeave enforce overlap and self-approval guards', () => {
  const existing = [{ start_date: '2026-12-10', end_date: '2026-12-12', status: 'APPROVED' }];
  assert.equal(hasOverlappingLeave(existing, '2026-12-11', '2026-12-14'), true);
  assert.equal(hasOverlappingLeave(existing, '2026-12-13', '2026-12-15'), false);

  assert.equal(canApproveLeave({ applicantUserId: 'u-1', approverUserId: 'u-1' }).allowed, false);
  assert.equal(canApproveLeave({ applicantUserId: 'u-1', approverUserId: 'u-2' }).allowed, true);
});

test('calculateMonthlyPayrollPaise computes integer-paise gross, unpaid leave deduction, and net payable', () => {
  const calc = calculateMonthlyPayrollPaise({
    basicPaise: toPaise(30000),
    hraPaise: toPaise(10000),
    daPaise: toPaise(5000),
    allowancesPaise: toPaise(5000),
    pfPaise: toPaise(1800),
    ptPaise: toPaise(200),
    workingDays: 25,
    unpaidLeaveDays: 5,
  });
  // Full gross = 50,000; paidDays = 20/25 => 40,000; deductions = 2,000 => net = 38,000
  assert.equal(fromPaise(calc.fullGrossPaise), 50000);
  assert.equal(fromPaise(calc.grossPaise), 40000);
  assert.equal(fromPaise(calc.totalDeductionsPaise), 2000);
  assert.equal(fromPaise(calc.netPayablePaise), 38000);
});

test('canTransitionPayroll enforces separation of duties and finalized immutability', () => {
  assert.equal(
    canTransitionPayroll({ currentStatus: 'PROCESSED', nextStatus: 'APPROVED', creatorUserId: 'u-1', actorUserId: 'u-1' }).allowed,
    false
  );
  assert.equal(
    canTransitionPayroll({ currentStatus: 'PROCESSED', nextStatus: 'APPROVED', creatorUserId: 'u-1', actorUserId: 'u-2' }).allowed,
    true
  );
  assert.equal(canTransitionPayroll({ currentStatus: 'FINALIZED', nextStatus: 'APPROVED' }).allowed, false);
  assert.equal(canTransitionPayroll({ currentStatus: 'PROCESSED', nextStatus: 'FINALIZED' }).allowed, false);
});

test('maskBankAccount masks all but last 4 digits', () => {
  assert.equal(maskBankAccount('123456789012'), 'XXXXXXXX9012');
});

test('All 37 hr.* RBAC permissions are registered', () => {
  const keys = AVAILABLE_PERMISSIONS.filter((p) => String(p.key).startsWith('hr.'));
  assert.equal(keys.length, 37);
});
