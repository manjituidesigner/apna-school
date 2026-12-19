const crypto = require('crypto');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTemplate(templateBody, variables = {}, { sanitizeHtml = true } = {}) {
  return String(templateBody || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const val = Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : '';
    return sanitizeHtml ? escapeHtml(val) : String(val ?? '');
  });
}

function resolveMultilingualTemplate(templates = [], { preferredLang = 'en', schoolDefaultLang = 'en' } = {}) {
  const byLang = new Map((templates || []).map((t) => [String(t.language || 'en').toLowerCase(), t]));
  return (
    byLang.get(String(preferredLang || '').toLowerCase()) ||
    byLang.get(String(schoolDefaultLang || '').toLowerCase()) ||
    byLang.get('en') ||
    templates[0] ||
    null
  );
}

function deduplicateRecipients(recipientLists = []) {
  const seen = new Set();
  const unique = [];
  for (const list of recipientLists) {
    for (const r of list || []) {
      const id = String(r.id || r.user_id || r);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      unique.push(r);
    }
  }
  return unique;
}

function isWithinQuietHours({ currentTimeHHMM, quietStart, quietEnd, isCritical = false }) {
  if (isCritical || !quietStart || !quietEnd || !currentTimeHHMM) return false;
  if (quietStart <= quietEnd) {
    return currentTimeHHMM >= quietStart && currentTimeHHMM <= quietEnd;
  }
  // Overnight quiet window e.g. 22:00 to 07:00
  return currentTimeHHMM >= quietStart || currentTimeHHMM <= quietEnd;
}

function computeNextRetryDelayMs(retryCount = 0, baseMs = 30000, maxMs = 3600000) {
  const delay = baseMs * Math.pow(2, Math.max(0, Number(retryCount || 0)));
  return Math.min(maxMs, delay);
}

function verifyProviderWebhookSignature(payload, signature, secret) {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(String(payload)).digest('hex');
  const expectedBuf = Buffer.from(expected);
  const sigBuf = Buffer.from(String(signature));
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}

function redactSensitivePreview({ isSensitive = false, title, body }) {
  if (!isSensitive) return { title, body };
  return {
    title: 'New School Notification',
    body: 'You have a private update. Open Apna-School to view details securely.',
  };
}

function dispatchChannelNotification({ channel, providerConfigured = false }) {
  if (channel === 'IN_APP') {
    return { status: 'DELIVERED', providerRef: `INAPP-${Date.now()}` };
  }
  if (!providerConfigured) {
    return {
      status: 'FAILED',
      providerRef: null,
      error: `${channel} provider is not configured for this school`,
    };
  }
  return { status: 'SENT', providerRef: `${channel}-${Date.now()}` };
}

module.exports = {
  escapeHtml,
  renderTemplate,
  resolveMultilingualTemplate,
  deduplicateRecipients,
  isWithinQuietHours,
  computeNextRetryDelayMs,
  verifyProviderWebhookSignature,
  redactSensitivePreview,
  dispatchChannelNotification,
};
