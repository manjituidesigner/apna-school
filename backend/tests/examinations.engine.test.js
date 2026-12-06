const assert = require('assert');
const { computeGrade, assignRanks } = require('../src/utils/examinationEngine');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

// 1. Grade boundary calculations
assert.strictEqual(computeGrade(94), 'A+');
assert.strictEqual(computeGrade(82), 'A');
assert.strictEqual(computeGrade(35), 'F');

// 2. Competition vs Dense ranking tie handling
const sample = [
  { studentId: 's1', percentage: 95 },
  { studentId: 's2', percentage: 88 },
  { studentId: 's3', percentage: 88 },
  { studentId: 's4', percentage: 75 },
];
const comp = assignRanks(sample, 'COMPETITION').map((r) => r.classRank);
assert.deepStrictEqual(comp, [1, 2, 2, 4]);

const dense = assignRanks(sample, 'DENSE').map((r) => r.classRank);
assert.deepStrictEqual(dense, [1, 2, 2, 3]);

const none = assignRanks(sample, 'NONE').map((r) => r.classRank);
assert.deepStrictEqual(none, [null, null, null, null]);

// 3. Examination RBAC permissions
const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'examinations.view',
  'examinations.create',
  'examinations.schedule.manage',
  'examinations.marks.enter',
  'examinations.marks.verify',
  'examinations.marks.approve',
  'examinations.marks.lock',
  'examinations.results.calculate',
  'examinations.results.publish',
  'examinations.report-cards.generate',
  'examinations.re-evaluation.manage',
];
for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

console.log('All Examination engine & RBAC unit tests passed!');
