function toPaise(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function fromPaise(paise) {
  return Number((Math.round(paise) / 100).toFixed(2));
}

function validateVehicleCapacity({ seatingCapacity, permittedCapacity }) {
  const seat = Number(seatingCapacity || 0);
  const perm = Number(permittedCapacity || 0);
  if (seat <= 0 || perm <= 0) {
    return { valid: false, reason: 'Vehicle seating and permitted capacity must be positive' };
  }
  if (seat > perm) {
    return { valid: false, reason: 'Seating capacity cannot exceed permitted passenger capacity' };
  }
  return { valid: true };
}

function checkVehicleCompliance({ vehicleStatus, documents = [], requireValidDocuments = true, asOfDate = new Date().toISOString().slice(0, 10) }) {
  if (String(vehicleStatus || '').toUpperCase() !== 'ACTIVE') {
    return { compliant: false, reason: `Vehicle is currently ${vehicleStatus}` };
  }
  if (!requireValidDocuments) return { compliant: true };

  const mandatoryTypes = ['RC', 'INSURANCE', 'FITNESS', 'PUC'];
  const expired = documents.filter(
    (d) => mandatoryTypes.includes(String(d.document_type || d.documentType || '').toUpperCase()) &&
           String(d.expiry_date || d.expiryDate || '').slice(0, 10) < asOfDate
  );
  if (expired.length > 0) {
    return {
      compliant: false,
      reason: `Expired mandatory vehicle document(s): ${expired.map((d) => d.document_type || d.documentType).join(', ')}`,
    };
  }
  return { compliant: true };
}

function checkDriverEligibility({ staffStatus, verificationStatus, licenseExpiryDate, asOfDate = new Date().toISOString().slice(0, 10) }) {
  if (String(staffStatus || '').toUpperCase() !== 'ACTIVE') {
    return { eligible: false, reason: 'Driver employment status is not ACTIVE' };
  }
  if (String(verificationStatus || '').toUpperCase() !== 'VERIFIED') {
    return { eligible: false, reason: 'Driver license/profile is not verified' };
  }
  if (!licenseExpiryDate || String(licenseExpiryDate).slice(0, 10) < asOfDate) {
    return { eligible: false, reason: 'Driver license is missing or expired' };
  }
  return { eligible: true };
}

function checkAllocationCapacity({ activeAllocationsCount, permittedCapacity, allowOverCapacity = false }) {
  if (allowOverCapacity) return { allowed: true };
  if (Number(activeAllocationsCount || 0) >= Number(permittedCapacity || 0)) {
    return { allowed: false, reason: `Vehicle permitted capacity (${permittedCapacity}) reached` };
  }
  return { allowed: true };
}

function validateCoordinates({ latitude, longitude }) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { valid: false, reason: 'Invalid GPS coordinates' };
  }
  return { valid: true, latitude: lat, longitude: lng };
}

function validateBoardingTransition({ currentStatus, nextStatus, hasCorrectionPermission = false }) {
  const cur = String(currentStatus || 'SCHEDULED').toUpperCase();
  const next = String(nextStatus || '').toUpperCase();
  if (next === 'DROPPED' && cur !== 'BOARDED' && !hasCorrectionPermission) {
    return { allowed: false, reason: 'Student cannot be marked DROPPED before being BOARDED' };
  }
  return { allowed: true };
}

function calculateMileageKmPerUnit({ prevOdometer, currentOdometer, quantity }) {
  const prev = Number(prevOdometer);
  const cur = Number(currentOdometer);
  const qty = Number(quantity);
  if (!Number.isFinite(prev) || !Number.isFinite(cur) || !Number.isFinite(qty) || qty <= 0 || cur <= prev) {
    return null;
  }
  return Number(((cur - prev) / qty).toFixed(2));
}

async function generateTransportNumber(client, schoolId, seqType, prefix) {
  const year = new Date().getFullYear();
  const res = await client.query(
    `INSERT INTO transport_sequences (school_id, seq_type, year_num, last_seq)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (school_id, seq_type, year_num)
     DO UPDATE SET last_seq = transport_sequences.last_seq + 1
     RETURNING last_seq`,
    [schoolId, seqType, year]
  );
  const seq = String(res.rows[0].last_seq).padStart(6, '0');
  return `${prefix}-${year}-${seq}`;
}

module.exports = {
  toPaise,
  fromPaise,
  validateVehicleCapacity,
  checkVehicleCompliance,
  checkDriverEligibility,
  checkAllocationCapacity,
  validateCoordinates,
  validateBoardingTransition,
  calculateMileageKmPerUnit,
  generateTransportNumber,
};
