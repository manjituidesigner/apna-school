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
- **Current Phase:** **Phase 0 Complete**. Ready for **Phase 1 (Screen 1: Mobile Number Login + User Type Selection + OTP Verification)** when user says **NEXT**.
