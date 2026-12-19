const test = require('node:test');
const assert = require('node:assert/strict');

const {
  toPaise,
  fromPaise,
  calculateOrderTotalsPaise,
  checkStockAvailability,
  selectFefoBatch,
  validateAllergenConflict,
  validateWalletDebit,
  generateCanteenQRToken,
  isValidCanteenQRToken,
} = require('../src/utils/canteenEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('calculateOrderTotalsPaise computes exact integer-paise totals', () => {
  const res = calculateOrderTotalsPaise(
    [
      { unitPrice: 45.5, quantity: 2 },
      { unitPrice: 19.99, quantity: 1 },
    ],
    10
  );
  assert.equal(fromPaise(res.subtotalPaise), 110.99);
  assert.equal(fromPaise(res.discountPaise), 10);
  assert.equal(fromPaise(res.totalPaise), 100.99);
});

test('checkStockAvailability prevents negative stock and selectFefoBatch picks earliest non-expired batch', () => {
  assert.equal(checkStockAvailability({ currentStock: 5, requestedQty: 6 }).allowed, false);
  assert.equal(checkStockAvailability({ currentStock: 5, requestedQty: 5 }).allowed, true);

  const selected = selectFefoBatch(
    [
      { id: 'b-expired', current_stock: 10, expiry_date: '2026-01-01' },
      { id: 'b-later', current_stock: 10, expiry_date: '2027-05-01' },
      { id: 'b-soonest', current_stock: 10, expiry_date: '2027-01-15' },
    ],
    '2026-12-19'
  );
  assert.equal(selected?.id, 'b-soonest');
});

test('validateAllergenConflict detects conflicts and requires review on incomplete allergen data', () => {
  const conflict = validateAllergenConflict({
    studentAllergies: ['Peanuts'],
    itemAllergens: ['Peanuts', 'Milk'],
    allergenDataComplete: true,
  });
  assert.equal(conflict.status, 'CONFLICT');

  const review = validateAllergenConflict({
    studentAllergies: ['Soy'],
    itemAllergens: [],
    allergenDataComplete: false,
  });
  assert.equal(review.status, 'REVIEW_REQUIRED');

  const clear = validateAllergenConflict({
    studentAllergies: ['Soy'],
    itemAllergens: ['Milk'],
    allergenDataComplete: true,
  });
  assert.equal(clear.status, 'CLEAR');
});

test('validateWalletDebit prevents negative balances unless authorized', () => {
  assert.equal(validateWalletDebit({ balancePaise: toPaise(100), debitPaise: toPaise(150) }).allowed, false);
  const ok = validateWalletDebit({ balancePaise: toPaise(200), debitPaise: toPaise(75) });
  assert.equal(ok.allowed, true);
  assert.equal(fromPaise(ok.newBalancePaise), 125);
});

test('generateCanteenQRToken produces valid school-scoped revocable format', () => {
  const token = generateCanteenQRToken({ schoolCode: 'green-valley', memberNumber: 'CMEM-2026-000001' });
  assert.equal(isValidCanteenQRToken(token), true);
  assert.equal(isValidCanteenQRToken('INVALID-QR'), false);
});

test('All 31 canteen.* RBAC permissions are registered', () => {
  const keys = AVAILABLE_PERMISSIONS.filter((p) => String(p.key).startsWith('canteen.'));
  assert.equal(keys.length, 31);
});
