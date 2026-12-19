# PROJECT MASTER BLUEPRINT — APNA-SCHOOL

**Project Name:** Apna-School  
**Project Type:** Multi-Tenant SaaS School Management Ecosystem  
**Platforms:** Android, iOS & Web Application (One Codebase via React Native + Expo)  
**Development Approach:** Full-stack development (Frontend + Backend simultaneously, screen by screen).

> **Living Document Rule:** After every user instruction, append a concise conclusion in the **Decision Log & Instruction Conclusions** section at the bottom of this file so the project never drifts from the roadmap.

---

## 1. Core Vision & Ecosystem
Build an enterprise-grade, multi-school School Management SaaS platform (**Apna-School**) connecting:
1. **Platform Super Admin** — Apna-School company management (schools, approvals, subscriptions, pricing, modules, offers, ads, analytics, support).
2. **School Management** — School Super Admin & dynamic custom roles (`Admin`, `Principal`, `Teacher`, `Accountant`, `HR`, `Librarian`, `Transport`, `Canteen`, etc.) with module/screen/action/data-scope permissions.
3. **Parent & Student Ecosystem** — Parent & student portals (multiple children, attendance, homework/classwork even when absent, results, rankings with privacy controls, fees, leave, notifications, transport, library, canteen).

Every school has:
- Independent tenant identity (`schoolId`, subdomain/slug like `st-soldier.apnaschool.com` or `apnaschool.com/st-soldier`, future custom domain support).
- Strict tenant data isolation (never trust client-supplied `schoolId` without verifying authenticated membership).
- White-label branding: School Logo, School Name, **Dynamic Brand Colors (Centralized Theme Engine)**, Contact Details, Address, Website, Academic Session.

---

## 2. Technology Stack & Architecture
- **Frontend (Android, iOS, Web):** React Native + Expo + TypeScript + Expo Web (`react-native-web`).
- **Centralized Theme Engine:** Single `ThemeContext` + `theme` tokens controlling all buttons, headers, fonts, cards, backgrounds, and status colors across the entire app, with per-school DB overrides editable by School Super Admin.
- **Backend:** Node.js + Express + PostgreSQL + JWT + Zod validation (REST APIs).
- **Target Evolution:** Modular feature-based structure; Prisma ORM, Refresh Tokens, Swagger/OpenAPI, Cloudinary, FCM, and monorepo expansion as we progress through phases.
- **Testing Deployment:** Vercel for both `frontend` (Expo Web static export) and `backend` (Express serverless function).

---

## 3. School Management Modules (Roadmap)
- **A. Dashboard** (role & permission-driven widgets)
- **B. School Setup** (Profile, Sessions, Classes, Sections, Subjects, Departments, Rooms, Calendar, Holidays)
- **C. Student Management** (Registration, Admission, Profiles, ID Cards, Promotion, Transfer, Withdrawal)
- **D. Parent Management** (Profiles, Multiple Children Linking, Communication, Complaints)
- **E. Teacher & Staff Management** (Profiles, ID Cards, Departments, Attendance, Leaves, Salary)
- **F. HR Management** (Hiring, Onboarding, Leave Workflow, Payroll, Salary Slips)
- **G. Attendance Management** (Student/Teacher/Staff daily attendance, alerts, reports)
- **H. Academic Management** (Syllabus, Chapters, Topics, Completion %, Homework, Classwork, Notes)
- **I. Examination & Results** (Exams, Schedule, Marks, Grades, Report Cards, Configurable Rankings)
- **J. Timetable Management** (Class/Teacher/Room schedules, Substitutes)
- **K. Fees & Accounts** (Fee structures, Receipts, Ledgers, Discounts, Late Fees, Income/Expense)
- **L. Library Management** (Books, ISBN, Issue/Return, Fines)
- **M. Transport Management** (Vehicles, Drivers, Routes, Stops, GPS future)
- **N. Canteen & Food Management** (Menus, Meal Plans, Orders, Allergies)
- **O. News, Events & Activities** (News, Circulars, Gallery, Competitions)
- **P. Complaints & Support** (Parent/Student/Staff tickets & resolution)
- **Q. Leave Management** (Student/Parent/Staff leave workflow)
- **R. Notifications & Communication** (Push, In-App, Email, SMS, targeted delivery & audit)
- **Subscription & Module Entitlements** (Monthly/Annual billing, Small/Medium/Large plans, module-wise gating in both backend & frontend)

---

## 4. Development Phases & Strict Rules
- **Phase 0:** Foundation, Architecture, Centralized Theme, Vercel Testing Setup
- **Phase 1:** Authentication & School Entry (Mobile number + User Type selection for testing + OTP screen with dev OTP visible + JWT + Refresh Token + Tenant Context)
- **Phase 2:** School Super Admin (Onboarding, Profile, Logo, Branding/Theme, Academic Setup, Dashboard, Dynamic Roles & Permissions, Staff)
- **Phase 3:** School Core Modules (Students, Parents, Classes, Sections, Attendance, Timetable, Homework, Syllabus, Exams, Results)
- **Phase 4:** Administrative Departments (HR, Accounts, Fees, Library, Transport, Canteen, Complaints, Leaves, Notifications, News/Events)
- **Phase 5:** Parent & Student Ecosystem
- **Phase 6:** Platform Super Admin (Approvals, Subscriptions, Pricing, Offers, Ads, Analytics, Revenue, Support)
- **Phase 7:** Testing & Production Deployment

