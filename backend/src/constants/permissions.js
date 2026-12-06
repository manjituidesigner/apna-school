const AVAILABLE_PERMISSIONS = [
  { key: 'roles:manage', label: 'Manage Roles & Permissions', group: 'Administration' },
  { key: 'users:read', label: 'View Staff & Parents', group: 'Administration' },
  { key: 'users:manage', label: 'Create & Manage Staff/Parents', group: 'Administration' },
  { key: 'students:read', label: 'View Students', group: 'Academics' },
  { key: 'students:manage', label: 'Manage Students', group: 'Academics' },
  { key: 'attendance:mark', label: 'Mark Attendance', group: 'Academics' },
  { key: 'homework:manage', label: 'Manage Homework & Notices', group: 'Academics' },
  { key: 'library:manage', label: 'Manage Library Books', group: 'Library' },
  { key: 'fees:read', label: 'View Fee Records', group: 'Finance' },
  { key: 'fees:manage', label: 'Collect & Manage Fees', group: 'Finance' },
  { key: 'admissions.view', label: 'View Admissions Dashboard', group: 'Admissions' },
  { key: 'admissions.create', label: 'Create Admissions', group: 'Admissions' },
  { key: 'admissions.update', label: 'Update Admissions', group: 'Admissions' },
  { key: 'admissions.delete', label: 'Delete Admissions', group: 'Admissions' },
  { key: 'admissions.campaign.manage', label: 'Manage Admission Campaigns', group: 'Admissions' },
  { key: 'admissions.application.view', label: 'View Admission Applications', group: 'Admissions' },
  { key: 'admissions.application.create', label: 'Create Admission Applications', group: 'Admissions' },
  { key: 'admissions.application.review', label: 'Review Admission Applications', group: 'Admissions' },
  { key: 'admissions.application.assign', label: 'Assign Admission Reviewers', group: 'Admissions' },
  { key: 'admissions.application.approve', label: 'Approve Admission Applications', group: 'Admissions' },
  { key: 'admissions.application.reject', label: 'Reject Admission Applications', group: 'Admissions' },
  { key: 'admissions.document.verify', label: 'Verify Admission Documents', group: 'Admissions' },
  { key: 'admissions.document.reject', label: 'Reject Admission Documents', group: 'Admissions' },
  { key: 'admissions.student.enroll', label: 'Enroll Approved Students', group: 'Admissions' },
  { key: 'admissions.capacity.manage', label: 'Manage Admission Seat Capacity', group: 'Admissions' },
  { key: 'admissions.export', label: 'Export Admission Records', group: 'Admissions' },
];

const SYSTEM_ROLE_SLUGS = {
  SUPER_ADMIN: 'super-admin',
  SCHOOL_SUPER_ADMIN: 'school-super-admin',
  PARENT: 'parent',
  STUDENT: 'student',
};

module.exports = {
  AVAILABLE_PERMISSIONS,
  SYSTEM_ROLE_SLUGS,
};
