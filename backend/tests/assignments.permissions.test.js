const assert = require('assert');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'assignments.view',
  'assignments.create',
  'assignments.update',
  'assignments.publish',
  'assignments.archive',
  'assignments.target.manage',
  'assignments.attachments.manage',
  'assignments.submissions.view',
  'assignments.submissions.review',
  'assignments.grades.manage',
  'assignments.feedback.release',
  'assignments.deadline.extend',
  'assignments.missed-work.view',
  'assignments.missed-work.waive',
  'assignments.reports.view',
  'assignments.export',
  'student.assignments.view',
  'student.assignments.submit',
  'student.assignments.resubmit',
  'student.assignments.feedback.view',
  'guardian.child-assignments.view',
];

for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

console.log('All Homework & Classwork RBAC permission tests passed!');