### Strict Rules
1. Work step-by-step, screen-by-screen (Frontend + Backend together).
2. Never skip a phase or generate the entire app in one go.
3. Always maintain centralized UI/UX theme consistency and mobile responsiveness.
4. Always enforce backend tenant isolation and RBAC/entitlement checks.
5. Never move to the next screen until the user explicitly says **NEXT**.

---

## 5. Decision Log & Instruction Conclusions

### Entry 1 — Initial Project Setup (2026-12-03)
- **Decision:** Created `frontend/` (React Native Expo TypeScript with Web support) and `backend/` (Node.js + Express + PostgreSQL + `.env`).
- **Implemented:** Multi-tenant PostgreSQL schema (`schools`, `roles`, `users`, `students`), JWT auth, School onboarding API, Dynamic School Role Builder API & UI, Staff/Parent management, and mobile-first responsive container (`MobileContainer`).

### Entry 2 — Master Blueprint, Centralized Dynamic Theme & Vercel Setup (2026-12-03)
- **Conclusion:**
  1. Documented the complete **Apna-School Master Blueprint** in `PROJECT_BLUEPRINT.md` with this running Decision Log.
  2. Centralized all app colors (primary/button, header, font/text, background, surface, border, status colors) into a single `ThemeContext` (`useTheme()`) backed by PostgreSQL (`schools.theme_config` JSONB) and an API (`PATCH /api/schools/theme`) so every school can customize its own brand colors from one master screen without code changes.
  3. Configured **Vercel** deployment for both `backend/` (`api/index.js` + `vercel.json`) and `frontend/` (`vercel.json` + `expo export --platform web`) for cloud testing.

### Entry 3 — Prompt 01: Permanent SaaS UI/UX Design System & Foundation (2026-12-03)
- **Conclusion:**
  1. Established the permanent Apple iOS-inspired enterprise SaaS Design System in `frontend/src/theme/tokens.ts` using **Inter** typography (`@expo-google-fonts/inter`), **Lucide** outline icons (`lucide-react-native`), soft shadows, 16px card radius, and the exact color palette (`#2563EB`, `#172554`, `#F5F6FA`, `#FFFFFF`, `#111827`, `#6B7280`, `#E5E7EB`, `#16A34A`, `#F59E0B`, `#EF4444`, `#7C3AED`, `#0EA5E9`).
  2. Built reusable UI component library in `frontend/src/components/ui/`: `Card`, `StatCard`, `Button`, `Input`, `Badge`, `Avatar`, `EmptyState`, `Skeleton`, `ModalDialog`, `ToastProvider`, and responsive `DataTable` (table on desktop/tablet, cards on mobile).
  3. Built responsive `AppShell` (`frontend/src/components/layout/AppShell.tsx`) with collapsible Desktop/Tablet Sidebar + Topbar + Breadcrumb + White-label School Branding, and Mobile Bottom Navigation.

### Entry 4 — Responsive Desktop SaaS vs Mobile Auth View (2026-12-03)
- **Conclusion:** Updated `App.tsx` and `LoginScreen.tsx` so Mobile renders a single-column mobile view while Desktop/Tablet renders a full-screen SaaS Web split-screen layout (left branded hero panel + right centered auth card) with zero narrow-column wrapping on desktop browsers.

### Entry 5 — Prompt 02: Monorepo, Prisma ORM, Shared Packages, Swagger & Frontend Stack Alignment (2026-12-04)
- **Conclusion:**
  1. Initialized **npm workspaces** monorepo at root (`package.json`, `tsconfig.base.json`, `.env.example`, `README.md`, `docs/`) preserving unified `frontend/` (Android, iOS & Web) and `backend/`.
  2. Added `packages/`: `@apna-school/shared-types`, `@apna-school/shared-constants`, `@apna-school/shared-utils`, `@apna-school/shared-validation`, and `@apna-school/ui-tokens`.
  3. Created **Prisma** foundation schema (`prisma/schema.prisma`) with all 13 core models (`PlatformUser`, `School`, `SchoolDomain`, `SchoolUser`, `Role`, `Permission`, `RolePermission`, `UserRole`, `Module`, `SubscriptionPlan`, `PlanModule`, `SchoolSubscription`, `AuditLog`) + `prisma/seed.ts`.
  4. Upgraded `backend/` to **TypeScript** (`app.ts`, `server.ts`, `tsconfig.json`) with **Swagger/OpenAPI** (`/api/v1/docs`), versioned `/api/v1/health`, `morgan` logging, `resolveTenant` isolation middleware, and graceful shutdown.
  5. Added **TanStack Query**, **Zustand** (`useAppStore`), **React Hook Form**, and **Zod** to `frontend/`.

### Entry 6 — Real Mobile + OTP Registration, Persistent JWT & Route Guard (2026-12-04)
- **Conclusion:**
  1. Fixed Vercel API URL normalization in `frontend/src/services/api.ts` so `EXPO_PUBLIC_API_URL` without `/api` automatically resolves to `/api/v1`.
  2. Added `otp_verifications` table + `ensureDatabaseReady()` auto-bootstrap + `POST /api/v1/auth/send-otp` & `POST /api/v1/auth/verify-otp` (displays testing OTP on screen, registers new users in PostgreSQL, issues 30-day JWT).
  3. Implemented Mobile + OTP Login/Registration UI with **Thanks Popup** (`ModalDialog`), persistent JWT verification on every refresh (`GET /api/v1/auth/me`), and strict route guard blocking all URLs when unauthenticated.

