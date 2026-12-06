const assert = require('assert');
const {
  calculateLateMinutes,
  calculateAttendancePercentage,
} = require('../src/utils/attendanceHelpers');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

// 1. Late grace-period calculation
assert.strictEqual(calculateLateMinutes('08:10', '08:00', 15), 0);
assert.strictEqual(calculateLateMinutes('08:25', '08:00', 15), 25);

// 2. Attendance percentage calculation
assert.strictEqual(
  calculateAttendancePercentage({ present: 8, late: 1, halfDay: 1, absent: 0, onLeave: 0 }),
  95
);
assert.strictEqual(
  calculateAttendancePercentage({ present: 0, late: 0, halfDay: 0, absent: 0, onLeave: 0 }),
  0
);

// 3. Attendance RBAC permissions
const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
const expected = [
  'attendance.view',
  'attendance.dashboard.view',
  'attendance.configuration.manage',
  'attendance.daily.view',
  'attendance.daily.mark',
  'attendance.daily.update',
  'attendance.period.view',
  'attendance.period.mark',
  'attendance.register.view',
  'attendance.reports.view',
  'attendance.export',
  'attendance.late-arrivals.manage',
  'attendance.leave.view',
  'attendance.leave.approve',
  'attendance.leave.reject',
  'attendance.correction.request',
  'attendance.correction.approve',
  'attendance.correction.reject',
  'attendance.lock',
  'attendance.unlock',
  'attendance.alerts.manage',
];

for (const k of expected) {
  assert.ok(keys.has(k), `Missing permission: ${k}`);
}

console.log('All Attendance helpers & RBAC unit tests passed!');
