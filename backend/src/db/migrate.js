const { pool } = require('../config/db');

const SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  code VARCHAR(40) NOT NULL UNIQUE,
  email VARCHAR(150),
  phone VARCHAR(30),
  address TEXT,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE schools ADD COLUMN IF NOT EXISTS theme_config JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS official_name VARCHAR(180);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS short_name VARCHAR(60);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS slug VARCHAR(80) UNIQUE;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS registration_no VARCHAR(80);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS affiliation_board VARCHAR(80);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS affiliation_no VARCHAR(80);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS category VARCHAR(60);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS school_type VARCHAR(60);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS established_year VARCHAR(10);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS website VARCHAR(200);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS favicon_url TEXT;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS login_illustration_url TEXT;

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_system_slug
  ON roles (slug)
  WHERE school_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_school_slug
  ON roles (school_id, slug)
  WHERE school_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  user_type VARCHAR(30) NOT NULL CHECK (user_type IN ('SUPER_ADMIN', 'SCHOOL_SUPER_ADMIN', 'PARENT', 'STAFF', 'STUDENT')),
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) UNIQUE,
  phone VARCHAR(30) UNIQUE,
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_user_type_check;
ALTER TABLE users ADD CONSTRAINT users_user_type_check CHECK (user_type IN ('SUPER_ADMIN', 'SCHOOL_SUPER_ADMIN', 'PARENT', 'STAFF', 'STUDENT'));

CREATE INDEX IF NOT EXISTS idx_users_school_id ON users(school_id);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_type ON users(user_type);

CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
  admission_no VARCHAR(60) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  class_name VARCHAR(40),
  section VARCHAR(20),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, admission_no)
);

CREATE INDEX IF NOT EXISTS idx_students_school_id ON students(school_id);
CREATE INDEX IF NOT EXISTS idx_students_parent_id ON students(parent_id);

CREATE TABLE IF NOT EXISTS otp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(30) NOT NULL,
  country_code VARCHAR(10) NOT NULL DEFAULT '+91',
  otp_code VARCHAR(10) NOT NULL DEFAULT '',
  otp_hash TEXT,
  user_type VARCHAR(30) NOT NULL DEFAULT 'PARENT',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  resend_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS country_code VARCHAR(10) NOT NULL DEFAULT '+91';
ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS otp_hash TEXT;
ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS user_type VARCHAR(30) NOT NULL DEFAULT 'PARENT';
ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS attempts INT NOT NULL DEFAULT 0;
ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS max_attempts INT NOT NULL DEFAULT 5;
ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS resend_after TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_verifications(phone);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS academic_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  code VARCHAR(40),
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED')),
  start_date DATE,
  end_date DATE,
  admission_start_date DATE,
  admission_end_date DATE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

ALTER TABLE academic_sessions ADD COLUMN IF NOT EXISTS code VARCHAR(40);
ALTER TABLE academic_sessions ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'DRAFT';
ALTER TABLE academic_sessions ADD COLUMN IF NOT EXISTS admission_start_date DATE;
ALTER TABLE academic_sessions ADD COLUMN IF NOT EXISTS admission_end_date DATE;
ALTER TABLE academic_sessions ADD COLUMN IF NOT EXISTS description TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_sessions_school_code
  ON academic_sessions (school_id, code)
  WHERE code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_sessions_one_active
  ON academic_sessions (school_id)
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  code VARCHAR(40),
  display_order INT NOT NULL DEFAULT 1,
  educational_level VARCHAR(30) NOT NULL DEFAULT 'PRIMARY',
  description TEXT,
  default_capacity INT NOT NULL DEFAULT 40,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  section VARCHAR(20) NOT NULL DEFAULT 'A',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name, section)
);

ALTER TABLE classes ADD COLUMN IF NOT EXISTS code VARCHAR(40);
ALTER TABLE classes ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 1;
ALTER TABLE classes ADD COLUMN IF NOT EXISTS educational_level VARCHAR(30) NOT NULL DEFAULT 'PRIMARY';
ALTER TABLE classes ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE classes ADD COLUMN IF NOT EXISTS default_capacity INT NOT NULL DEFAULT 40;
ALTER TABLE classes ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

CREATE TABLE IF NOT EXISTS class_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  name VARCHAR(40) NOT NULL,
  code VARCHAR(40),
  capacity INT NOT NULL DEFAULT 40,
  room_number VARCHAR(40),
  floor VARCHAR(40),
  description TEXT,
  class_teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_class_sections_unique
  ON class_sections (class_id, COALESCE(academic_session_id, '00000000-0000-0000-0000-000000000000'::uuid), LOWER(name));

CREATE INDEX IF NOT EXISTS idx_class_sections_school ON class_sections(school_id, status);

CREATE TABLE IF NOT EXISTS class_teacher_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  section_id UUID NOT NULL REFERENCES class_sections(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unassigned_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_teacher_assign_section ON class_teacher_assignments(section_id, is_current);

CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(40),
  description TEXT,
  category VARCHAR(40) NOT NULL DEFAULT 'GENERAL',
  type VARCHAR(30) NOT NULL DEFAULT 'COMPULSORY',
  icon VARCHAR(40) DEFAULT 'BookOpen',
  colour VARCHAR(20) DEFAULT '#2563EB',
  default_max_marks INT DEFAULT 100,
  default_passing_marks INT DEFAULT 33,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subjects_school_code
  ON subjects (school_id, LOWER(code))
  WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS class_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  subject_type VARCHAR(30) NOT NULL DEFAULT 'COMPULSORY',
  maximum_marks INT NOT NULL DEFAULT 100,
  passing_marks INT NOT NULL DEFAULT 33,
  weekly_periods INT NOT NULL DEFAULT 5,
  display_order INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_class_subjects_class ON class_subjects(school_id, class_id);

CREATE TABLE IF NOT EXISTS subject_teacher_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  class_subject_id UUID NOT NULL REFERENCES class_subjects(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subject_teacher_unique
  ON subject_teacher_assignments (class_subject_id, teacher_id)
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(40),
  category VARCHAR(30) NOT NULL DEFAULT 'ACADEMIC',
  description TEXT,
  icon VARCHAR(40) DEFAULT 'Building2',
  accent_color VARCHAR(20) DEFAULT '#2563EB',
  contact_email VARCHAR(150),
  contact_phone VARCHAR(30),
  office_location VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_school_code
  ON departments (school_id, LOWER(code))
  WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS department_employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ENDED')),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dept_emp_active
  ON department_employees (department_id, employee_id)
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS department_head_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ENDED')),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS department_responsibilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  description TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS designation_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(40),
  display_order INT NOT NULL DEFAULT 1,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  grade_id UUID REFERENCES designation_grades(id) ON DELETE SET NULL,
  reporting_designation_id UUID REFERENCES designations(id) ON DELETE SET NULL,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(40),
  category VARCHAR(40) DEFAULT 'TEACHING',
  description TEXT,
  employment_category VARCHAR(40) DEFAULT 'PERMANENT',
  is_teaching BOOLEAN NOT NULL DEFAULT TRUE,
  responsibilities TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

ALTER TABLE designations ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
ALTER TABLE designations ADD COLUMN IF NOT EXISTS grade_id UUID REFERENCES designation_grades(id) ON DELETE SET NULL;
ALTER TABLE designations ADD COLUMN IF NOT EXISTS reporting_designation_id UUID REFERENCES designations(id) ON DELETE SET NULL;
ALTER TABLE designations ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE designations ADD COLUMN IF NOT EXISTS employment_category VARCHAR(40) DEFAULT 'PERMANENT';
ALTER TABLE designations ADD COLUMN IF NOT EXISTS is_teaching BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE designations ADD COLUMN IF NOT EXISTS responsibilities TEXT;
ALTER TABLE designations ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS idx_designations_school_code
  ON designations (school_id, LOWER(code))
  WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  employee_code VARCHAR(40) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  middle_name VARCHAR(80),
  last_name VARCHAR(80),
  full_name VARCHAR(180) NOT NULL,
  photo_url TEXT,
  dob DATE,
  gender VARCHAR(20),
  blood_group VARCHAR(10),
  email VARCHAR(150),
  mobile VARCHAR(30) NOT NULL,
  alt_mobile VARCHAR(30),
  marital_status VARCHAR(20),
  designation_id UUID REFERENCES designations(id) ON DELETE SET NULL,
  designation_name VARCHAR(100),
  category VARCHAR(40) NOT NULL DEFAULT 'TEACHING',
  employment_type VARCHAR(30) NOT NULL DEFAULT 'PERMANENT',
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  reporting_manager_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  probation_months INT DEFAULT 6,
  end_date DATE,
  qualification VARCHAR(150),
  specialization VARCHAR(150),
  experience_years NUMERIC(4, 1) DEFAULT 0,
  previous_employer VARCHAR(150),
  current_address TEXT,
  permanent_address TEXT,
  city VARCHAR(80),
  state VARCHAR(80),
  country VARCHAR(80) DEFAULT 'India',
  postal_code VARCHAR(20),
  emergency_name VARCHAR(120),
  emergency_phone VARCHAR(30),
  emergency_relation VARCHAR(60),
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PROBATION', 'ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED', 'RETIRED', 'DRAFT')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, employee_code)
);

CREATE INDEX IF NOT EXISTS idx_employees_school_status ON employees(school_id, status);
CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department_id);

CREATE TABLE IF NOT EXISTS employee_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'OTHER',
  file_url TEXT NOT NULL,
  verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED')),
  expiry_date DATE,
  verified_by VARCHAR(120),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  action VARCHAR(120) NOT NULL,
  notes TEXT,
  actor_name VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_designation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  designation_id UUID NOT NULL REFERENCES designations(id) ON DELETE CASCADE,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  assigned_by VARCHAR(120),
  change_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_emp_desig_hist_emp ON employee_designation_history(employee_id, is_current);

CREATE TABLE IF NOT EXISTS school_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'CUSTOM',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  description TEXT,
  colour VARCHAR(20) DEFAULT '#EF4444',
  scope VARCHAR(20) NOT NULL DEFAULT 'ALL' CHECK (scope IN ('ALL', 'CLASSES', 'DEPARTMENTS')),
  notify_parents BOOLEAN NOT NULL DEFAULT FALSE,
  notify_staff BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_holidays_school_dates ON school_holidays(school_id, start_date, end_date);

