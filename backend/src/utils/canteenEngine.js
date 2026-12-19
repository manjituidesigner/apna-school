const crypto = require('crypto');

function toPaise(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function fromPaise(paise) {
  return Number((Math.round(paise) / 100).toFixed(2));
}

function calculateOrderTotalsPaise(items = [], discountAmount = 0) {
  let subtotalPaise = 0;
  for (const it of items) {
    const unitPaise = toPaise(it.unitPrice);
    const qty = Math.max(1, Number(it.quantity || 1));
    subtotalPaise += unitPaise * qty;
  }
  const discountPaise = Math.max(0, Math.min(subtotalPaise, toPaise(discountAmount)));
  return {
    subtotalPaise,
    discountPaise,
    totalPaise: Math.max(0, subtotalPaise - discountPaise),
  };
}

function checkStockAvailability({ currentStock, requestedQty, allowNegativeStock = false }) {
  const cur = Number(currentStock || 0);
  const req = Number(requestedQty || 0);
  if (req <= 0) return { allowed: false, reason: 'Requested quantity must be positive' };
  if (!allowNegativeStock && cur < req) {
    return { allowed: false, reason: `Insufficient stock (available: ${cur}, requested: ${req})` };
  }
  return { allowed: true };
}

function selectFefoBatch(batches = [], asOfDate = new Date().toISOString().slice(0, 10)) {
  const valid = (batches || [])
    .filter((b) => Number(b.current_stock ?? b.currentStock ?? 0) > 0)
    .filter((b) => {
      const exp = b.expiry_date || b.expiryDate;
      return !exp || String(exp).slice(0, 10) >= asOfDate;
    })
    .sort((a, b) => {
      const expA = String(a.expiry_date || a.expiryDate || '9999-12-31').slice(0, 10);
      const expB = String(b.expiry_date || b.expiryDate || '9999-12-31').slice(0, 10);
      return expA.localeCompare(expB);
    });
  return valid[0] || null;
}

function validateAllergenConflict({ studentAllergies = [], itemAllergens = [], allergenDataComplete = false }) {
  const sSet = new Set((studentAllergies || []).map((a) => String(a).trim().toLowerCase()).filter(Boolean));
  const conflicts = (itemAllergens || [])
    .map((a) => String(a).trim())
    .filter((a) => sSet.has(a.toLowerCase()));

  if (conflicts.length > 0) {
    return { status: 'CONFLICT', conflicts, message: `Allergen conflict detected: ${conflicts.join(', ')}` };
  }
  if (!allergenDataComplete && sSet.size > 0) {
    return { status: 'REVIEW_REQUIRED', conflicts: [], message: 'Allergen data incomplete; manual verification required' };
  }
  return { status: 'CLEAR', conflicts: [] };
}

function validateWalletDebit({ balancePaise, debitPaise, allowNegative = false }) {
  if (debitPaise <= 0) return { allowed: false, reason: 'Debit amount must be positive' };
  if (!allowNegative && balancePaise < debitPaise) {
    return { allowed: false, reason: 'Insufficient meal wallet balance' };
  }
  return { allowed: true, newBalancePaise: balancePaise - debitPaise };
}

function generateCanteenQRToken({ schoolCode, memberNumber }) {
  const cleanSchool = String(schoolCode || 'SCH').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 10);
  const rand = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `APNAMEAL:${cleanSchool}:${memberNumber}:${rand}`;
}

function isValidCanteenQRToken(token) {
  return /^APNAMEAL:[A-Z0-9_-]+:[A-Z0-9-]+:[A-F0-9]{12}$/.test(String(token || '').trim());
}

async function generateCanteenNumber(client, schoolId, seqType, prefix) {
  const year = new Date().getFullYear();
  const res = await client.query(
    `INSERT INTO canteen_sequences (school_id, seq_type, year_num, last_seq)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (school_id, seq_type, year_num)
     DO UPDATE SET last_seq = canteen_sequences.last_seq + 1
     RETURNING last_seq`,
    [schoolId, seqType, year]
  );
  const seq = String(res.rows[0].last_seq).padStart(6, '0');
  return `${prefix}-${year}-${seq}`;
}

module.exports = {
  toPaise,
  fromPaise,
  calculateOrderTotalsPaise,
  checkStockAvailability,
  selectFefoBatch,
  validateAllergenConflict,
  validateWalletDebit,
  generateCanteenQRToken,
  isValidCanteenQRToken,
  generateCanteenNumber,
};
