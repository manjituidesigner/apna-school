const test = require('node:test');
const assert = require('node:assert/strict');

const {
  validateVehicleCapacity,
  checkVehicleCompliance,
  checkDriverEligibility,
  checkAllocationCapacity,
  validateCoordinates,
  validateBoardingTransition,
  calculateMileageKmPerUnit,
} = require('../src/utils/transportEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('validateVehicleCapacity prevents seating exceeding permitted capacity', () => {
  assert.equal(validateVehicleCapacity({ seatingCapacity: 40, permittedCapacity: 40 }).valid, true);
  assert.equal(validateVehicleCapacity({ seatingCapacity: 45, permittedCapacity: 40 }).valid, false);
  assert.equal(validateVehicleCapacity({ seatingCapacity: 0, permittedCapacity: 40 }).valid, false);
});

test('checkVehicleCompliance blocks inactive vehicles and expired mandatory documents', () => {
  assert.equal(
    checkVehicleCompliance({ vehicleStatus: 'UNDER_MAINTENANCE', documents: [] }).compliant,
    false
  );
  assert.equal(
    checkVehicleCompliance({
      vehicleStatus: 'ACTIVE',
      requireValidDocuments: true,
      asOfDate: '2026-12-19',
      documents: [{ document_type: 'INSURANCE', expiry_date: '2026-12-01' }],
    }).compliant,
    false
  );
  assert.equal(
    checkVehicleCompliance({
      vehicleStatus: 'ACTIVE',
      requireValidDocuments: true,
      asOfDate: '2026-12-19',
      documents: [{ document_type: 'INSURANCE', expiry_date: '2027-06-01' }],
    }).compliant,
    true
  );
});

test('checkDriverEligibility enforces active status, verification, and valid license expiry', () => {
  assert.equal(
    checkDriverEligibility({ staffStatus: 'ACTIVE', verificationStatus: 'VERIFIED', licenseExpiryDate: '2028-01-01', asOfDate: '2026-12-19' }).eligible,
    true
  );
  assert.equal(
    checkDriverEligibility({ staffStatus: 'ACTIVE', verificationStatus: 'PENDING', licenseExpiryDate: '2028-01-01', asOfDate: '2026-12-19' }).eligible,
    false
  );
  assert.equal(
    checkDriverEligibility({ staffStatus: 'ACTIVE', verificationStatus: 'VERIFIED', licenseExpiryDate: '2025-01-01', asOfDate: '2026-12-19' }).eligible,
    false
  );
});

test('checkAllocationCapacity and validateBoardingTransition enforce safety rules', () => {
  assert.equal(checkAllocationCapacity({ activeAllocationsCount: 39, permittedCapacity: 40 }).allowed, true);
  assert.equal(checkAllocationCapacity({ activeAllocationsCount: 40, permittedCapacity: 40 }).allowed, false);

  assert.equal(validateBoardingTransition({ currentStatus: 'SCHEDULED', nextStatus: 'DROPPED' }).allowed, false);
  assert.equal(validateBoardingTransition({ currentStatus: 'BOARDED', nextStatus: 'DROPPED' }).allowed, true);
  assert.equal(validateBoardingTransition({ currentStatus: 'SCHEDULED', nextStatus: 'DROPPED', hasCorrectionPermission: true }).allowed, true);
});

test('validateCoordinates and calculateMileageKmPerUnit reject invalid inputs', () => {
  assert.equal(validateCoordinates({ latitude: 30.901, longitude: 75.857 }).valid, true);
  assert.equal(validateCoordinates({ latitude: 95, longitude: 75.857 }).valid, false);
  assert.equal(calculateMileageKmPerUnit({ prevOdometer: 10000, currentOdometer: 10500, quantity: 50 }), 10);
  assert.equal(calculateMileageKmPerUnit({ prevOdometer: 10500, currentOdometer: 10000, quantity: 50 }), null);
});

test('All 33 transport.* RBAC permissions are registered', () => {
  const transportKeys = AVAILABLE_PERMISSIONS.filter((p) => String(p.key).startsWith('transport.'));
  assert.equal(transportKeys.length, 33);
});