CREATE TABLE IF NOT EXISTS school_holiday_classes (
  holiday_id UUID NOT NULL REFERENCES school_holidays(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (holiday_id, class_id)
);

CREATE TABLE IF NOT EXISTS school_holiday_departments (
  holiday_id UUID NOT NULL REFERENCES school_holidays(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  PRIMARY KEY (holiday_id, department_id)
);

CREATE TABLE IF NOT EXISTS school_working_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  day_name VARCHAR(20) NOT NULL,
  day_type VARCHAR(30) NOT NULL DEFAULT 'WORKING' CHECK (day_type IN ('WORKING', 'WEEKLY_OFF', 'HALF_DAY', 'OPTIONAL_WORKING')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, day_of_week)
);

CREATE TABLE IF NOT EXISTS special_working_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  title VARCHAR(150) NOT NULL,
  work_date DATE NOT NULL,
  working_hours VARCHAR(40) DEFAULT '08:00 - 14:00',
  reason TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_vacations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  name VARCHAR(150) NOT NULL,
  vacation_type VARCHAR(30) NOT NULL DEFAULT 'SUMMER',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  description TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_timings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  timing_type VARCHAR(30) NOT NULL DEFAULT 'WEEKDAY' CHECK (timing_type IN ('WEEKDAY', 'SATURDAY', 'HALF_DAY', 'SPECIAL')),
  opening_time VARCHAR(20) DEFAULT '08:00',
  closing_time VARCHAR(20) DEFAULT '14:00',
  assembly_time VARCHAR(20) DEFAULT '08:10',
  first_period_start VARCHAR(20) DEFAULT '08:30',
  lunch_break VARCHAR(40) DEFAULT '11:30 - 12:00',
  last_period_end VARCHAR(20) DEFAULT '13:50',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, timing_type)
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_school_date ON attendance_records(school_id, attendance_date);

CREATE TABLE IF NOT EXISTS fee_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  title VARCHAR(120) NOT NULL DEFAULT 'Tuition Fee',
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL CHECK (status IN ('PAID', 'PENDING', 'OVERDUE')),
  due_date DATE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fees_school_status ON fee_payments(school_id, status);

CREATE TABLE IF NOT EXISTS school_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  category VARCHAR(30) NOT NULL DEFAULT 'EVENT' CHECK (category IN ('EVENT', 'HOLIDAY', 'NOTICE', 'ANNOUNCEMENT')),
  event_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_school_date ON school_events(school_id, event_date);

CREATE TABLE IF NOT EXISTS leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  applicant_name VARCHAR(120) NOT NULL,
  applicant_type VARCHAR(20) NOT NULL CHECK (applicant_type IN ('STUDENT', 'STAFF')),
  reason TEXT,
  priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leaves_school_status ON leave_requests(school_id, status);

CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  description TEXT,
  department VARCHAR(60) DEFAULT 'General',
  actor_name VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_school_created ON activity_logs(school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS school_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  official_email VARCHAR(150),
  admission_email VARCHAR(150),
  principal_name VARCHAR(120),
  principal_contact VARCHAR(30),
  reception_contact VARCHAR(30),
  support_email VARCHAR(150),
  emergency_contact VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  state VARCHAR(80),
  district VARCHAR(80),
  city VARCHAR(80),
  area VARCHAR(120),
  full_address TEXT,
  postal_code VARCHAR(20),
  latitude VARCHAR(30),
  longitude VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_academic_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  current_session VARCHAR(40) NOT NULL DEFAULT '2026-27',
  session_start DATE,
  session_end DATE,
  working_days JSONB NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri","Sat"]'::jsonb,
  opening_time VARCHAR(20) DEFAULT '08:00',
  closing_time VARCHAR(20) DEFAULT '14:00',
  language VARCHAR(40) NOT NULL DEFAULT 'English',
  timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
  date_format VARCHAR(30) NOT NULL DEFAULT 'DD/MM/YYYY',
  currency VARCHAR(15) NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  domain VARCHAR(255) NOT NULL UNIQUE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================== PROMPT 13: SCHOOL SETTINGS & CONFIGURATION ====================

CREATE TABLE IF NOT EXISTS school_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  display_name VARCHAR(150),
  official_name VARCHAR(200),
  default_language VARCHAR(40) NOT NULL DEFAULT 'English',
  secondary_language VARCHAR(40),
  default_currency VARCHAR(15) NOT NULL DEFAULT 'INR',
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
  date_format VARCHAR(30) NOT NULL DEFAULT 'DD/MM/YYYY',
  time_format VARCHAR(20) NOT NULL DEFAULT '12-hour',
  number_format VARCHAR(30) NOT NULL DEFAULT 'en-IN',
  first_day_of_week VARCHAR(20) NOT NULL DEFAULT 'Monday',
  default_academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_localization_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  supported_languages JSONB NOT NULL DEFAULT '["English","Hindi","Punjabi"]'::jsonb,
  allow_user_language_override BOOLEAN NOT NULL DEFAULT TRUE,
  date_localization BOOLEAN NOT NULL DEFAULT TRUE,
  number_localization BOOLEAN NOT NULL DEFAULT TRUE,
  currency_formatting BOOLEAN NOT NULL DEFAULT TRUE,
  timezone_aware_display BOOLEAN NOT NULL DEFAULT TRUE,
  translation_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_academic_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  default_promotion_behavior VARCHAR(40) NOT NULL DEFAULT 'MANUAL_REVIEW',
  attendance_working_day_rules VARCHAR(40) NOT NULL DEFAULT 'CALENDAR_BASED',
  exam_grading_preference VARCHAR(40) NOT NULL DEFAULT 'PERCENTAGE_AND_GRADE',
  result_publication_preference VARCHAR(40) NOT NULL DEFAULT 'ADMIN_APPROVAL',
  student_ranking_visibility VARCHAR(40) NOT NULL DEFAULT 'DISABLED',
  parent_result_access BOOLEAN NOT NULL DEFAULT TRUE,
  homework_visibility VARCHAR(40) NOT NULL DEFAULT 'STUDENTS_AND_PARENTS',
  classwork_visibility VARCHAR(40) NOT NULL DEFAULT 'STUDENTS_AND_PARENTS',
  syllabus_progress_visibility VARCHAR(40) NOT NULL DEFAULT 'STUDENTS_AND_PARENTS',
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_attendance_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  marking_method VARCHAR(40) NOT NULL DEFAULT 'DAILY',
  default_status VARCHAR(30) NOT NULL DEFAULT 'UNMARKED',
  cutoff_time VARCHAR(20) NOT NULL DEFAULT '10:30',
  late_arrival_threshold_mins INT NOT NULL DEFAULT 15,
  half_day_rules VARCHAR(60) NOT NULL DEFAULT 'BEFORE_12_30',
  correction_permission VARCHAR(40) NOT NULL DEFAULT 'CLASS_TEACHER_SAME_DAY',
  locking_policy VARCHAR(40) NOT NULL DEFAULT 'LOCK_AFTER_48_HOURS',
  parent_absence_notification BOOLEAN NOT NULL DEFAULT TRUE,
  reminder_schedule VARCHAR(40) NOT NULL DEFAULT '10:00',
  auto_mark_absent_disabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_notification_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  channel_in_app BOOLEAN NOT NULL DEFAULT TRUE,
  channel_push BOOLEAN NOT NULL DEFAULT TRUE,
  channel_email BOOLEAN NOT NULL DEFAULT TRUE,
  channel_sms BOOLEAN NOT NULL DEFAULT FALSE,
  parent_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  student_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  teacher_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  staff_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  attendance_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  homework_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  fee_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  leave_approval_updates BOOLEAN NOT NULL DEFAULT TRUE,
  holiday_announcements BOOLEAN NOT NULL DEFAULT TRUE,
  exam_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  event_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  quiet_hours_start VARCHAR(10) NOT NULL DEFAULT '21:00',
  quiet_hours_end VARCHAR(10) NOT NULL DEFAULT '07:00',
  delivery_preference VARCHAR(40) NOT NULL DEFAULT 'IMMEDIATE',
  default_recipient_groups JSONB NOT NULL DEFAULT '["PARENTS","TEACHERS"]'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_security_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  session_timeout_mins INT NOT NULL DEFAULT 60,
  max_login_attempts INT NOT NULL DEFAULT 5,
  otp_expiry_mins INT NOT NULL DEFAULT 5,
  otp_resend_cooldown_secs INT NOT NULL DEFAULT 45,
  account_lockout_mins INT NOT NULL DEFAULT 15,
  allowed_auth_methods JSONB NOT NULL DEFAULT '["MOBILE_OTP"]'::jsonb,
  active_session_visibility BOOLEAN NOT NULL DEFAULT TRUE,
  device_session_management BOOLEAN NOT NULL DEFAULT TRUE,
  login_history_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  suspicious_login_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  default_new_employee_role VARCHAR(60) NOT NULL DEFAULT 'SCHOOL_STAFF',
  default_parent_access BOOLEAN NOT NULL DEFAULT TRUE,
  student_account_availability BOOLEAN NOT NULL DEFAULT TRUE,
  employee_invitation_policy VARCHAR(40) NOT NULL DEFAULT 'ADMIN_INVITE_ONLY',
  parent_student_linking_approval BOOLEAN NOT NULL DEFAULT TRUE,
  role_assignment_approval BOOLEAN NOT NULL DEFAULT TRUE,
  account_activation_policy VARCHAR(40) NOT NULL DEFAULT 'VERIFIED_ADMIN_APPROVAL',
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_privacy_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  storage_region VARCHAR(60) NOT NULL DEFAULT 'ap-south-1 (India)',
  document_retention_days INT NOT NULL DEFAULT 1825,
  audit_log_retention_days INT NOT NULL DEFAULT 365,
  data_export_permission VARCHAR(40) NOT NULL DEFAULT 'SCHOOL_SUPER_ADMIN_ONLY',
  require_export_approval BOOLEAN NOT NULL DEFAULT TRUE,
  allow_student_export BOOLEAN NOT NULL DEFAULT TRUE,
  allow_employee_export BOOLEAN NOT NULL DEFAULT TRUE,
  privacy_notice_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_workflow_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  admission_approval_required BOOLEAN NOT NULL DEFAULT TRUE,
  parent_verification_required BOOLEAN NOT NULL DEFAULT TRUE,
  student_id_pattern VARCHAR(60) NOT NULL DEFAULT 'SCH-{YYYY}-{SEQ}',
  leave_approval_workflow VARCHAR(40) NOT NULL DEFAULT 'SINGLE_LEVEL',
  leave_default_approver VARCHAR(60) NOT NULL DEFAULT 'PRINCIPAL',
  leave_multi_level_approval BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_leave_rules VARCHAR(60) NOT NULL DEFAULT 'NOTIFY_IMMEDIATELY',
  late_fee_rules VARCHAR(60) NOT NULL DEFAULT 'GRACE_5_DAYS',
  fee_reminder_preference VARCHAR(40) NOT NULL DEFAULT '3_DAYS_BEFORE_DUE',
  receipt_number_format VARCHAR(60) NOT NULL DEFAULT 'RCPT-{YYYY}-{SEQ}',
  student_document_verification BOOLEAN NOT NULL DEFAULT TRUE,
  employee_document_verification BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_system_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  default_dashboard_view VARCHAR(40) NOT NULL DEFAULT 'OVERVIEW',
  sidebar_behaviour VARCHAR(30) NOT NULL DEFAULT 'EXPANDED',
  default_table_page_size INT NOT NULL DEFAULT 25,
  default_search_behaviour VARCHAR(30) NOT NULL DEFAULT 'INSTANT',
  auto_refresh_seconds INT NOT NULL DEFAULT 0,
  school_branding_display BOOLEAN NOT NULL DEFAULT TRUE,
  maintenance_notification_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_setting_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  section VARCHAR(50) NOT NULL,
  action VARCHAR(40) NOT NULL DEFAULT 'UPDATE',
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_setting_history_school ON school_setting_history(school_id, created_at DESC);

-- ==================== PROMPT 14: STUDENT ADMISSION & REGISTRATION ====================

ALTER TABLE students ADD COLUMN IF NOT EXISTS dob DATE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS gender VARCHAR(20);
ALTER TABLE students ADD COLUMN IF NOT EXISTS blood_group VARCHAR(15);
ALTER TABLE students ADD COLUMN IF NOT EXISTS nationality VARCHAR(60);
ALTER TABLE students ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id) ON DELETE SET NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES class_sections(id) ON DELETE SET NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS photo_url TEXT;

