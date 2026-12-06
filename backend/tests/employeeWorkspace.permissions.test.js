const assert = require('assert');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'employee.workspace.view',
  'employee.profile.view',
  'employee.profile.update',
  'employee.documents.view',
  'employee.documents.upload',
  'employee.classes.view',
  'employee.subjects.view',
  'employee.students.view',
  'employee.timetable.view',
  'employee.tasks.view',
  'employee.tasks.update',
  'employee.tasks.assign',
  'employee.department.view',
  'employee.department.manage',
  'employee.announcements.view',
  'employee.preferences.manage',
];

for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

console.log('All Employee Workspace RBAC permission tests passed!');
