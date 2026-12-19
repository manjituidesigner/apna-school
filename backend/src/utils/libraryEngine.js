function toPaise(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function fromPaise(paise) {
  return Number((Math.round(paise) / 100).toFixed(2));
}

function calculateDueDate({ issueDate, issueDays = 14, holidayDates = [] }) {
  const base = new Date(`${String(issueDate).slice(0, 10)}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + Math.max(1, Number(issueDays || 14)));
  const holidaySet = new Set((holidayDates || []).map((d) => String(d).slice(0, 10)));
  let safety = 0;
  while (holidaySet.has(base.toISOString().slice(0, 10)) && safety < 30) {
    base.setUTCDate(base.getUTCDate() + 1);
    safety += 1;
  }
  return base.toISOString().slice(0, 10);
}

function calculateOverdueDays({ dueDate, returnDate = new Date().toISOString().slice(0, 10), graceDays = 0 }) {
  const dueMs = new Date(`${String(dueDate).slice(0, 10)}T00:00:00Z`).getTime();
  const retMs = new Date(`${String(returnDate).slice(0, 10)}T00:00:00Z`).getTime();
  const rawDays = Math.floor((retMs - dueMs) / 86400000);
  return Math.max(0, rawDays - Math.max(0, Number(graceDays || 0)));
}

function calculateLibraryFinePaise({
  dueDate,
  returnDate = new Date().toISOString().slice(0, 10),
  graceDays = 0,
  finePerDay = 5,
  maxFineCap = 200,
}) {
  const overdueDays = calculateOverdueDays({ dueDate, returnDate, graceDays });
  if (overdueDays <= 0) return { overdueDays: 0, finePaise: 0 };
  let finePaise = toPaise(finePerDay) * overdueDays;
  if (maxFineCap != null) {
    const capPaise = toPaise(maxFineCap);
    if (finePaise > capPaise) finePaise = capPaise;
  }
  return { overdueDays, finePaise: Math.max(0, finePaise) };
}

function canMemberBorrow({ activeLoansCount, maxBooks, membershipStatus, outstandingFinePaise = 0, maxAllowedFinePaise = 0 }) {
  if (String(membershipStatus || '').toUpperCase() !== 'ACTIVE') {
    return { allowed: false, reason: 'Library membership is not active' };
  }
  if (Number(activeLoansCount || 0) >= Number(maxBooks || 0)) {
    return { allowed: false, reason: `Borrowing limit of ${maxBooks} book(s) reached` };
  }
  if (maxAllowedFinePaise > 0 && Number(outstandingFinePaise || 0) > maxAllowedFinePaise) {
    return { allowed: false, reason: 'Outstanding library fines exceed allowed threshold' };
  }
  return { allowed: true };
}

function canRenewLoan({ renewalCount, maxRenewals, hasBlockingReservation = false, isOverdue = false, allowOverdueRenewal = false }) {
  if (Number(renewalCount || 0) >= Number(maxRenewals || 0)) {
    return { allowed: false, reason: `Maximum renewal limit (${maxRenewals}) reached` };
  }
  if (hasBlockingReservation) {
    return { allowed: false, reason: 'Book is reserved by another member in queue' };
  }
  if (isOverdue && !allowOverdueRenewal) {
    return { allowed: false, reason: 'Overdue loans cannot be renewed under current policy' };
  }
  return { allowed: true };
}

function generateLibraryBarcodePayload({ schoolCode, accessionNumber }) {
  const cleanSchool = String(schoolCode || 'SCH').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 12);
  const cleanAcc = String(accessionNumber || '').trim();
  return `APNALIB:${cleanSchool}:${cleanAcc}`;
}

async function generateLibraryNumber(client, schoolId, seqType, prefix) {
  const year = new Date().getFullYear();
  const res = await client.query(
    `INSERT INTO library_sequences (school_id, seq_type, year_num, last_seq)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (school_id, seq_type, year_num)
     DO UPDATE SET last_seq = library_sequences.last_seq + 1
     RETURNING last_seq`,
    [schoolId, seqType, year]
  );
  const seq = String(res.rows[0].last_seq).padStart(6, '0');
  return `${prefix}-${year}-${seq}`;
}

module.exports = {
  toPaise,
  fromPaise,
  calculateDueDate,
  calculateOverdueDays,
  calculateLibraryFinePaise,
  canMemberBorrow,
  canRenewLoan,
  generateLibraryBarcodePayload,
  generateLibraryNumber,
};