CREATE TABLE IF NOT EXISTS guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  full_name VARCHAR(150) NOT NULL,
  mobile VARCHAR(30) NOT NULL,
  email VARCHAR(150),
  occupation VARCHAR(120),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  invitation_status VARCHAR(30) NOT NULL DEFAULT 'NOT_INVITED',
  invited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, mobile)
);

CREATE TABLE IF NOT EXISTS student_guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  relationship VARCHAR(50) NOT NULL DEFAULT 'Guardian',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  is_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, guardian_id)
);

CREATE TABLE IF NOT EXISTS student_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  section_id UUID REFERENCES class_sections(id) ON DELETE SET NULL,
  roll_no VARCHAR(30),
  status VARCHAR(30) NOT NULL DEFAULT 'ENROLLED',
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, academic_session_id)
);

CREATE INDEX IF NOT EXISTS idx_student_enrollments_lookup ON student_enrollments(school_id, academic_session_id, class_id);

CREATE TABLE IF NOT EXISTS admission_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  name VARCHAR(180) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  start_time VARCHAR(20) NOT NULL DEFAULT '00:00',
  end_time VARCHAR(20) NOT NULL DEFAULT '23:59',
  max_capacity INT,
  application_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  currency VARCHAR(15) NOT NULL DEFAULT 'INR',
  instructions TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED')),
  form_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  required_documents JSONB NOT NULL DEFAULT '["BIRTH_CERTIFICATE","STUDENT_PHOTO"]'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adm_campaigns_school ON admission_campaigns(school_id, status);

CREATE TABLE IF NOT EXISTS admission_campaign_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES admission_campaigns(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  seat_limit INT NOT NULL DEFAULT 40,
  UNIQUE (campaign_id, class_id)
);

CREATE TABLE IF NOT EXISTS admission_sequences (
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  year_num INT NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  PRIMARY KEY (school_id, year_num)
);

CREATE TABLE IF NOT EXISTS admission_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES admission_campaigns(id) ON DELETE RESTRICT,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  applying_class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  application_number VARCHAR(40) NOT NULL,
  public_tracking_token VARCHAR(64) NOT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'INTERNAL' CHECK (source IN ('INTERNAL', 'PUBLIC')),
  override_period BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_PENDING', 'SHORTLISTED', 'WAITLISTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'ENROLLED')),
  assigned_reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  fee_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  fee_currency VARCHAR(15) NOT NULL DEFAULT 'INR',
  fee_payment_status VARCHAR(25) NOT NULL DEFAULT 'NOT_REQUIRED'
    CHECK (fee_payment_status IN ('NOT_REQUIRED', 'PENDING', 'PAID', 'WAIVED')),
  submitted_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  decision_reason TEXT,
  enrolled_student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  enrollment_idempotency_key VARCHAR(120),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, application_number)
);

CREATE INDEX IF NOT EXISTS idx_adm_apps_school_status ON admission_applications(school_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adm_apps_campaign ON admission_applications(campaign_id, applying_class_id);

CREATE TABLE IF NOT EXISTS admission_applicants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE REFERENCES admission_applications(id) ON DELETE CASCADE,
  first_name VARCHAR(80) NOT NULL,
  middle_name VARCHAR(80),
  last_name VARCHAR(80) NOT NULL,
  dob DATE NOT NULL,
  gender VARCHAR(20) NOT NULL,
  blood_group VARCHAR(15),
  nationality VARCHAR(60) DEFAULT 'Indian',
  photo_url TEXT,
  emergency_contact VARCHAR(30),
  educational_support TEXT,
  medical_notes TEXT,
  medical_consent BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS admission_guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES admission_applications(id) ON DELETE CASCADE,
  full_name VARCHAR(150) NOT NULL,
  relationship VARCHAR(50) NOT NULL,
  mobile VARCHAR(30) NOT NULL,
  email VARCHAR(150),
  occupation VARCHAR(120),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  is_emergency BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS admission_application_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE REFERENCES admission_applications(id) ON DELETE CASCADE,
  current_address TEXT NOT NULL,
  permanent_address TEXT,
  same_as_current BOOLEAN NOT NULL DEFAULT FALSE,
  city VARCHAR(80) NOT NULL,
  state VARCHAR(80) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India'
);

CREATE TABLE IF NOT EXISTS admission_previous_schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE REFERENCES admission_applications(id) ON DELETE CASCADE,
  school_name VARCHAR(180),
  previous_class VARCHAR(60),
  previous_session VARCHAR(40),
  school_address TEXT,
  tc_available BOOLEAN NOT NULL DEFAULT FALSE,
  school_contact VARCHAR(30)
);

CREATE TABLE IF NOT EXISTS admission_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  application_id UUID NOT NULL REFERENCES admission_applications(id) ON DELETE CASCADE,
  document_type VARCHAR(60) NOT NULL,
  file_name VARCHAR(255),
  file_url TEXT,
  mime_type VARCHAR(100),
  file_size INT,
  status VARCHAR(30) NOT NULL DEFAULT 'NOT_UPLOADED'
    CHECK (status IN ('NOT_UPLOADED', 'UPLOADED', 'UNDER_VERIFICATION', 'VERIFIED', 'REJECTED', 'REPLACEMENT_REQUIRED')),
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  rejection_reason TEXT,
  uploaded_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS admission_review_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  application_id UUID NOT NULL REFERENCES admission_applications(id) ON DELETE CASCADE,
  note_text TEXT NOT NULL,
  visibility VARCHAR(20) NOT NULL DEFAULT 'INTERNAL_ONLY',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admission_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  application_id UUID NOT NULL REFERENCES admission_applications(id) ON DELETE CASCADE,
  from_status VARCHAR(30),
  to_status VARCHAR(30) NOT NULL,
  reason TEXT,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================== PROMPT 15: STUDENT DIRECTORY & PROFILE MANAGEMENT ====================

ALTER TABLE students ADD COLUMN IF NOT EXISTS first_name VARCHAR(80);
ALTER TABLE students ADD COLUMN IF NOT EXISTS middle_name VARCHAR(80);
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_name VARCHAR(80);
ALTER TABLE students ADD COLUMN IF NOT EXISTS registration_no VARCHAR(60);
ALTER TABLE students ADD COLUMN IF NOT EXISTS admission_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE students ADD COLUMN IF NOT EXISTS academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_school VARCHAR(180);
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_class VARCHAR(60);
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_session VARCHAR(40);

ALTER TABLE student_guardians ADD COLUMN IF NOT EXISTS authorized_pickup BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE student_guardians ADD COLUMN IF NOT EXISTS address TEXT;

ALTER TABLE student_enrollments ADD COLUMN IF NOT EXISTS start_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE student_enrollments ADD COLUMN IF NOT EXISTS end_date DATE;

CREATE INDEX IF NOT EXISTS idx_students_school_status ON students(school_id, status);

CREATE TABLE IF NOT EXISTS student_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
  current_address TEXT NOT NULL,
  permanent_address TEXT,
  same_as_current BOOLEAN NOT NULL DEFAULT FALSE,
  city VARCHAR(80) NOT NULL,
  state VARCHAR(80) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  document_type VARCHAR(60) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_url TEXT NOT NULL,
  mime_type VARCHAR(100),
  file_size INT,
  verification_status VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_name VARCHAR(150),
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  rejection_reason TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  from_status VARCHAR(30),
  to_status VARCHAR(30) NOT NULL,
  reason TEXT,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_profile_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  action VARCHAR(60) NOT NULL,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  valid_rows INT NOT NULL DEFAULT 0,
  imported_rows INT NOT NULL DEFAULT 0,
  error_rows INT NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'PREVIEWED',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES student_import_jobs(id) ON DELETE CASCADE,
  row_number INT NOT NULL,
  raw_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(25) NOT NULL DEFAULT 'VALID',
  error_message TEXT
);

-- ==================== PROMPT 16: PARENT & GUARDIAN MANAGEMENT ====================

ALTER TABLE guardians ADD COLUMN IF NOT EXISTS first_name VARCHAR(80);
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS middle_name VARCHAR(80);
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS last_name VARCHAR(80);
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS gender VARCHAR(20);
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS dob DATE;
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS photo_url TEXT;
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS alt_mobile VARCHAR(30);
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS preferred_contact_method VARCHAR(30) DEFAULT 'MOBILE';
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(40) DEFAULT 'English';
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS account_status VARCHAR(25) NOT NULL DEFAULT 'NOT_ACTIVATED';
ALTER TABLE guardians ADD COLUMN IF NOT EXISTS status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE student_guardians ADD COLUMN IF NOT EXISTS contact_priority INT NOT NULL DEFAULT 1;
ALTER TABLE student_guardians ADD COLUMN IF NOT EXISTS status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE';

