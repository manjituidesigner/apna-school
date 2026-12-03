export const SYSTEM_ROLE_SLUGS = {
  SUPER_ADMIN: 'super-admin',
  SCHOOL_SUPER_ADMIN: 'school-super-admin',
  PARENT: 'parent',
  STUDENT: 'student',
} as const;

export const AVAILABLE_PERMISSIONS = [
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
] as const;

export const API_VERSION_PREFIX = '/api/v1';