### Entry 7 — Dedicated Register Tab & Auto-Push Workflow Rule (2026-12-04)
- **Conclusion:**
  1. Added a dedicated **Register** tab and **"Don't have an account? Register here →"** link right on the 1st page (`LoginScreen.tsx`).
  2. **Permanent Workflow Rule:** Automatically commit and push every verified change to `origin main` (`https://github.com/manjituidesigner/apna-school.git`) so Vercel stays in sync without waiting for a separate prompt.

### Entry 8 — Prompt 03: Screen 01 Modern Login, 5 User Types, Hashed OTP & Refresh Tokens (2026-12-04)
- **Conclusion:**
  1. Added `AuthChallenge` and `RefreshToken` models to `prisma/schema.prisma`, plus `STUDENT` user type and 5th test account (`student@demo.com`) in `seed.js`.
  2. Upgraded `auth.routes.js` with SHA-256 hashed OTPs, attempt limits (5), 30s resend cooldown, `POST /request-otp`, `POST /resend-otp`, `POST /refresh-token`, and `POST /logout`, while preserving the working OTP login & registration flow.
  3. Updated `LoginScreen.tsx` with **"Welcome to Apna-School"**, 5 selectable user categories with Lucide icons (`ShieldCheck`, `School`, `BriefcaseBusiness`, `Users`, `GraduationCap`), `+91` country badge, 30s resend countdown, and footer.

### Entry 9 — Prompt 04: Screen 02 School Super Admin Dashboard (2026-12-04)
- **Conclusion:**
  1. Added foundational dashboard tables (`academic_sessions`, `classes`, `attendance_records`, `fee_payments`, `school_events`, `leave_requests`, `activity_logs`) in `migrate.js` + Prisma models.
  2. Built `backend/src/routes/dashboard.routes.js` (`/api/v1/school/dashboard/*`: `overview`, `attendance`, `student-distribution`, `fee-summary`, `activities`, `upcoming-events`, `pending-approvals`, `quick-actions`) with strict tenant isolation (`req.user.school_id`) and real PostgreSQL queries (0/empty when no data).
  3. Upgraded `AppShell.tsx` (expandable sidebar groups, academic session badge, mobile slide-out drawer, white-label school branding) and `DashboardScreen.tsx` (TanStack Query, 8 real KPIs, Attendance, Distribution, Fee Summary, Quick Actions, Activities, Events, Approvals, Loading/Empty/Error states).

### Entry 10 — Prompt 05: Screen 03 School Profile & Branding Management (2026-12-04)
- **Conclusion:**
  1. Extended `schools`, `school_contacts`, `school_addresses`, `school_academic_settings`, and `school_domains` in `migrate.js` + `prisma/schema.prisma`.
  2. Built `backend/src/routes/schoolProfile.routes.js` (`/api/v1/school/profile`, `/profile/logo`, `/profile/branding`, `/profile/contact`, `/profile/address`, `/profile/academic-settings`, `/profile/preview`, `/domains`, `/domains/slug/check`, `/domains/slug`) with strict tenant isolation.
  3. Built 7-tab `SchoolProfileScreen.tsx` (General, Branding/Logo/Hex Colors, Contact, India Address, Academic Settings, Domain/Slug, Live Brand Preview) synced with `ThemeContext`.

### Entry 11 — Prompt 06: Screen 04 Academic Session Management (2026-12-04)
- **Conclusion:**
  1. Extended `academic_sessions` with `code`, `status` (`DRAFT|UPCOMING|ACTIVE|COMPLETED|ARCHIVED`), `admission_start_date`, `admission_end_date`, `description`, and a partial unique index enforcing one `ACTIVE` session per school.
  2. Built `backend/src/routes/academicSessions.routes.js` (`/api/v1/school/academic-sessions/*`) with date/overlap validation, transaction-safe activation (`PATCH /:id/activate`), archive, summary, and audit logging.
  3. Built `AcademicSessionsScreen.tsx` (4 real KPIs, Search/Status filters, responsive `DataTable`, Create/Edit modal with auto-suggested session name, Set Active confirmation dialog, and Session Details + Timeline) and wired into `AppShell` & `App.tsx`.

### Entry 12 — Prompt 07: Screen 05 Classes & Sections Management (2026-12-04)
- **Conclusion:**
  1. Extended `classes` (`code`, `display_order`, `educational_level`, `default_capacity`, `status`) and added `class_sections` & `class_teacher_assignments` in `migrate.js` + `prisma/schema.prisma`.
  2. Built `backend/src/routes/classes.routes.js` covering all Class, Section, Bulk Section Creation, Bulk Status, and Class Teacher Assignment endpoints with transaction safety and tenant isolation.
  3. Built `ClassesSectionsScreen.tsx` (6 real KPIs, Level filters, Visual Class Cards with Capacity Progress Bars, Class/Section Modals, Bulk Section Modal, Teacher Assignment Search, and 4-tab Section Details) and wired into `AppShell` & `App.tsx`.

