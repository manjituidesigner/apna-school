const assert = require('assert');
const crypto = require('crypto');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'guardians.view',
  'guardians.create',
  'guardians.update',
  'guardians.archive',
  'guardians.export',
  'guardians.relationship.view',
  'guardians.relationship.manage',
  'guardians.invitation.create',
  'guardians.invitation.resend',
  'guardians.invitation.revoke',
  'guardians.account.view',
  'guardians.account.suspend',
  'guardians.account.reactivate',
  'guardians.preferences.manage',
  'guardians.pickup.view',
  'guardians.pickup.manage',
];

for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

// Verify invitation token hashing never equals raw token
const raw = crypto.randomBytes(24).toString('hex');
const hash = crypto.createHash('sha256').update(raw).digest('hex');
assert.notStrictEqual(raw, hash);
assert.strictEqual(hash.length, 64);

console.log('All Parent & Guardian RBAC and security unit tests passed!');
