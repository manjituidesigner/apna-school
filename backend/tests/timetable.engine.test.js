const assert = require('assert');
const { periodsOverlap } = require('../src/utils/timetableEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

// 1. Period overlap checks
assert.strictEqual(periodsOverlap('08:30', '09:10', '09:00', '09:40'), true);
assert.strictEqual(periodsOverlap('08:30', '09:10', '09:10', '09:50'), false);
assert.strictEqual(periodsOverlap('10:00', '10:40', '08:30', '09:10'), false);

// 2. Timetable RBAC permissions
const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'timetable.view',
  'timetable.create',
  'timetable.update',
  'timetable.delete',
  'timetable.configuration.manage',
  'timetable.periods.manage',
  'timetable.templates.manage',
  'timetable.subject-requirements.manage',
  'timetable.teacher-availability.manage',
  'timetable.rooms.view',
  'timetable.rooms.manage',
  'timetable.entries.manage',
  'timetable.generate',
  'timetable.validate',
  'timetable.conflicts.resolve',
  'timetable.submit-review',
  'timetable.approve',
  'timetable.publish',
  'timetable.versions.view',
  'timetable.export',
];

for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

console.log('All Timetable engine & RBAC unit tests passed!');