CREATE TABLE IF NOT EXISTS guardian_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL UNIQUE REFERENCES guardians(id) ON DELETE CASCADE,
  current_address TEXT,
  permanent_address TEXT,
  city VARCHAR(80),
  state VARCHAR(80),
  postal_code VARCHAR(20),
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guardian_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  channel VARCHAR(20) NOT NULL DEFAULT 'SMS',
  destination VARCHAR(150) NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SENT', 'DELIVERED', 'ACCEPTED', 'EXPIRED', 'REVOKED', 'FAILED')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guardian_invitations_guardian ON guardian_invitations(guardian_id, created_at DESC);

CREATE TABLE IF NOT EXISTS guardian_communication_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL UNIQUE REFERENCES guardians(id) ON DELETE CASCADE,
  preferred_language VARCHAR(40) NOT NULL DEFAULT 'English',
  preferred_contact_method VARCHAR(30) NOT NULL DEFAULT 'MOBILE',
  sms_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  push_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  important_announcements BOOLEAN NOT NULL DEFAULT TRUE,
  emergency_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guardian_relationship_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  action VARCHAR(40) NOT NULL,
  reason TEXT,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guardian_account_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  action VARCHAR(40) NOT NULL,
  reason TEXT,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS authorized_pickups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  person_name VARCHAR(150) NOT NULL,
  relationship VARCHAR(50) NOT NULL,
  mobile VARCHAR(30) NOT NULL,
  id_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_authorized BOOLEAN NOT NULL DEFAULT TRUE,
  start_date DATE,
  end_date DATE,
  notes TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================== PROMPT 17: TEACHER & STAFF PORTAL / EMPLOYEE WORKSPACE ====================

CREATE TABLE IF NOT EXISTS employee_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  description TEXT,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  start_date DATE DEFAULT CURRENT_DATE,
  due_date DATE,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  completion_notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_tasks_school ON employee_tasks(school_id, status);

CREATE TABLE IF NOT EXISTS employee_task_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES employee_tasks(id) ON DELETE CASCADE,
  employee_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (task_id, employee_user_id)
);

CREATE TABLE IF NOT EXISTS employee_task_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES employee_tasks(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  file_url TEXT NOT NULL,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_task_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES employee_tasks(id) ON DELETE CASCADE,
  action VARCHAR(40) NOT NULL,
  notes TEXT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_announcement_reads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  announcement_id UUID NOT NULL REFERENCES school_events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (announcement_id, user_id)
);

CREATE TABLE IF NOT EXISTS employee_workspace_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  language_preference VARCHAR(40) NOT NULL DEFAULT 'English',
  timezone_display VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  push_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  compact_sidebar BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================== PROMPT 18: COMPLETE SCHOOL TIMETABLE MANAGEMENT ====================

CREATE TABLE IF NOT EXISTS school_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  room_name VARCHAR(120) NOT NULL,
  room_number VARCHAR(40) NOT NULL,
  building VARCHAR(80),
  floor VARCHAR(40),
  room_type VARCHAR(40) NOT NULL DEFAULT 'REGULAR_CLASSROOM',
  seating_capacity INT NOT NULL DEFAULT 40,
  facilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, room_number)
);

CREATE TABLE IF NOT EXISTS timetable_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  period_number INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  start_time VARCHAR(10) NOT NULL,
  end_time VARCHAR(10) NOT NULL,
  duration_mins INT NOT NULL DEFAULT 40,
  period_type VARCHAR(30) NOT NULL DEFAULT 'TEACHING'
    CHECK (period_type IN ('ASSEMBLY', 'TEACHING', 'SHORT_BREAK', 'LUNCH_BREAK', 'ACTIVITY', 'SPORTS', 'LIBRARY', 'EXAM', 'CUSTOM')),
  applicable_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS timetable_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  working_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  period_structure JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teacher_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  max_daily_periods INT NOT NULL DEFAULT 6,
  max_weekly_periods INT NOT NULL DEFAULT 30,
  unavailable_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  unavailable_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_periods JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS timetables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  name VARCHAR(180) NOT NULL,
  version_number INT NOT NULL DEFAULT 1,
  effective_from DATE,
  effective_to DATE,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'GENERATING', 'GENERATED', 'UNDER_REVIEW', 'CONFLICT_DETECTED', 'APPROVED', 'PUBLISHED', 'SUPERSEDED', 'ARCHIVED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  published_by UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timetables_school_status ON timetables(school_id, status);

CREATE TABLE IF NOT EXISTS timetable_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  timetable_id UUID NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE CASCADE,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  period_id UUID NOT NULL REFERENCES timetable_periods(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  room_id UUID REFERENCES school_rooms(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tt_entry_class_slot
  ON timetable_entries(timetable_id, class_id, COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid), day_of_week, period_id);

CREATE TABLE IF NOT EXISTS timetable_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  timetable_id UUID NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
  conflict_type VARCHAR(50) NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'CRITICAL' CHECK (severity IN ('CRITICAL', 'WARNING')),
  description TEXT NOT NULL,
  day_of_week INT,
  period_id UUID,
  class_id UUID,
  teacher_id UUID,
  room_id UUID,
  suggested_resolution TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS timetable_generation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  timetable_id UUID NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
  scheduled_count INT NOT NULL DEFAULT 0,
  unscheduled_count INT NOT NULL DEFAULT 0,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================== PROMPT 19: STUDENT ATTENDANCE MANAGEMENT ====================

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  mode VARCHAR(20) NOT NULL DEFAULT 'DAILY' CHECK (mode IN ('DAILY', 'PERIOD')),
  period_id UUID REFERENCES timetable_periods(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('OPEN', 'SUBMITTED', 'LOCKED')),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  locked_at TIMESTAMPTZ,
  locked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  unlock_reason TEXT,
  submitted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  idempotency_key VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_att_session_unique
  ON attendance_sessions(
    school_id,
    class_id,
    COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid),
    attendance_date,
    mode,
    COALESCE(period_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE TABLE IF NOT EXISTS student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status VARCHAR(25) NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'EXCUSED', 'HOLIDAY')),
  arrival_time VARCHAR(15),
  late_minutes INT DEFAULT 0,
  remarks TEXT,
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  marked_by_name VARCHAR(150),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_stu_att_lookup ON student_attendance(school_id, attendance_date, class_id, student_id);

CREATE TABLE IF NOT EXISTS student_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  leave_type VARCHAR(40) NOT NULL DEFAULT 'SICK',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  decision_reason TEXT,
  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  attendance_id UUID NOT NULL REFERENCES student_attendance(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  original_status VARCHAR(25) NOT NULL,
  requested_status VARCHAR(25) NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  requested_by_name VARCHAR(150),
  decision_reason TEXT,
  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_lock_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  action VARCHAR(25) NOT NULL CHECK (action IN ('LOCKED', 'UNLOCKED')),
  reason TEXT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'SMS',
  destination VARCHAR(150),
  status VARCHAR(25) NOT NULL DEFAULT 'QUEUED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, guardian_id, attendance_date, event_type)
);

-- ==================== PROMPT 20: HOMEWORK & CLASSWORK MANAGEMENT ====================

CREATE TABLE IF NOT EXISTS academic_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE SET NULL,
  teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  assignment_type VARCHAR(30) NOT NULL DEFAULT 'HOMEWORK'
    CHECK (assignment_type IN ('HOMEWORK', 'CLASSWORK', 'PRACTICE_WORK', 'PROJECT_WORK', 'READING_TASK')),
  description TEXT,
  instructions TEXT,
  assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  scheduled_publish_at TIMESTAMPTZ,
  priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  submission_required BOOLEAN NOT NULL DEFAULT TRUE,
  submission_type VARCHAR(30) NOT NULL DEFAULT 'TEXT_AND_FILE'
    CHECK (submission_type IN ('TEXT', 'FILE', 'IMAGE', 'TEXT_AND_FILE', 'OFFLINE', 'NONE')),
  max_marks NUMERIC(6, 2),
  grading_method VARCHAR(30) NOT NULL DEFAULT 'MARKS' CHECK (grading_method IN ('MARKS', 'GRADE', 'PASS_FAIL', 'FEEDBACK_ONLY')),
  allow_late_submission BOOLEAN NOT NULL DEFAULT TRUE,
  allow_resubmission BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(25) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED')),
  published_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignments_school_status ON academic_assignments(school_id, status, due_date);

CREATE TABLE IF NOT EXISTS assignment_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  target_type VARCHAR(20) NOT NULL DEFAULT 'CLASS' CHECK (target_type IN ('CLASS', 'SECTION', 'STUDENT')),
  class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assignment_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  file_url TEXT NOT NULL,
  mime_type VARCHAR(100),
  file_size INT,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  text_answer TEXT,
  file_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  version_number INT NOT NULL DEFAULT 1,
  status VARCHAR(35) NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('NOT_STARTED', 'DRAFT', 'SUBMITTED', 'LATE_SUBMITTED', 'UNDER_REVIEW', 'RETURNED_FOR_CORRECTION', 'RESUBMITTED', 'REVIEWED', 'COMPLETED')),
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  marks_awarded NUMERIC(6, 2),
  grade_awarded VARCHAR(20),
  feedback TEXT,
  feedback_released BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS assignment_deadline_extensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  original_due_date DATE NOT NULL,
  extended_due_date DATE NOT NULL,
  reason TEXT NOT NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS assignment_missed_work (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  absence_date DATE NOT NULL,
  status VARCHAR(35) NOT NULL DEFAULT 'MISSED_DUE_TO_ABSENCE'
    CHECK (status IN ('MISSED_DUE_TO_ABSENCE', 'PENDING_COMPLETION', 'IN_PROGRESS', 'SUBMITTED', 'REVIEWED', 'WAIVED_BY_TEACHER')),
  waiver_reason TEXT,
  waived_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS assignment_activity_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  action VARCHAR(50) NOT NULL,
  notes TEXT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignment_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES academic_assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'QUEUED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id, guardian_id, event_type)
);

-- ==================== PROMPT 21: EXAMINATION & ASSESSMENT MANAGEMENT ====================

