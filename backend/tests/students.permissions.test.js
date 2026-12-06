const assert = require('assert');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'students.view',
  'students.create',
  'students.update',
  'students.status.manage',
  'students.archive',
  'students.export',
  'students.import',
  'students.guardians.view',
  'students.guardians.manage',
  'students.documents.view',
  'students.documents.upload',
  'students.documents.delete',
  'students.history.view',
];

for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

console.log('All Student Directory RBAC permission tests passed!');