### Entry 13 — Prompt 08: Screen 06 Subject Management & Teacher Allocation (2026-12-04)
- **Conclusion:**
  1. Added `subjects`, `class_subjects`, and `subject_teacher_assignments` in `migrate.js` + `prisma/schema.prisma` (`Subject`, `ClassSubject`, `SubjectTeacherAssignment`).
  2. Built `backend/src/routes/subjects.routes.js` (`/api/v1/school/subjects/*`, `/classes/:classId/subjects`, `/class-subjects/:id`, `/subjects/bulk-allocation`, `/subjects/:id/teachers`, `/subject-teacher-assignments/:id`).
  3. Built `SubjectsScreen.tsx` (6 real KPIs, Category/Type filters, responsive `DataTable`, Create/Edit Subject modal, Bulk Class Allocation modal, 4-tab Subject Details & Teacher Assignment) and wired into `AppShell` & `App.tsx`.

### Entry 14 — Prompt 09: Screen 07 Department Management & Organization Structure (2026-12-04)
- **Conclusion:**
  1. Added `departments`, `department_employees`, `department_head_assignments`, and `department_responsibilities` in `migrate.js` + `prisma/schema.prisma`.
  2. Built `backend/src/routes/departments.routes.js` (`/api/v1/school/departments/*` including `summary`, `organization-tree`, `head`, `employees`, `responsibilities`, `history`) with circular hierarchy prevention and tenant isolation.
  3. Built `DepartmentsScreen.tsx` (6 real KPIs, Directory & Organization Tree views, Quick Templates, Create/Edit modal, 5-tab Department Details for Employees, Head Assignment, Responsibilities & History) and wired into `AppShell` & `App.tsx`.

### Entry 15 — Prompt 10: Screen 08 Employee & Staff Management (2026-12-04)
- **Conclusion:**
  1. Added `designations`, `employees`, `employee_documents`, and `employee_history` in `migrate.js` + `prisma/schema.prisma` (`EmployeeDesignation`, `Employee`, `EmployeeDocument`, `EmployeeEmploymentHistory`).
  2. Built `backend/src/routes/employees.routes.js` (`/api/v1/school/employees/*`, `summary`, `available-managers`, `export`, `import`, `documents`, `history`, `departments`) with auto-generated `EMP-XXXX` codes and tenant isolation.
  3. Built `EmployeesScreen.tsx` (8 real KPIs, Table/Grid views, Category/Search filters, 6-Step Multi-Step Employee Registration Wizard, 6-Tab Employee Profile Modal, Bulk CSV Import) and wired into `AppShell` & `App.tsx`.

### Entry 16 — Prompt 11: Screen 09 Designation & Job Titles Management (2026-12-06)
- **Conclusion:**
  1. Added `designation_grades`, extended `designations` (`department_id`, `grade_id`, `reporting_designation_id`, `is_teaching`, `responsibilities`, `status`), and `employee_designation_history` in `migrate.js` + `prisma/schema.prisma`.
  2. Built `backend/src/routes/designations.routes.js` (`/api/v1/school/designations/*`, `summary`, `hierarchy`, `employees`, `history`, `designation-grades`, and `PUT /employees/:employeeId/designation`) with transaction-safe history tracking and tenant isolation.
  3. Built `DesignationsScreen.tsx` (6 real KPIs, Directory & Reporting Hierarchy views, Quick Templates, Grades Manager, Create/Edit Modal, and 3-tab Designation Details + Employee Mapping) and wired into `AppShell` & `App.tsx`.
- **Current Phase:** **Phase 3 — Screen 09 (Designations & Job Titles)** Complete & Synced. Ready for **NEXT** (School Calendar & Holidays Management).

### Entry 17 — Prompt 12: Screen 10 School Calendar & Holidays Management (2026-12-06)
- **Conclusion:**
  1. Added `school_holidays`, `school_holiday_classes`, `school_holiday_departments`, `school_working_days`, `special_working_days`, `school_vacations`, and `school_timings` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Built `backend/src/routes/calendar.routes.js` (`/api/v1/school/calendar/*`, `/holidays/*`, `/working-days`, `/special-working-days/*`, `/vacations/*`) with overlap detection warning, transaction safety, and strict `school_id` tenant isolation.
  3. Built `CalendarScreen.tsx` (6 real KPIs, Month/Week/Year views, Selected Date Agenda, Holiday Directory with Indian templates + CSV import/export + duplicate/archive/delete, Working Days policy, Special Working Days, Vacations, and School Timings) and wired into `AppShell` & `App.tsx`.
- **Current Phase:** **Phase 3 — Screen 10 (School Calendar & Holidays)** Complete & Synced. Ready for **NEXT** (School Settings & Configuration).

### Entry 18 — Prompt 13: Screen 11 School Settings & Configuration + Global Modal Mobile Scroll Fix (2026-12-06)
- **Conclusion:**
  1. Fixed `ModalDialog.tsx` globally with `SafeAreaView`, `paddingVertical` top/bottom margins, `maxHeight: '90%'`, and internal `ScrollView` so all popups scroll cleanly on mobile devices.
  2. Added 10 relational settings & audit tables (`school_settings`, `school_localization_settings`, `school_academic_preferences`, `school_attendance_settings`, `school_notification_settings`, `school_security_settings`, `school_privacy_settings`, `school_workflow_settings`, `school_system_preferences`, `school_setting_history`) in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  3. Built `backend/src/routes/settings.routes.js` (`/api/v1/school/settings`, section `PUT` endpoints, `POST /settings/export-request`, `POST /settings/reset`, `GET /settings/audit-history`) enforcing platform security bounds, RBAC, tenant isolation, and transactional audit logging.
  4. Built `frontend/src/utils/localization.ts` (centralized EN/HI/PA translations, currency/number/date/timezone formatters, per-user language preference) and `SchoolSettingsScreen.tsx` (12-section desktop sidebar / mobile horizontal nav, Overview completion tracker, all settings forms, unsaved changes banner, Reset confirmation, Audit History), wired into `App.tsx` (`setup` tab).