CREATE TABLE IF NOT EXISTS grading_schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  grading_method VARCHAR(30) NOT NULL DEFAULT 'MARKS'
    CHECK (grading_method IN ('MARKS', 'GRADE_POINTS', 'LETTER_GRADE', 'PERCENTAGE', 'PASS_FAIL')),
  version_number INT NOT NULL DEFAULT 1,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  boundaries JSONB NOT NULL DEFAULT '[{"minPct":90,"maxPct":100,"grade":"A+","gradePoint":10},{"minPct":80,"maxPct":89.99,"grade":"A","gradePoint":9},{"minPct":70,"maxPct":79.99,"grade":"B+","gradePoint":8},{"minPct":60,"maxPct":69.99,"grade":"B","gradePoint":7},{"minPct":50,"maxPct":59.99,"grade":"C","gradePoint":6},{"minPct":40,"maxPct":49.99,"grade":"D","gradePoint":5},{"minPct":0,"maxPct":39.99,"grade":"F","gradePoint":0}]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS examinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  grading_scheme_id UUID REFERENCES grading_schemes(id) ON DELETE SET NULL,
  name VARCHAR(180) NOT NULL,
  exam_type VARCHAR(40) NOT NULL DEFAULT 'MID_TERM',
  category VARCHAR(30) NOT NULL DEFAULT 'WRITTEN',
  description TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  ranking_policy VARCHAR(25) NOT NULL DEFAULT 'COMPETITION' CHECK (ranking_policy IN ('COMPETITION', 'DENSE', 'NONE')),
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'SCHEDULED', 'ONGOING', 'COMPLETED', 'RESULTS_PUBLISHED', 'ARCHIVED')),
  results_published_at TIMESTAMPTZ,
  published_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exams_school_status ON examinations(school_id, status);

CREATE TABLE IF NOT EXISTS examination_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES class_sections(id) ON DELETE SET NULL,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  exam_date DATE NOT NULL,
  start_time VARCHAR(10) NOT NULL,
  end_time VARCHAR(10) NOT NULL,
  max_marks NUMERIC(6, 2) NOT NULL DEFAULT 100,
  passing_marks NUMERIC(6, 2) NOT NULL DEFAULT 33,
  theory_max NUMERIC(6, 2) DEFAULT 100,
  practical_max NUMERIC(6, 2) DEFAULT 0,
  internal_max NUMERIC(6, 2) DEFAULT 0,
  room_id UUID REFERENCES school_rooms(id) ON DELETE SET NULL,
  invigilator_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'SCHEDULED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS examination_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  document_type VARCHAR(40) NOT NULL DEFAULT 'QUESTION_PAPER',
  title VARCHAR(180) NOT NULL,
  file_url TEXT NOT NULL,
  is_released BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS examination_marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  schedule_id UUID NOT NULL REFERENCES examination_schedules(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  theory_marks NUMERIC(6, 2) DEFAULT 0,
  practical_marks NUMERIC(6, 2) DEFAULT 0,
  internal_marks NUMERIC(6, 2) DEFAULT 0,
  marks_obtained NUMERIC(6, 2) NOT NULL DEFAULT 0,
  max_marks NUMERIC(6, 2) NOT NULL DEFAULT 100,
  passing_marks NUMERIC(6, 2) NOT NULL DEFAULT 33,
  result_status VARCHAR(25) NOT NULL DEFAULT 'APPEARED'
    CHECK (result_status IN ('APPEARED', 'ABSENT', 'MEDICAL_LEAVE', 'EXEMPTED', 'NOT_ELIGIBLE', 'WITHHELD')),
  verification_status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
    CHECK (verification_status IN ('DRAFT', 'SUBMITTED', 'UNDER_VERIFICATION', 'CORRECTION_REQUIRED', 'VERIFIED', 'APPROVED', 'LOCKED')),
  remarks TEXT,
  entered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, student_id)
);

CREATE TABLE IF NOT EXISTS examination_marks_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  marks_id UUID NOT NULL REFERENCES examination_marks(id) ON DELETE CASCADE,
  previous_marks NUMERIC(6, 2),
  new_marks NUMERIC(6, 2),
  reason TEXT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_overall_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  total_obtained NUMERIC(8, 2) NOT NULL DEFAULT 0,
  total_max NUMERIC(8, 2) NOT NULL DEFAULT 0,
  percentage NUMERIC(5, 2) NOT NULL DEFAULT 0,
  overall_grade VARCHAR(15),
  result_status VARCHAR(25) NOT NULL DEFAULT 'PASS' CHECK (result_status IN ('PASS', 'FAIL', 'ABSENT', 'WITHHELD')),
  class_rank INT,
  version_number INT NOT NULL DEFAULT 1,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (examination_id, student_id)
);

CREATE TABLE IF NOT EXISTS re_evaluation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
  marks_id UUID NOT NULL REFERENCES examination_marks(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  original_marks NUMERIC(6, 2) NOT NULL,
  revised_marks NUMERIC(6, 2),
  reason TEXT NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS report_card_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  logo_position VARCHAR(20) NOT NULL DEFAULT 'LEFT',
  show_student_photo BOOLEAN NOT NULL DEFAULT TRUE,
  show_rank BOOLEAN NOT NULL DEFAULT FALSE,
  show_attendance BOOLEAN NOT NULL DEFAULT TRUE,
  footer_text TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================== PROMPT 22: FEES & ACCOUNTS MANAGEMENT ====================

CREATE TABLE IF NOT EXISTS fee_heads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(40) NOT NULL,
  description TEXT,
  category VARCHAR(40) NOT NULL DEFAULT 'ACADEMIC',
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  is_recurring BOOLEAN NOT NULL DEFAULT TRUE,
  is_refundable BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS late_fee_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  calc_type VARCHAR(25) NOT NULL DEFAULT 'FIXED' CHECK (calc_type IN ('FIXED', 'PERCENTAGE', 'PER_DAY', 'PER_WEEK')),
  amount_or_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  grace_days INT NOT NULL DEFAULT 5,
  max_late_fee NUMERIC(10, 2) DEFAULT 1000,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fee_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  name VARCHAR(160) NOT NULL,
  frequency VARCHAR(25) NOT NULL DEFAULT 'ANNUAL' CHECK (frequency IN ('ONE_TIME', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL')),
  installment_count INT NOT NULL DEFAULT 1,
  due_day INT NOT NULL DEFAULT 10,
  late_fee_rule_id UUID REFERENCES late_fee_rules(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fee_structure_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  structure_id UUID NOT NULL REFERENCES fee_structures(id) ON DELETE CASCADE,
  fee_head_id UUID NOT NULL REFERENCES fee_heads(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_optional BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (structure_id, fee_head_id)
);

CREATE TABLE IF NOT EXISTS student_fee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE RESTRICT,
  fee_structure_id UUID NOT NULL REFERENCES fee_structures(id) ON DELETE RESTRICT,
  class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  gross_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  concession_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  net_payable NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SETTLED', 'CANCELLED')),
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, academic_session_id, fee_structure_id)
);

CREATE TABLE IF NOT EXISTS fee_sequences (
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  seq_type VARCHAR(20) NOT NULL CHECK (seq_type IN ('INVOICE', 'RECEIPT')),
  year_num INT NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  PRIMARY KEY (school_id, seq_type, year_num)
);

CREATE TABLE IF NOT EXISTS fee_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  assignment_id UUID REFERENCES student_fee_assignments(id) ON DELETE SET NULL,
  invoice_number VARCHAR(40) NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  concession_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  late_fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  balance_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  status VARCHAR(25) NOT NULL DEFAULT 'ISSUED'
    CHECK (status IN ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED', 'REFUNDED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_fee_invoices_lookup ON fee_invoices(school_id, student_id, status);

CREATE TABLE IF NOT EXISTS fee_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES fee_invoices(id) ON DELETE CASCADE,
  fee_head_id UUID REFERENCES fee_heads(id) ON DELETE SET NULL,
  description VARCHAR(180) NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cashier_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  cashier_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  cashier_name VARCHAR(150),
  opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_collected NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_refunds NUMERIC(12, 2) NOT NULL DEFAULT 0,
  expected_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  actual_cash NUMERIC(12, 2),
  difference NUMERIC(12, 2),
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  reopen_reason TEXT
);

CREATE TABLE IF NOT EXISTS fee_payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  cashier_session_id UUID REFERENCES cashier_sessions(id) ON DELETE SET NULL,
  receipt_number VARCHAR(40) NOT NULL,
  idempotency_key VARCHAR(120),
  amount NUMERIC(12, 2) NOT NULL,
  unallocated_credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  payment_mode VARCHAR(30) NOT NULL DEFAULT 'CASH'
    CHECK (payment_mode IN ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'DEBIT_CARD', 'CREDIT_CARD', 'NET_BANKING', 'ONLINE_GATEWAY')),
  reference_no VARCHAR(120),
  gateway_order_id VARCHAR(120),
  status VARCHAR(25) NOT NULL DEFAULT 'SUCCESS'
    CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'REVERSED', 'REFUNDED')),
  remarks TEXT,
  collected_by UUID REFERENCES users(id) ON DELETE SET NULL,
  collected_by_name VARCHAR(150),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_fee_pay_txns_school ON fee_payment_transactions(school_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS fee_payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES fee_payment_transactions(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES fee_invoices(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(12, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fee_discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'CUSTOM',
  discount_type VARCHAR(20) NOT NULL DEFAULT 'PERCENTAGE' CHECK (discount_type IN ('FIXED', 'PERCENTAGE')),
  discount_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  max_limit NUMERIC(10, 2),
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_fee_concessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  discount_id UUID REFERENCES fee_discounts(id) ON DELETE SET NULL,
  assignment_id UUID REFERENCES student_fee_assignments(id) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fee_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES fee_payment_transactions(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL,
  reason VARCHAR(60) NOT NULL,
  notes TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'PROCESSED', 'REJECTED')),
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_fee_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  txn_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  txn_type VARCHAR(40) NOT NULL,
  reference_no VARCHAR(80),
  description TEXT NOT NULL,
  debit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  balance_after NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fee_ledger_student ON student_fee_ledger(school_id, student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS fee_reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES fee_invoices(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'SMS',
  status VARCHAR(25) NOT NULL DEFAULT 'QUEUED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (invoice_id, guardian_id, event_type)
);

-- ==========================================
-- LIBRARY MANAGEMENT SYSTEM (PROMPT 23)
-- ==========================================

CREATE TABLE IF NOT EXISTS library_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  parent_id UUID REFERENCES library_categories(id) ON DELETE SET NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS library_authors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  biography TEXT,
  country VARCHAR(80),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS library_publishers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  contact_details VARCHAR(180),
  address TEXT,
  website VARCHAR(200),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS library_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  contact_person VARCHAR(120),
  phone VARCHAR(30),
  email VARCHAR(160),
  address TEXT,
  gstin VARCHAR(30),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS library_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  subtitle VARCHAR(255),
  isbn10 VARCHAR(20),
  isbn13 VARCHAR(25),
  accession_prefix VARCHAR(30) DEFAULT 'LIB',
  category_id UUID REFERENCES library_categories(id) ON DELETE SET NULL,
  author_id UUID REFERENCES library_authors(id) ON DELETE SET NULL,
  co_authors TEXT,
  publisher_id UUID REFERENCES library_publishers(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES library_suppliers(id) ON DELETE SET NULL,
  publication_year INT,
  edition VARCHAR(60),
  language VARCHAR(60) DEFAULT 'English',
  pages INT,
  description TEXT,
  cover_image_url TEXT,
  keywords TEXT,
  shelf_location VARCHAR(80),
  rack_number VARCHAR(40),
  subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  class_id UUID REFERENCES school_classes(id) ON DELETE SET NULL,
  purchase_price NUMERIC(12, 2) DEFAULT 0,
  acquisition_date DATE,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_books_school_isbn ON library_books(school_id, isbn13, isbn10);
CREATE INDEX IF NOT EXISTS idx_library_books_school_title ON library_books(school_id, title);

CREATE TABLE IF NOT EXISTS library_book_copies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES library_books(id) ON DELETE RESTRICT,
  accession_number VARCHAR(60) NOT NULL,
  barcode VARCHAR(80) NOT NULL,
  qr_payload VARCHAR(200) NOT NULL,
  copy_number INT NOT NULL DEFAULT 1,
  shelf_location VARCHAR(80),
  rack_number VARCHAR(40),
  purchase_date DATE,
  purchase_price NUMERIC(12, 2) DEFAULT 0,
  funding_source VARCHAR(80) DEFAULT 'SCHOOL_BUDGET',
  condition_status VARCHAR(30) NOT NULL DEFAULT 'GOOD',
  availability_status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, accession_number),
  UNIQUE (school_id, barcode)
);

CREATE INDEX IF NOT EXISTS idx_library_copies_book ON library_book_copies(school_id, book_id, availability_status);

CREATE TABLE IF NOT EXISTS library_copy_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  copy_id UUID NOT NULL REFERENCES library_book_copies(id) ON DELETE CASCADE,
  previous_status VARCHAR(30),
  new_status VARCHAR(30) NOT NULL,
  previous_condition VARCHAR(30),
  new_condition VARCHAR(30),
  reason TEXT,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS library_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  member_number VARCHAR(50) NOT NULL,
  member_type VARCHAR(30) NOT NULL,
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  full_name VARCHAR(160) NOT NULL,
  class_section_label VARCHAR(120),
  department_label VARCHAR(120),
  contact_phone VARCHAR(30),
  contact_email VARCHAR(160),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, member_number)
);

CREATE INDEX IF NOT EXISTS idx_library_members_school_status ON library_members(school_id, member_type, status);

CREATE TABLE IF NOT EXISTS library_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  member_type VARCHAR(30) NOT NULL,
  max_books INT NOT NULL DEFAULT 3,
  max_reservations INT NOT NULL DEFAULT 2,
  issue_days INT NOT NULL DEFAULT 14,
  max_renewals INT NOT NULL DEFAULT 2,
  grace_days INT NOT NULL DEFAULT 2,
  fine_per_day NUMERIC(12, 2) NOT NULL DEFAULT 5.00,
  max_fine_cap NUMERIC(12, 2) NOT NULL DEFAULT 200.00,
  reservation_hold_days INT NOT NULL DEFAULT 3,
  replacement_multiplier NUMERIC(6, 2) NOT NULL DEFAULT 1.00,
  skip_holidays_due_date BOOLEAN NOT NULL DEFAULT TRUE,
  allow_overdue_renewal BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, member_type)
);

