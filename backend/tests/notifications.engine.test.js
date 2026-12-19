const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  renderTemplate,
  resolveMultilingualTemplate,
  deduplicateRecipients,
  isWithinQuietHours,
  computeNextRetryDelayMs,
  verifyProviderWebhookSignature,
  redactSensitivePreview,
  dispatchChannelNotification,
} = require('../src/utils/notificationsEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

test('renderTemplate sanitizes HTML variables and prevents injection', () => {
  const out = renderTemplate('Hello {{name}}, fee due {{amount}}', {
    name: '<script>alert(1)</script>',
    amount: '2500',
  });
  assert.equal(out.includes('<script>'), false);
  assert.equal(out.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
});

test('resolveMultilingualTemplate falls back preferred -> schoolDefault -> en', () => {
  const tpls = [
    { language: 'en', body: 'English' },
    { language: 'hi', body: 'Hindi' },
  ];
  assert.equal(resolveMultilingualTemplate(tpls, { preferredLang: 'pa', schoolDefaultLang: 'hi' }).body, 'Hindi');
  assert.equal(resolveMultilingualTemplate(tpls, { preferredLang: 'pa', schoolDefaultLang: 'fr' }).body, 'English');
});

test('deduplicateRecipients prevents duplicate sends across groups', () => {
  const unique = deduplicateRecipients([
    [{ id: 'u-1' }, { id: 'u-2' }],
    [{ id: 'u-2' }, { id: 'u-3' }],
  ]);
  assert.deepEqual(
    unique.map((u) => u.id),
    ['u-1', 'u-2', 'u-3']
  );
});

test('isWithinQuietHours enforces overnight windows and allows critical bypass', () => {
  assert.equal(isWithinQuietHours({ currentTimeHHMM: '23:30', quietStart: '22:00', quietEnd: '07:00', isCritical: false }), true);
  assert.equal(isWithinQuietHours({ currentTimeHHMM: '10:00', quietStart: '22:00', quietEnd: '07:00', isCritical: false }), false);
  assert.equal(isWithinQuietHours({ currentTimeHHMM: '23:30', quietStart: '22:00', quietEnd: '07:00', isCritical: true }), false);
});

test('computeNextRetryDelayMs, verifyProviderWebhookSignature, redactSensitivePreview & dispatchChannelNotification work safely', () => {
  assert.equal(computeNextRetryDelayMs(0, 1000, 10000), 1000);
  assert.equal(computeNextRetryDelayMs(2, 1000, 10000), 4000);
  assert.equal(computeNextRetryDelayMs(10, 1000, 10000), 10000);

  const secret = 'webhook-secret';
  const payload = '{"event":"delivered"}';
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(verifyProviderWebhookSignature(payload, sig, secret), true);
  assert.equal(verifyProviderWebhookSignature(payload, 'bad', secret), false);

  const redacted = redactSensitivePreview({ isSensitive: true, title: 'Confidential Abuse Report', body: 'Student X...' });
  assert.equal(redacted.title, 'New School Notification');
  assert.equal(redacted.body.includes('Student X'), false);

  assert.equal(dispatchChannelNotification({ channel: 'IN_APP' }).status, 'DELIVERED');
  assert.equal(dispatchChannelNotification({ channel: 'SMS', providerConfigured: false }).status, 'FAILED');
});

test('All 23 notifications.* and announcements.* RBAC permissions are registered', () => {
  const keys = AVAILABLE_PERMISSIONS.filter(
    (p) => String(p.key).startsWith('notifications.') || String(p.key).startsWith('announcements.')
  );
  assert.equal(keys.length, 23);
});
