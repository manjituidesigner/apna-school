const crypto = require('crypto');

function toPaise(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function fromPaise(paise) {
  return Number((Math.round(paise) / 100).toFixed(2));
}

function calculateDiscountPaise(grossPaise, discountType, discountValue, maxLimit = null) {
  let disc = 0;
  if (discountType === 'FIXED') {
    disc = toPaise(discountValue);
  } else {
    disc = Math.round((grossPaise * Number(discountValue || 0)) / 100);
  }
  if (maxLimit != null) {
    const cap = toPaise(maxLimit);
    if (disc > cap) disc = cap;
  }
  return Math.max(0, Math.min(grossPaise, disc));
}

function calculateLateFeePaise({
  dueDate,
  asOfDate = new Date().toISOString().slice(0, 10),
  calcType = 'FIXED',
  amountOrRate = 0,
  graceDays = 5,
  maxLateFee = 1000,
  basePaise = 0,
}) {
  const dueMs = new Date(`${String(dueDate).slice(0, 10)}T00:00:00Z`).getTime();
  const asOfMs = new Date(`${String(asOfDate).slice(0, 10)}T00:00:00Z`).getTime();
  const overdueDays = Math.floor((asOfMs - dueMs) / 86400000) - Number(graceDays || 0);
  if (overdueDays <= 0) return 0;

  let fee = 0;
  if (calcType === 'FIXED') fee = toPaise(amountOrRate);
  else if (calcType === 'PER_DAY') fee = toPaise(amountOrRate) * overdueDays;
  else if (calcType === 'PER_WEEK') fee = toPaise(amountOrRate) * Math.ceil(overdueDays / 7);
  else if (calcType === 'PERCENTAGE') fee = Math.round((basePaise * Number(amountOrRate || 0)) / 100);

  if (maxLateFee != null) {
    const cap = toPaise(maxLateFee);
    if (fee > cap) fee = cap;
  }
  return Math.max(0, fee);
}

function allocatePaymentToInvoices(paymentPaise, invoices) {
  let remaining = Math.max(0, Math.round(paymentPaise));
  const allocations = [];

  for (const inv of invoices) {
    if (remaining <= 0) break;
    const balance = toPaise(inv.balance_amount);
    if (balance <= 0) continue;

    const alloc = Math.min(remaining, balance);
    const prevPaid = toPaise(inv.paid_amount);
    const newPaid = prevPaid + alloc;
    const newBalance = balance - alloc;
    const newStatus = newBalance === 0 ? 'PAID' : 'PARTIALLY_PAID';

    allocations.push({
      invoiceId: inv.id,
      allocatedPaise: alloc,
      newPaidPaise: newPaid,
      newBalancePaise: newBalance,
      newStatus,
    });
    remaining -= alloc;
  }

  return {
    allocations,
    unallocatedCreditPaise: remaining,
  };
}

async function generateFeeNumber(client, schoolId, seqType, prefix) {
  const year = new Date().getFullYear();
  const res = await client.query(
    `INSERT INTO fee_sequences (school_id, seq_type, year_num, last_seq)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (school_id, seq_type, year_num)
     DO UPDATE SET last_seq = fee_sequences.last_seq + 1
     RETURNING last_seq`,
    [schoolId, seqType, year]
  );
  const seq = String(res.rows[0].last_seq).padStart(6, '0');
  return `${prefix}-${year}-${seq}`;
}

function verifyGatewaySignature(payload, signature, secret) {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(String(payload)).digest('hex');
  const expectedBuf = Buffer.from(expected);
  const sigBuf = Buffer.from(String(signature));
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}

module.exports = {
  toPaise,
  fromPaise,
  calculateDiscountPaise,
  calculateLateFeePaise,
  allocatePaymentToInvoices,
  generateFeeNumber,
  verifyGatewaySignature,
};