CREATE TABLE IF NOT EXISTS library_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  seq_type VARCHAR(40) NOT NULL,
  year_num INT NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  UNIQUE (school_id, seq_type, year_num)
);

CREATE TABLE IF NOT EXISTS library_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  issue_number VARCHAR(50) NOT NULL,
  member_id UUID NOT NULL REFERENCES library_members(id) ON DELETE RESTRICT,
  book_id UUID NOT NULL REFERENCES library_books(id) ON DELETE RESTRICT,
  copy_id UUID NOT NULL REFERENCES library_book_copies(id) ON DELETE RESTRICT,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  returned_at TIMESTAMPTZ,
  return_condition VARCHAR(30),
  renewal_count INT NOT NULL DEFAULT 0,
  status VARCHAR(25) NOT NULL DEFAULT 'ISSUED',
  policy_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  remarks TEXT,
  issued_by UUID REFERENCES users(id) ON DELETE SET NULL,
  returned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  idempotency_key VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, issue_number)
);

CREATE INDEX IF NOT EXISTS idx_library_loans_active ON library_loans(school_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_library_loans_copy ON library_loans(school_id, copy_id, status);

CREATE TABLE IF NOT EXISTS library_loan_renewals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES library_loans(id) ON DELETE CASCADE,
  previous_due_date DATE NOT NULL,
  new_due_date DATE NOT NULL,
  renewal_number INT NOT NULL,
  reason TEXT,
  renewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS library_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES library_books(id) ON DELETE RESTRICT,
  copy_id UUID REFERENCES library_book_copies(id) ON DELETE SET NULL,
  member_id UUID NOT NULL REFERENCES library_members(id) ON DELETE RESTRICT,
  queue_position INT NOT NULL DEFAULT 1,
  status VARCHAR(30) NOT NULL DEFAULT 'WAITING',
  hold_expires_at TIMESTAMPTZ,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_res_queue ON library_reservations(school_id, book_id, status, queue_position);

CREATE TABLE IF NOT EXISTS library_fines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  loan_id UUID REFERENCES library_loans(id) ON DELETE SET NULL,
  member_id UUID NOT NULL REFERENCES library_members(id) ON DELETE RESTRICT,
  fine_type VARCHAR(30) NOT NULL DEFAULT 'OVERDUE',
  overdue_days INT NOT NULL DEFAULT 0,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  waived_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING',
  waiver_reason TEXT,
  waived_by UUID REFERENCES users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  payment_mode VARCHAR(30),
  reference_no VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_fines_member ON library_fines(school_id, member_id, status);

CREATE TABLE IF NOT EXISTS library_acquisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  purchase_number VARCHAR(50) NOT NULL,
  supplier_id UUID REFERENCES library_suppliers(id) ON DELETE SET NULL,
  acquisition_type VARCHAR(30) NOT NULL DEFAULT 'PURCHASE',
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  invoice_reference VARCHAR(100),
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'ORDERED',
  remarks TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, purchase_number)
);

CREATE TABLE IF NOT EXISTS library_acquisition_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  acquisition_id UUID NOT NULL REFERENCES library_acquisitions(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES library_books(id) ON DELETE RESTRICT,
  ordered_qty INT NOT NULL DEFAULT 1,
  received_qty INT NOT NULL DEFAULT 0,
  damaged_qty INT NOT NULL DEFAULT 0,
  unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS library_stock_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  audit_number VARCHAR(50) NOT NULL,
  title VARCHAR(180) NOT NULL,
  scope_type VARCHAR(30) NOT NULL DEFAULT 'FULL_LIBRARY',
  status VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS',
  expected_count INT NOT NULL DEFAULT 0,
  verified_count INT NOT NULL DEFAULT 0,
  missing_count INT NOT NULL DEFAULT 0,
  damaged_count INT NOT NULL DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, audit_number)
);

CREATE TABLE IF NOT EXISTS library_stock_audit_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  audit_id UUID NOT NULL REFERENCES library_stock_audits(id) ON DELETE CASCADE,
  copy_id UUID NOT NULL REFERENCES library_book_copies(id) ON DELETE RESTRICT,
  expected_status VARCHAR(30) NOT NULL,
  observed_status VARCHAR(30) NOT NULL DEFAULT 'VERIFIED',
  discrepancy_notes TEXT,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (audit_id, copy_id)
);

CREATE TABLE IF NOT EXISTS library_digital_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  author_name VARCHAR(160),
  resource_type VARCHAR(40) NOT NULL DEFAULT 'PDF',
  description TEXT,
  resource_url TEXT NOT NULL,
  access_scope VARCHAR(30) NOT NULL DEFAULT 'ALL_MEMBERS',
  is_downloadable BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS library_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES library_digital_resources(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_type VARCHAR(25) NOT NULL DEFAULT 'VIEW',
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================
-- TRANSPORT MANAGEMENT SYSTEM (PROMPT 24)
-- ==========================================

CREATE TABLE IF NOT EXISTS transport_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_name VARCHAR(120) NOT NULL,
  registration_number VARCHAR(50) NOT NULL,
  vehicle_type VARCHAR(40) NOT NULL DEFAULT 'SCHOOL_BUS',
  manufacturer VARCHAR(80),
  model VARCHAR(80),
  manufacturing_year INT,
  seating_capacity INT NOT NULL DEFAULT 30,
  permitted_capacity INT NOT NULL DEFAULT 30,
  fuel_type VARCHAR(30) DEFAULT 'DIESEL',
  color VARCHAR(40),
  chassis_number VARCHAR(80),
  engine_number VARCHAR(80),
  current_odometer INT NOT NULL DEFAULT 0,
  gps_device_id VARCHAR(100),
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, registration_number)
);

CREATE INDEX IF NOT EXISTS idx_transport_vehicles_status ON transport_vehicles(school_id, status);

CREATE TABLE IF NOT EXISTS transport_vehicle_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  document_type VARCHAR(40) NOT NULL,
  document_number VARCHAR(100) NOT NULL,
  issue_date DATE,
  expiry_date DATE NOT NULL,
  issuing_authority VARCHAR(120),
  document_url TEXT,
  verification_status VARCHAR(25) NOT NULL DEFAULT 'PENDING',
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transport_docs_expiry ON transport_vehicle_documents(school_id, vehicle_id, expiry_date);

CREATE TABLE IF NOT EXISTS transport_staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  role_type VARCHAR(25) NOT NULL DEFAULT 'DRIVER',
  full_name VARCHAR(160) NOT NULL,
  phone VARCHAR(30),
  license_number VARCHAR(80),
  license_type VARCHAR(40),
  license_issue_date DATE,
  license_expiry_date DATE,
  experience_years INT DEFAULT 0,
  emergency_contact VARCHAR(30),
  verification_status VARCHAR(25) NOT NULL DEFAULT 'PENDING',
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transport_staff_role ON transport_staff_profiles(school_id, role_type, status);