- **Current Phase:** **Phase 3 — Screen 11 (School Settings & Configuration)** Complete & Synced. Ready for **NEXT** (Student Admission & Registration).

### Entry 19 — Prompt 14: Student Admission & Registration Module (2026-12-06)
- **Conclusion:**
  1. Extended `students` and added `guardians`, `student_guardians`, `student_enrollments`, `admission_campaigns`, `admission_campaign_classes`, `admission_sequences`, `admission_applications`, `admission_applicants`, `admission_guardians`, `admission_application_addresses`, `admission_previous_schools`, `admission_documents`, `admission_review_notes`, `admission_status_history` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 16 granular `admissions.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/utils/admissionHelpers.js` (concurrency-safe `admission_sequences`, state machine transitions, MIME/size/extension doc validator, `FOR UPDATE` class capacity checker), `backend/src/routes/admissions.routes.js`, and rate-limited `backend/src/routes/admissionsPublic.routes.js`.
  4. Built `AdmissionsScreen.tsx` (7 real KPIs, Overview, Campaigns, Applications Directory + Detail/Review Modal + Document Verification + Atomic Idempotent Enrollment + Guardian Invite, Seat Capacity, Public Portal Link) and wired into `AppShell.tsx` & `App.tsx`.
- **Current Phase:** **Phase 4 — Student Admission & Registration** Complete & Synced. Ready for **NEXT**.

### Entry 20 — Prompt 15: Student Directory & Student Profile Management (2026-12-06)
- **Conclusion:**
  1. Extended `students`, `student_guardians`, `student_enrollments` and added `student_addresses`, `student_documents`, `student_status_history`, `student_profile_history`, `student_import_jobs`, `student_import_rows` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 13 granular `students.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/routes/students.routes.js` (`/api/v1/school/students/*`, dashboard, directory search/filter/pagination, multi-step create, profile update with audit diff, status transitions with history, guardian linking, document validation/upload/delete, CSV import preview/execute, and audited CSV export).
  4. Built `StudentsScreen.tsx` (7 real KPIs, Directory table/mobile cards, 5-step Add Student wizard, 6-tab Student Profile modal, Class Distribution, and Bulk CSV Import) and wired into `App.tsx` (`students` tab).
- **Current Phase:** **Phase 4 — Student Directory & Profile Management** Complete & Synced. Ready for **NEXT**.

### Entry 21 — Prompt 16: Parent & Guardian Management Module (2026-12-06)
- **Conclusion:**
  1. Extended `guardians` and `student_guardians` and added `guardian_addresses`, `guardian_invitations` (SHA-256 hashed single-use tokens), `guardian_communication_preferences`, `guardian_relationship_history`, `guardian_account_history`, and `authorized_pickups` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 16 granular `guardians.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/routes/guardians.routes.js` (`/api/v1/school/guardians/*` dashboard, directory, profile, multi-student relationships with history, hashed invitations + resend/revoke, account suspend/reactivate, communication preferences, authorized pickups with auto-expiry, and CSV export).
  4. Built `GuardiansScreen.tsx` and wired into `AppShell.tsx` & `App.tsx` (`parents` tab).
- **Current Phase:** **Phase 4 — Parent & Guardian Management** Complete & Synced. Ready for **NEXT**.

### Entry 22 — Prompt 17: Teacher & Staff Portal / Employee Workspace (2026-12-06)
- **Conclusion:**
  1. Added `employee_tasks`, `employee_task_assignments`, `employee_task_attachments`, `employee_task_history`, `employee_announcement_reads`, and `employee_workspace_preferences` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 16 granular `employee.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/routes/employeeWorkspace.routes.js` (`/api/v1/employee/*` role-adaptive dashboard, dynamic navigation, self-service profile & documents, assignment-scoped classes/subjects/students, timetable integration contract, tasks, department view, announcements with read tracking, workspace preferences) and `backend/src/routes/employeeTasks.routes.js` (`/api/v1/school/employee-tasks/*`).
  4. Built `EmployeeWorkspaceScreen.tsx` and wired `workspace` (`My Workspace`) into `AppShell.tsx` & `App.tsx`.
- **Current Phase:** **Phase 4 — Teacher & Staff Portal / Employee Workspace** Complete & Synced. Ready for **NEXT**.

### Entry 23 — Prompt 18: Complete School Timetable Management System (2026-12-06)
- **Conclusion:**
  1. Added `school_rooms`, `timetable_periods`, `timetable_templates`, `teacher_availability`, `timetables`, `timetable_entries`, `timetable_conflicts`, and `timetable_generation_jobs` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 20 granular `timetable.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/utils/timetableEngine.js` (period overlap check, centralized conflict detection engine, deterministic bounded constraint-based generator), `backend/src/routes/timetable.routes.js` (`/api/v1/school/timetable/*`), and updated `employeeWorkspace.routes.js` (`/employee/timetable` & `/employee/timetable/today`) to serve published teacher schedules.
  4. Built `TimetableScreen.tsx` and wired `timetable` into `AppShell.tsx` & `App.tsx`.
- **Current Phase:** **Phase 4 — Complete School Timetable Management** Complete & Synced. Ready for **NEXT**.

