function toPaise(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function fromPaise(paise) {
  return Number((Math.round(paise) / 100).toFixed(2));
}

function calculateLeaveDays({ startDate, endDate, isHalfDay = false, holidayDates = [] }) {
  const start = new Date(`${String(startDate).slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${String(endDate).slice(0, 10)}T00:00:00Z`);
  if (end < start) return 0;
  if (isHalfDay && start.getTime() === end.getTime()) return 0.5;

  const holidaySet = new Set((holidayDates || []).map((d) => String(d).slice(0, 10)));
  let days = 0;
  const cur = new Date(start.getTime());
  let safety = 0;
  while (cur <= end && safety < 366) {
    const iso = cur.toISOString().slice(0, 10);
    if (cur.getUTCDay() !== 0 && !holidaySet.has(iso)) {
      days += 1;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    safety += 1;
  }
  return days;
}

function hasOverlappingLeave(existingLeaves = [], startDate, endDate) {
  const s = String(startDate).slice(0, 10);
  const e = String(endDate).slice(0, 10);
  return (existingLeaves || []).some((lv) => {
    if (!['PENDING', 'APPROVED'].includes(String(lv.status || '').toUpperCase())) return false;
    const ls = String(lv.start_date || lv.startDate).slice(0, 10);
    const le = String(lv.end_date || lv.endDate).slice(0, 10);
    return s <= le && e >= ls;
  });
}

function canApproveLeave({ applicantUserId, approverUserId, allowSelfApproval = false }) {
  if (!allowSelfApproval && applicantUserId && approverUserId && String(applicantUserId) === String(approverUserId)) {
    return { allowed: false, reason: 'Self-approval of leave is not permitted by policy' };
  }
  return { allowed: true };
}

function calculateMonthlyPayrollPaise({
  basicPaise = 0,
  hraPaise = 0,
  daPaise = 0,
  allowancesPaise = 0,
  pfPaise = 0,
  esiPaise = 0,
  ptPaise = 0,
  tdsPaise = 0,
  loanDeductionPaise = 0,
  workingDays = 26,
  unpaidLeaveDays = 0,
}) {
  const wDays = Math.max(1, Number(workingDays || 26));
  const unpaid = Math.max(0, Math.min(wDays, Number(unpaidLeaveDays || 0)));
  const paidDays = Number((wDays - unpaid).toFixed(2));

  const fullGrossPaise = basicPaise + hraPaise + daPaise + allowancesPaise;
  const grossPaise = unpaid === 0 ? fullGrossPaise : Math.round((fullGrossPaise * paidDays) / wDays);
  const unpaidDeductionPaise = Math.max(0, fullGrossPaise - grossPaise);

  const totalDeductionsPaise = pfPaise + esiPaise + ptPaise + tdsPaise + loanDeductionPaise;
  const netPayablePaise = Math.max(0, grossPaise - totalDeductionsPaise);

  return {
    workingDays: wDays,
    paidDays,
    unpaidLeaveDays: unpaid,
    fullGrossPaise,
    grossPaise,
    unpaidDeductionPaise,
    totalDeductionsPaise,
    netPayablePaise,
  };
}

function canTransitionPayroll({ currentStatus, nextStatus, creatorUserId, actorUserId, allowSelfApproval = false }) {
  const cur = String(currentStatus || '').toUpperCase();
  const next = String(nextStatus || '').toUpperCase();

  if (cur === 'FINALIZED') {
    return { allowed: false, reason: 'Finalized payroll is immutable and cannot be modified' };
  }
  if (next === 'APPROVED' && !allowSelfApproval && creatorUserId && actorUserId && String(creatorUserId) === String(actorUserId)) {
    return { allowed: false, reason: 'Separation of duties: payroll creator cannot approve their own payroll run' };
  }
  if (next === 'FINALIZED' && cur !== 'APPROVED') {
    return { allowed: false, reason: 'Payroll run must be APPROVED before finalization' };
  }
  return { allowed: true };
}

function maskBankAccount(accountNumber) {
  const clean = String(accountNumber || '').replace(/\s+/g, '');
  if (clean.length <= 4) return clean ? 'XXXX' : '';
  return `${'X'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

module.exports = {
  toPaise,
  fromPaise,
  calculateLeaveDays,
  hasOverlappingLeave,
  canApproveLeave,
  calculateMonthlyPayrollPaise,
  canTransitionPayroll,
  maskBankAccount,
};