CREATE TABLE IF NOT EXISTS transport_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_name VARCHAR(150) NOT NULL,
  route_code VARCHAR(50) NOT NULL,
  description TEXT,
  starting_point VARCHAR(160) NOT NULL,
  destination VARCHAR(160) NOT NULL,
  route_type VARCHAR(30) NOT NULL DEFAULT 'BOTH',
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES transport_vehicles(id) ON DELETE SET NULL,
  driver_id UUID REFERENCES transport_staff_profiles(id) ON DELETE SET NULL,
  conductor_id UUID REFERENCES transport_staff_profiles(id) ON DELETE SET NULL,
  estimated_distance_km NUMERIC(8, 2),
  estimated_duration_min INT,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, route_code)
);

CREATE TABLE IF NOT EXISTS transport_route_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
  stop_name VARCHAR(160) NOT NULL,
  stop_code VARCHAR(50),
  address TEXT,
  landmark VARCHAR(160),
  latitude NUMERIC(10, 7),
  longitude NUMERIC(10, 7),
  stop_sequence INT NOT NULL,
  pickup_time VARCHAR(15),
  drop_time VARCHAR(15),
  monthly_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (route_id, stop_sequence)
);

CREATE TABLE IF NOT EXISTS student_transport_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  route_id UUID NOT NULL REFERENCES transport_routes(id) ON DELETE RESTRICT,
  pickup_stop_id UUID REFERENCES transport_route_stops(id) ON DELETE SET NULL,
  drop_stop_id UUID REFERENCES transport_route_stops(id) ON DELETE SET NULL,
  pickup_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  drop_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  effective_start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_end_date DATE,
  fee_structure_id UUID REFERENCES fee_structures(id) ON DELETE SET NULL,
  monthly_charge NUMERIC(12, 2) NOT NULL DEFAULT 0,
  authorized_pickup_contact VARCHAR(160),
  special_instructions TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transport_alloc_route ON student_transport_allocations(school_id, route_id, status);
CREATE INDEX IF NOT EXISTS idx_transport_alloc_student ON student_transport_allocations(school_id, student_id, status);

CREATE TABLE IF NOT EXISTS transport_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  seq_type VARCHAR(40) NOT NULL,
  year_num INT NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  UNIQUE (school_id, seq_type, year_num)
);

CREATE TABLE IF NOT EXISTS transport_trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  trip_number VARCHAR(50) NOT NULL,
  trip_date DATE NOT NULL DEFAULT CURRENT_DATE,
  trip_type VARCHAR(30) NOT NULL DEFAULT 'MORNING_PICKUP',
  route_id UUID NOT NULL REFERENCES transport_routes(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES transport_vehicles(id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES transport_staff_profiles(id) ON DELETE SET NULL,
  conductor_id UUID REFERENCES transport_staff_profiles(id) ON DELETE SET NULL,
  scheduled_start_time VARCHAR(15),
  actual_start_time TIMESTAMPTZ,
  scheduled_end_time VARCHAR(15),
  actual_end_time TIMESTAMPTZ,
  odometer_start INT,
  odometer_end INT,
  status VARCHAR(30) NOT NULL DEFAULT 'SCHEDULED',
  remarks TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, trip_number)
);

CREATE INDEX IF NOT EXISTS idx_transport_trips_date ON transport_trips(school_id, trip_date, status);

CREATE TABLE IF NOT EXISTS transport_student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES transport_trips(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  stop_id UUID REFERENCES transport_route_stops(id) ON DELETE SET NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'SCHEDULED',
  boarded_at TIMESTAMPTZ,
  dropped_at TIMESTAMPTZ,
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  correction_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trip_id, student_id)
);

CREATE TABLE IF NOT EXISTS transport_vehicle_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  device_id VARCHAR(100),
  latitude NUMERIC(10, 7) NOT NULL,
  longitude NUMERIC(10, 7) NOT NULL,
  speed_kmh NUMERIC(6, 2) DEFAULT 0,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, vehicle_id)
);

CREATE TABLE IF NOT EXISTS transport_location_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES transport_trips(id) ON DELETE SET NULL,
  latitude NUMERIC(10, 7) NOT NULL,
  longitude NUMERIC(10, 7) NOT NULL,
  speed_kmh NUMERIC(6, 2) DEFAULT 0,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  maintenance_type VARCHAR(40) NOT NULL DEFAULT 'ROUTINE_SERVICING',
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  odometer_reading INT,
  service_provider VARCHAR(160),
  description TEXT,
  cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  next_service_date DATE,
  roadworthy_verified BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_fuel_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
  fuel_date DATE NOT NULL DEFAULT CURRENT_DATE,
  fuel_type VARCHAR(30) NOT NULL DEFAULT 'DIESEL',
  quantity NUMERIC(10, 2) NOT NULL,
  price_per_unit NUMERIC(10, 2) NOT NULL,
  total_cost NUMERIC(12, 2) NOT NULL,
  odometer_reading INT,
  fuel_station VARCHAR(160),
  idempotency_key VARCHAR(120),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  incident_number VARCHAR(50) NOT NULL,
  trip_id UUID REFERENCES transport_trips(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES transport_vehicles(id) ON DELETE SET NULL,
  incident_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  location_label VARCHAR(200),
  category VARCHAR(40) NOT NULL DEFAULT 'OTHER',
  description TEXT NOT NULL,
  immediate_action TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'OPEN',
  resolution TEXT,
  reported_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, incident_number)
);

CREATE TABLE IF NOT EXISTS transport_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  require_valid_documents BOOLEAN NOT NULL DEFAULT TRUE,
  require_conductor BOOLEAN NOT NULL DEFAULT FALSE,
  allow_over_capacity BOOLEAN NOT NULL DEFAULT FALSE,
  gps_tracking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notify_parents_on_boarding BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================
-- CANTEEN & FOOD MANAGEMENT (PROMPT 25)
-- ==========================================

CREATE TABLE IF NOT EXISTS canteen_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(40) NOT NULL,
  location VARCHAR(160),
  contact_person VARCHAR(120),
  contact_phone VARCHAR(30),
  operating_hours VARCHAR(100),
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS canteen_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  canteen_id UUID NOT NULL REFERENCES canteen_profiles(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(40) NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS canteen_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  display_order INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS canteen_food_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  category_id UUID REFERENCES canteen_categories(id) ON DELETE SET NULL,
  name VARCHAR(160) NOT NULL,
  item_code VARCHAR(50) NOT NULL,
  description TEXT,
  selling_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  unit VARCHAR(30) DEFAULT 'PLATE',
  portion_size VARCHAR(60),
  prep_time_min INT DEFAULT 10,
  dietary_type VARCHAR(30) NOT NULL DEFAULT 'VEG',
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  allergen_data_complete BOOLEAN NOT NULL DEFAULT FALSE,
  nutrition_info JSONB,
  daily_limit INT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, item_code)
);

CREATE TABLE IF NOT EXISTS canteen_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  item_code VARCHAR(50) NOT NULL,
  category VARCHAR(60) DEFAULT 'OTHER',
  unit VARCHAR(30) NOT NULL DEFAULT 'KG',
  current_stock NUMERIC(12, 3) NOT NULL DEFAULT 0,
  min_stock NUMERIC(12, 3) NOT NULL DEFAULT 5,
  reorder_level NUMERIC(12, 3) NOT NULL DEFAULT 10,
  purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  storage_location VARCHAR(120),
  expiry_date DATE,
  batch_number VARCHAR(60),
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, item_code)
);

CREATE TABLE IF NOT EXISTS canteen_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES canteen_ingredients(id) ON DELETE RESTRICT,
  movement_type VARCHAR(30) NOT NULL,
  quantity_delta NUMERIC(12, 3) NOT NULL,
  balance_after NUMERIC(12, 3) NOT NULL,
  reference_note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteen_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  contact_person VARCHAR(120),
  phone VARCHAR(30),
  email VARCHAR(160),
  gstin VARCHAR(30),
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS canteen_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  purchase_number VARCHAR(50) NOT NULL,
  supplier_id UUID REFERENCES canteen_suppliers(id) ON DELETE SET NULL,
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  invoice_reference VARCHAR(100),
  status VARCHAR(25) NOT NULL DEFAULT 'RECEIVED',
  remarks TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, purchase_number)
);

CREATE TABLE IF NOT EXISTS canteen_menus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  menu_date DATE NOT NULL,
  meal_period VARCHAR(30) NOT NULL DEFAULT 'LUNCH',
  counter_id UUID REFERENCES canteen_counters(id) ON DELETE SET NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PUBLISHED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, menu_date, meal_period, counter_id)
);

CREATE TABLE IF NOT EXISTS canteen_menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  menu_id UUID NOT NULL REFERENCES canteen_menus(id) ON DELETE CASCADE,
  food_item_id UUID NOT NULL REFERENCES canteen_food_items(id) ON DELETE RESTRICT,
  price NUMERIC(12, 2) NOT NULL,
  available_qty INT NOT NULL DEFAULT 50,
  sold_qty INT NOT NULL DEFAULT 0,
  is_sold_out BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (menu_id, food_item_id)
);

CREATE TABLE IF NOT EXISTS canteen_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  member_number VARCHAR(50) NOT NULL,
  member_type VARCHAR(25) NOT NULL DEFAULT 'STUDENT',
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  full_name VARCHAR(160) NOT NULL,
  qr_token VARCHAR(120) NOT NULL,
  qr_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  allergies JSONB NOT NULL DEFAULT '[]'::jsonb,
  dietary_restrictions TEXT,
  wallet_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, member_number),
  UNIQUE (school_id, qr_token)
);

CREATE TABLE IF NOT EXISTS canteen_wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES canteen_members(id) ON DELETE RESTRICT,
  tx_type VARCHAR(25) NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  balance_after NUMERIC(12, 2) NOT NULL,
  reference_note TEXT,
  idempotency_key VARCHAR(120),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteen_meal_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  plan_name VARCHAR(150) NOT NULL,
  plan_type VARCHAR(30) NOT NULL DEFAULT 'MONTHLY',
  meal_periods JSONB NOT NULL DEFAULT '["LUNCH"]'::jsonb,
  price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  daily_allowance INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteen_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES canteen_members(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES canteen_meal_plans(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  price_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteen_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  seq_type VARCHAR(40) NOT NULL,
  year_num INT NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  UNIQUE (school_id, seq_type, year_num)
);

CREATE TABLE IF NOT EXISTS canteen_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  order_number VARCHAR(50) NOT NULL,
  member_id UUID NOT NULL REFERENCES canteen_members(id) ON DELETE RESTRICT,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  meal_period VARCHAR(30) NOT NULL DEFAULT 'LUNCH',
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_mode VARCHAR(30) NOT NULL DEFAULT 'CASH',
  payment_status VARCHAR(25) NOT NULL DEFAULT 'PAID',
  status VARCHAR(25) NOT NULL DEFAULT 'PLACED',
  remarks TEXT,
  idempotency_key VARCHAR(120),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, order_number)
);