### Entry 24 — Prompt 19: Complete Student Attendance Management System (2026-12-06)
- **Conclusion:**
  1. Added `attendance_sessions`, `student_attendance`, `student_leave_requests`, `attendance_corrections`, `attendance_lock_history`, and `attendance_notification_logs` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 21 granular `attendance.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/utils/attendanceHelpers.js` (percentage formula, late grace calculation, holiday/weekly-off guard) and `backend/src/routes/attendance.routes.js` (`/api/v1/school/attendance/*` dashboard, daily/period marking with idempotency + non-duplicate guardian notifications, registers, leave requests, corrections, lock/unlock).
  4. Integrated attendance into `employeeWorkspace.routes.js` (`/employee/attendance/today`) and `StudentsScreen.tsx` (Student Profile `attendance` tab), built `AttendanceScreen.tsx`, and wired `attendance` into `AppShell.tsx` & `App.tsx`.
- **Current Phase:** **Phase 4 — Student Attendance Management** Complete & Synced. Ready for **NEXT**.

### Entry 25 — Prompt 20: Complete Homework & Classwork Management System (2026-12-06)
- **Conclusion:**
  1. Added `academic_assignments`, `assignment_targets`, `assignment_attachments`, `assignment_submissions`, `assignment_deadline_extensions`, `assignment_missed_work`, `assignment_activity_history`, and `assignment_notification_logs` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 21 granular `assignments.*`, `student.assignments.*`, and `guardian.child-assignments.view` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/routes/assignments.routes.js` (`/api/v1/school/assignments/*` dashboard, directory, targets, attachments, submissions with versioned resubmission, review/grading with max-marks validation, individual deadline extensions, attendance-based missed-work reconciliation excluding holidays, waivers, and class-wise reports).
  4. Built `HomeworkScreen.tsx` and wired `homework` (`Homework & Classwork`) into `AppShell.tsx` & `App.tsx`.
- **Current Phase:** **Phase 4 — Homework & Classwork Management** Complete & Synced. Ready for **NEXT**.

### Entry 26 — Prompt 21: Complete Examination & Assessment Management System (2026-12-06)
- **Conclusion:**
  1. Added `grading_schemes`, `examinations`, `examination_schedules`, `examination_documents`, `examination_marks`, `examination_marks_history`, `student_overall_results`, `re_evaluation_requests`, and `report_card_templates` in `migrate.js`, `bootstrap.js`, and `prisma/schema.prisma`.
  2. Added 25 granular `examinations.*` RBAC permissions in `backend/src/constants/permissions.js`.
  3. Built `backend/src/utils/examinationEngine.js` (configurable grade boundaries, Competition/Dense/None ranking, server-side result calculation with exempted/absent/passing rules) and `backend/src/routes/examinations.routes.js` (`/api/v1/school/examinations/*`).
  4. Built `ExaminationsScreen.tsx`, added `results` tab to `StudentsScreen.tsx` Student Profile (published results only), and wired `exams` into `AppShell.tsx` & `App.tsx`.
- **Current Phase:** **Phase 4 — Examination & Assessment Management** Complete & Synced. Ready for **NEXT**.

### 27. Fees & Accounts Management System (Prompt 22)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 16 multi-tenant fee tables: `fee_heads`, `late_fee_rules`, `fee_structures`, `fee_structure_items`, `student_fee_assignments`, `fee_sequences`, `fee_invoices`, `fee_invoice_items`, `cashier_sessions`, `fee_payment_transactions`, `fee_payment_allocations`, `fee_discounts`, `student_fee_concessions`, `fee_refunds`, `student_fee_ledger`, `fee_reminder_logs` (preserving legacy `fee_payments` sync for dashboard compatibility).
- **Integer-Paise Financial Engine (`backend/src/utils/feesEngine.js`):**
  - Strict integer-paise money arithmetic (`toPaise`, `fromPaise`), discount/concession calculators, grace-day & capped late-fee calculation, FIFO/targeted atomic payment allocation with overpayment credit, sequential receipt/invoice/refund number generation, and HMAC gateway signature verification.
- **APIs & RBAC (`backend/src/routes/fees.routes.js`, `backend/src/routes/parentFees.routes.js`, `backend/src/constants/permissions.js`):**
  - 28 granular `fees.*` RBAC permissions, School Fees API (`/api/v1/school/fees/*`) covering dashboard KPIs, heads, structures, bulk student assignment & invoicing, atomic payment collection with idempotency, student ledger, concession/refund request & approval workflows, and cashier shift open/close reconciliation; plus Parent Fee Summary API (`/api/v1/parent/fees/children/:studentId/summary`) verified against `student_guardians`.
- **Frontend (`frontend/src/screens/FeesScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive Fees & Accounts workspace with 8 real KPI cards, Overview, Heads & Structures, Invoices & Ledger, Collect & Receipts, Concessions & Refunds, Cashier Counter, and CSV export.
- **Current Phase:** **Phase 4 — Fees & Accounts Management** Complete & Synced. Ready for **NEXT**.

### 28. Library Management System (Prompt 23)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 16 multi-tenant library tables: `library_categories`, `library_authors`, `library_publishers`, `library_suppliers`, `library_books`, `library_book_copies`, `library_copy_status_history`, `library_members`, `library_policies`, `library_sequences`, `library_loans`, `library_loan_renewals`, `library_reservations`, `library_fines`, `library_acquisitions`, `library_acquisition_items`, `library_stock_audits`, `library_stock_audit_items`.
- **Library Engine (`backend/src/utils/libraryEngine.js`):**
  - Integer-paise fine arithmetic, holiday-aware due date calculation, grace-day & capped overdue fine calculation, borrowing limit & renewal eligibility checks, school-scoped barcode/QR payload generation, and atomic sequential numbering.
- **APIs & RBAC (`backend/src/routes/library.routes.js`, `backend/src/routes/parentLibrary.routes.js`, `backend/src/constants/permissions.js`):**
  - 30 granular `library.*` RBAC permissions, School Library API (`/api/v1/school/library/*`) covering dashboard KPIs, catalog & master directories, physical copy bulk generation & barcode lookup, student auto-sync & members, per-member-type borrowing policies, concurrency-safe issue (`FOR UPDATE`), idempotent return with reservation queue promotion, renewals, fine collection/waiver, acquisitions, and stock audits; plus Parent Library API (`/api/v1/parent/library/children/:studentId/summary`).
- **Frontend (`frontend/src/screens/LibraryScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive Library Management workspace with 10 real KPI cards, quick accession/barcode lookup bar, Overview, Catalog & Copies (with QR/Barcode label modal), Issue & Return, Members & Policies, Reservations & Fines, Audits & CSV Exports.
- **Current Phase:** **Phase 4 — Library Management System** Complete & Synced. Ready for **NEXT**.

### 29. Transport Management System (Prompt 24)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 14 normalized multi-tenant transport tables: `transport_vehicles`, `transport_vehicle_documents`, `transport_staff_profiles`, `transport_routes`, `transport_route_stops`, `student_transport_allocations`, `transport_sequences`, `transport_trips`, `transport_student_attendance`, `transport_vehicle_locations`, `transport_location_events`, `transport_maintenance_logs`, `transport_fuel_logs`, `transport_incidents`, `transport_settings`.
- **Transport Compliance & Validation Engine (`backend/src/utils/transportEngine.js`):**
  - Seating vs. permitted capacity validation, server-side vehicle document compliance checks (RC/Insurance/Fitness/PUC), driver license expiry & verification checks, vehicle allocation capacity guards, GPS coordinate validation, boarding-before-drop state transition enforcement, and odometer-verified mileage calculation.
- **APIs & RBAC (`backend/src/routes/transport.routes.js`, `backend/src/routes/parentTransport.routes.js`, `backend/src/constants/permissions.js`):**
  - 33 granular `transport.*` RBAC permissions, School Transport API (`/api/v1/school/transport/*`) covering dashboard KPIs, vehicles & document verification, drivers/conductors, routes & ordered stops, transactional student allocations, compliance-gated trips, idempotent boarding/drop attendance, GPS telemetry, maintenance, fuel, incidents, and settings; plus Parent Transport API (`/api/v1/parent/transport/:studentId/status`).
- **Frontend (`frontend/src/screens/TransportScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive Transport Management workspace with 8 live KPI cards, Overview, Vehicles & Docs, Routes & Stops, Staff & Allocations, Trips & Attendance, GPS/Maintenance/Incidents & CSV Exports.
- **Current Phase:** **Phase 4 — Transport Management System** Complete & Synced. Ready for **NEXT**.

### 30. Canteen & Food Management System (Prompt 25)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 19 normalized multi-tenant canteen tables: `canteen_profiles`, `canteen_counters`, `canteen_categories`, `canteen_food_items`, `canteen_ingredients`, `canteen_stock_movements`, `canteen_suppliers`, `canteen_purchases`, `canteen_menus`, `canteen_menu_items`, `canteen_members`, `canteen_wallet_transactions`, `canteen_meal_plans`, `canteen_subscriptions`, `canteen_sequences`, `canteen_orders`, `canteen_order_items`, `canteen_meal_consumptions`, `canteen_wastage_records`, `canteen_food_safety_checks`, `canteen_refunds`.
- **Canteen Engine (`backend/src/utils/canteenEngine.js`):**
  - Integer-paise order & wallet arithmetic, negative-stock guard, FEFO (First Expired, First Out) batch selection, allergen conflict & incomplete-data `REVIEW_REQUIRED` safety checks, revocable QR token generation & format validation, and atomic sequential numbering.
- **APIs & RBAC (`backend/src/routes/canteen.routes.js`, `backend/src/routes/parentCanteen.routes.js`, `backend/src/constants/permissions.js`):**
  - 31 granular `canteen.*` RBAC permissions, School Canteen API (`/api/v1/school/canteen/*`) covering dashboard KPIs, profiles/categories/food items, daily menu publishing, transactional inventory adjustments, member registration & wallet top-ups, meal plans & subscriptions, allergen-checked orders & kitchen display transitions, duplicate-safe QR meal verification, food safety checks & wastage; plus Parent Canteen API (`/api/v1/parent/canteen/menu`, `/children/:studentId/summary`).
- **Frontend (`frontend/src/screens/CanteenScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive Canteen & Food Management workspace with 10 real KPI cards, QR meal verification bar, Overview, Food & Menus, Orders & Kitchen, Members/Plans/QR, Inventory, Food Safety/Wastage & CSV Exports.
- **Current Phase:** **Phase 4 — Canteen & Food Management System** Complete & Synced. Ready for **NEXT**.

### 31. Complaints & Grievance Management System (Prompt 26)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 11 normalized multi-tenant complaint tables: `complaint_categories`, `complaint_sla_configs`, `complaint_sequences`, `complaint_cases`, `complaint_anonymous_tokens` (SHA-256 hash only), `complaint_status_history`, `complaint_assignments`, `complaint_messages`, `complaint_internal_notes`, `complaint_resolutions`, `complaint_feedback`.
- **Workflow, SLA & Security Engine (`backend/src/utils/complaintsEngine.js`):**
  - Server-enforced status transition state machine (`VALID_TRANSITIONS`), mandatory reason checks for `REJECTED` / `REOPENED` / `ESCALATED`, conflict-of-interest protection blocking accused users, confidential case visibility checks (`complaint.sensitive.view`), holiday-aware SLA due-date calculation, and SHA-256 anonymous token hashing.
- **APIs & RBAC (`backend/src/routes/complaints.routes.js`, `backend/src/routes/publicComplaints.routes.js`, `backend/src/routes/parentComplaints.routes.js`, `backend/src/constants/permissions.js`):**
  - 22 granular `complaint.*` RBAC permissions, School Complaints API (`/api/v1/school/complaints/*`) with strictly separated reporter messages and internal investigation notes, Public Anonymous Submission & Verification API (`/api/v1/public/complaints/*`), and Guardian-verified Parent Complaints API (`/api/v1/parent/complaints/*`).
- **Frontend (`frontend/src/screens/ComplaintsScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive Complaints & Grievance workspace with 8 real KPI cards, SLA compliance metrics, Overview, Complaint Directory, Case Details (with separate Reporter Messages & Internal Notes), Categories & SLA, Anonymous Tracker, and CSV Export.
- **Current Phase:** **Phase 4 — Complaints & Grievance Management System** Complete & Synced. Ready for **NEXT**.

### 32. Notifications & Communication Management System (Prompt 27)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 7 normalized multi-tenant notification tables: `notification_categories`, `notification_templates`, `notification_announcements`, `notification_campaigns`, `notification_deliveries` (with unique `idempotency_key`), `notification_preferences`, `notification_devices`.
- **Notification Engine (`backend/src/utils/notificationsEngine.js`):**
  - HTML-safe template rendering (`renderTemplate`), multilingual fallback (`en`/`hi`/`pa`), recipient deduplication, quiet-hours enforcement (bypassed only for critical alerts), exponential retry backoff, timing-safe HMAC webhook verification, sensitive lock-screen preview redaction, and channel adapter dispatch (`IN_APP`, `PUSH`, `EMAIL`, `SMS`).
- **APIs & RBAC (`backend/src/routes/notifications.routes.js`, `backend/src/constants/permissions.js`):**
  - 23 granular `notifications.*` and `announcements.*` RBAC permissions, User Notification Center API (`/api/v1/notifications/*`) for inbox, unread count, read/unread/archive/acknowledge, preferences, and device registration; plus School Admin Communication API (`/api/v1/school/notifications/*`) for dashboard KPIs, categories, multilingual templates, announcements, campaigns, and delivery retries.
- **Frontend (`frontend/src/screens/NotificationsScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive Notifications & Communication workspace with 8 real KPI cards, Inbox, Channel Analytics, Campaign Composer, Announcements, Multilingual Templates, Delivery Queue with Retry, User Preferences, and CSV Export.
- **Current Phase:** **Phase 4 — Notifications & Communication Management System** Complete & Synced. Ready for **NEXT**.

### 33. HR, Payroll & Leave Management System (Prompt 29)
- **Database Schema & Migrations (`backend/src/db/migrate.js`, `prisma/schema.prisma`, `backend/src/db/bootstrap.js`):**
  - Added 11 normalized multi-tenant HR/Payroll/Leave tables reusing `employees`: `hr_employee_extensions` (masked bank details, PAN, UAN, ESI), `hr_employee_attendance`, `hr_leave_types`, `hr_leave_balance_ledger`, `hr_leave_applications`, `hr_salary_structures`, `hr_employee_salary_assignments`, `hr_payroll_runs`, `hr_payroll_records`, `hr_loans_advances`, `hr_employee_exits`.
- **HR & Payroll Engine (`backend/src/utils/hrEngine.js`):**
  - Integer-paise salary/deduction/net-pay calculations (`calculateMonthlyPayrollPaise`), holiday-aware leave day calculation, overlapping leave prevention, self-approval restrictions for both leave and payroll, finalized payroll immutability, and bank account masking.
- **APIs & RBAC (`backend/src/routes/hr.routes.js`, `backend/src/constants/permissions.js`):**
  - 37 granular `hr.*` RBAC permissions, School HR/Payroll/Leave API (`/api/v1/school/hr/*`) covering dashboard KPIs, employee HR extensions, staff attendance, leave types & ledger-backed approvals, salary structures, monthly payroll runs (Process -> Approve -> Finalize -> Record Pay), loans/advances, and employee exits.
- **Frontend (`frontend/src/screens/HrPayrollScreen.tsx`, `AppShell.tsx`, `App.tsx`):**
  - Responsive HR, Payroll & Leave workspace wired to both **HR & Payroll** and **Leave Management** navigation items with 8 real KPI cards, Staff Attendance, Leave Management, Salary & Payroll Runs + Payslip viewer, Loans/Exits & CSV Exports.
- **Current Phase:** **Phase 4 — HR, Payroll & Leave Management System** Complete & Synced. Ready for **NEXT**.
