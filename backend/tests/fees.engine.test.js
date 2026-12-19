const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  toPaise,
  fromPaise,
  calculateDiscountPaise,
  calculateLateFeePaise,
  allocatePaymentToInvoices,
  verifyGatewaySignature,
} = require('../src/utils/feesEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('Integer-paise money conversions avoid floating-point drift', () => {
  assert.equal(toPaise(19.99), 1999);
  assert.equal(toPaise(0.1 + 0.2), 30);
  assert.equal(fromPaise(1999), 19.99);
  assert.equal(fromPaise(30), 0.3);
  assert.equal(toPaise('invalid'), 0);
});

test('calculateDiscountPaise handles fixed, percentage, maxLimit, and clamping', () => {
  const gross = toPaise(5000);
  assert.equal(calculateDiscountPaise(gross, 'FIXED', 500), toPaise(500));
  assert.equal(calculateDiscountPaise(gross, 'PERCENTAGE', 10), toPaise(500));
  assert.equal(calculateDiscountPaise(gross, 'PERCENTAGE', 50, 1000), toPaise(1000));
  assert.equal(calculateDiscountPaise(gross, 'FIXED', 9000), gross);
});

test('calculateLateFeePaise respects graceDays, per-day calculation, and maxLateFee cap', () => {
  assert.equal(
    calculateLateFeePaise({
      dueDate: '2026-05-01',
      asOfDate: '2026-05-05',
      calcType: 'PER_DAY',
      amountOrRate: 50,
      graceDays: 5,
      maxLateFee: 500,
    }),
    0
  );

  assert.equal(
    calculateLateFeePaise({
      dueDate: '2026-05-01',
      asOfDate: '2026-05-10',
      calcType: 'PER_DAY',
      amountOrRate: 50,
      graceDays: 5,
      maxLateFee: 500,
    }),
    toPaise(200)
  );

  assert.equal(
    calculateLateFeePaise({
      dueDate: '2026-05-01',
      asOfDate: '2026-06-01',
      calcType: 'PER_DAY',
      amountOrRate: 50,
      graceDays: 5,
      maxLateFee: 500,
    }),
    toPaise(500)
  );
});

test('allocatePaymentToInvoices allocates partial, multi-invoice FIFO, and unallocated credit', () => {
  const invoices = [
    { id: 'inv-1', balance_amount: 1000, paid_amount: 0 },
    { id: 'inv-2', balance_amount: 1500, paid_amount: 500 },
  ];

  const partial = allocatePaymentToInvoices(toPaise(600), invoices);
  assert.equal(partial.allocations.length, 1);
  assert.equal(partial.allocations[0].newBalancePaise, toPaise(400));
  assert.equal(partial.allocations[0].newStatus, 'PARTIALLY_PAID');
  assert.equal(partial.unallocatedCreditPaise, 0);

  const overpay = allocatePaymentToInvoices(toPaise(3000), invoices);
  assert.equal(overpay.allocations.length, 2);
  assert.equal(overpay.allocations[0].newStatus, 'PAID');
  assert.equal(overpay.allocations[1].newStatus, 'PAID');
  assert.equal(overpay.unallocatedCreditPaise, toPaise(500));
});

test('verifyGatewaySignature validates HMAC-SHA256 digests safely', () => {
  const secret = 'test-webhook-secret';
  const payload = JSON.stringify({ event: 'payment.captured', amount: 250000 });
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifyGatewaySignature(payload, sig, secret), true);
  assert.equal(verifyGatewaySignature(payload, 'bad-signature', secret), false);
  assert.equal(verifyGatewaySignature(payload, '', secret), false);
});

test('All 28 fees.* RBAC permissions are registered', () => {
  const feeKeys = AVAILABLE_PERMISSIONS.filter((p) => String(p.key).startsWith('fees.'));
  assert.equal(feeKeys.length, 28);
});