CREATE INDEX IF NOT EXISTS idx_canteen_orders_date ON canteen_orders(school_id, order_date, status);

CREATE TABLE IF NOT EXISTS canteen_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES canteen_orders(id) ON DELETE CASCADE,
  food_item_id UUID NOT NULL REFERENCES canteen_food_items(id) ON DELETE RESTRICT,
  item_name_snapshot VARCHAR(160) NOT NULL,
  unit_price NUMERIC(12, 2) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  line_total NUMERIC(12, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS canteen_meal_consumptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES canteen_members(id) ON DELETE RESTRICT,
  subscription_id UUID REFERENCES canteen_subscriptions(id) ON DELETE SET NULL,
  order_id UUID REFERENCES canteen_orders(id) ON DELETE SET NULL,
  meal_date DATE NOT NULL DEFAULT CURRENT_DATE,
  meal_period VARCHAR(30) NOT NULL DEFAULT 'LUNCH',
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, member_id, meal_date, meal_period)
);

CREATE TABLE IF NOT EXISTS canteen_wastage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  ingredient_id UUID REFERENCES canteen_ingredients(id) ON DELETE SET NULL,
  food_item_id UUID REFERENCES canteen_food_items(id) ON DELETE SET NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'UNSOLD_FOOD',
  quantity NUMERIC(12, 3) NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'KG',
  estimated_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  wastage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT,
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteen_food_safety_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  check_type VARCHAR(40) NOT NULL DEFAULT 'HYGIENE',
  check_date DATE NOT NULL DEFAULT CURRENT_DATE,
  temperature_c NUMERIC(5, 2),
  status VARCHAR(25) NOT NULL DEFAULT 'PASSED',
  notes TEXT,
  checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS canteen_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES canteen_orders(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PROCESSED',
  processed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================
-- COMPLAINTS & GRIEVANCE MANAGEMENT (PROMPT 26)
-- ==========================================

CREATE TABLE IF NOT EXISTS complaint_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  default_department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  default_priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  sla_ack_hours INT NOT NULL DEFAULT 24,
  sla_resolve_hours INT NOT NULL DEFAULT 168,
  requires_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  attachments_mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS complaint_sla_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  priority VARCHAR(20) NOT NULL,
  acknowledge_hours INT NOT NULL DEFAULT 24,
  resolve_hours INT NOT NULL DEFAULT 168,
  business_hours_only BOOLEAN NOT NULL DEFAULT TRUE,
  escalation_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, priority)
);

CREATE TABLE IF NOT EXISTS complaint_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  year_num INT NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  UNIQUE (school_id, year_num)
);

CREATE TABLE IF NOT EXISTS complaint_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  reference_number VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  category_id UUID REFERENCES complaint_categories(id) ON DELETE SET NULL,
  complaint_type VARCHAR(40) NOT NULL DEFAULT 'GENERAL',
  description TEXT NOT NULL,
  priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  incident_date DATE,
  incident_location VARCHAR(160),
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  reporter_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reporter_name VARCHAR(160),
  assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  accused_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  sla_ack_due_at TIMESTAMPTZ,
  sla_resolve_due_at TIMESTAMPTZ,
  sla_paused BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, reference_number)
);

CREATE INDEX IF NOT EXISTS idx_complaint_cases_school_status ON complaint_cases(school_id, status, priority, created_at DESC);

CREATE TABLE IF NOT EXISTS complaint_anonymous_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES complaint_cases(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES complaint_cases(id) ON DELETE CASCADE,
  previous_status VARCHAR(30),
  new_status VARCHAR(30) NOT NULL,
  reason TEXT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES complaint_cases(id) ON DELETE CASCADE,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES complaint_cases(id) ON DELETE CASCADE,
  sender_type VARCHAR(25) NOT NULL DEFAULT 'STAFF',
  sender_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_internal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES complaint_cases(id) ON DELETE CASCADE,
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_resolutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES complaint_cases(id) ON DELETE CASCADE,
  resolution_summary TEXT NOT NULL,
  action_taken TEXT,
  outcome VARCHAR(60) DEFAULT 'RESOLVED',
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL UNIQUE REFERENCES complaint_cases(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  is_resolved_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  comments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================
-- NOTIFICATIONS & COMMUNICATION (PROMPT 27)
-- ==========================================

CREATE TABLE IF NOT EXISTS notification_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  default_priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  allowed_channels JSONB NOT NULL DEFAULT '["IN_APP","PUSH","EMAIL"]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  category_id UUID REFERENCES notification_categories(id) ON DELETE SET NULL,
  channel VARCHAR(25) NOT NULL DEFAULT 'IN_APP',
  language VARCHAR(10) NOT NULL DEFAULT 'en',
  subject VARCHAR(255),
  body TEXT NOT NULL,
  variables JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name, channel, language)
);

CREATE TABLE IF NOT EXISTS notification_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  category_id UUID REFERENCES notification_categories(id) ON DELETE SET NULL,
  priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  target_audience VARCHAR(40) NOT NULL DEFAULT 'ENTIRE_SCHOOL',
  channels JSONB NOT NULL DEFAULT '["IN_APP"]'::jsonb,
  status VARCHAR(25) NOT NULL DEFAULT 'DRAFT',
  approval_status VARCHAR(25) NOT NULL DEFAULT 'APPROVED',
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  category_id UUID REFERENCES notification_categories(id) ON DELETE SET NULL,
  priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  target_audience VARCHAR(40) NOT NULL DEFAULT 'ENTIRE_SCHOOL',
  channels JSONB NOT NULL DEFAULT '["IN_APP"]'::jsonb,
  status VARCHAR(25) NOT NULL DEFAULT 'DRAFT',
  scheduled_at TIMESTAMPTZ,
  requires_acknowledgement BOOLEAN NOT NULL DEFAULT FALSE,
  is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
  total_recipients INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES notification_campaigns(id) ON DELETE SET NULL,
  announcement_id UUID REFERENCES notification_announcements(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  channel VARCHAR(25) NOT NULL DEFAULT 'IN_APP',
  priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  status VARCHAR(25) NOT NULL DEFAULT 'QUEUED',
  provider_ref VARCHAR(160),
  error_message TEXT,
  retry_count INT NOT NULL DEFAULT 0,
  idempotency_key VARCHAR(160),
  read_at TIMESTAMPTZ,
  acknowledged_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_notif_deliv_user ON notification_deliveries(school_id, user_id, channel, read_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_deliv_status ON notification_deliveries(school_id, status, channel);

CREATE TABLE IF NOT EXISTS notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sms_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  preferred_language VARCHAR(10) NOT NULL DEFAULT 'en',
  quiet_hours_start VARCHAR(10),
  quiet_hours_end VARCHAR(10),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, user_id)
);

CREATE TABLE IF NOT EXISTS notification_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform VARCHAR(20) NOT NULL DEFAULT 'ANDROID',
  push_token VARCHAR(255) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, push_token)
);

-- ==========================================
-- HR, PAYROLL & LEAVE MANAGEMENT (PROMPT 29)
-- ==========================================

CREATE TABLE IF NOT EXISTS hr_employee_extensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
  bank_name VARCHAR(120),
  bank_account_masked VARCHAR(40),
  bank_ifsc VARCHAR(20),
  pan_number VARCHAR(20),
  uan_number VARCHAR(30),
  esi_number VARCHAR(30),
  probation_end_date DATE,
  notice_period_days INT NOT NULL DEFAULT 30,
  work_location VARCHAR(120),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_employee_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(25) NOT NULL DEFAULT 'PRESENT',
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  correction_status VARCHAR(25),
  correction_reason TEXT,
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS hr_leave_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_paid BOOLEAN NOT NULL DEFAULT TRUE,
  annual_entitlement NUMERIC(6, 2) NOT NULL DEFAULT 12,
  max_consecutive_days INT,
  allow_half_day BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS hr_leave_balance_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES hr_leave_types(id) ON DELETE RESTRICT,
  entry_type VARCHAR(25) NOT NULL,
  days_delta NUMERIC(6, 2) NOT NULL,
  balance_after NUMERIC(6, 2) NOT NULL,
  reference_note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_leave_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES hr_leave_types(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days NUMERIC(6, 2) NOT NULL,
  is_half_day BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING',
  approver_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decision_reason TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_salary_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  basic_pay NUMERIC(12, 2) NOT NULL DEFAULT 0,
  hra NUMERIC(12, 2) NOT NULL DEFAULT 0,
  da NUMERIC(12, 2) NOT NULL DEFAULT 0,
  allowances NUMERIC(12, 2) NOT NULL DEFAULT 0,
  pf_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
  esi_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
  pt_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tds_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_employee_salary_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  salary_structure_id UUID NOT NULL REFERENCES hr_salary_structures(id) ON DELETE RESTRICT,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_payroll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  period_month VARCHAR(7) NOT NULL,
  working_days INT NOT NULL DEFAULT 26,
  status VARCHAR(25) NOT NULL DEFAULT 'DRAFT',
  total_gross NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_deductions NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_net NUMERIC(14, 2) NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, period_month)
);

CREATE TABLE IF NOT EXISTS hr_payroll_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  payroll_run_id UUID NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  working_days INT NOT NULL DEFAULT 26,
  paid_days NUMERIC(6, 2) NOT NULL DEFAULT 26,
  unpaid_leave_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  gross_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
  net_payable NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_status VARCHAR(25) NOT NULL DEFAULT 'PENDING',
  payment_mode VARCHAR(30),
  payment_ref VARCHAR(100),
  paid_at TIMESTAMPTZ,
  calculation_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (payroll_run_id, employee_id)
);

CREATE TABLE IF NOT EXISTS hr_loans_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  record_type VARCHAR(20) NOT NULL DEFAULT 'ADVANCE',
  principal_amount NUMERIC(12, 2) NOT NULL,
  monthly_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
  outstanding_balance NUMERIC(12, 2) NOT NULL,
  reason TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_employee_exits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  resignation_date DATE NOT NULL DEFAULT CURRENT_DATE,
  last_working_day DATE,
  notice_period_days INT NOT NULL DEFAULT 30,
  settlement_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  remarks TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'SUBMITTED',
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

async function migrate() {
  await pool.query(SCHEMA_SQL);
  console.log('Database schema migrated successfully.');
}

if (require.main === module) {
  migrate()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrate;
