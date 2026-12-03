# Apna-School — Multi-Tenant School Management SaaS

A production-oriented, multi-tenant School Management SaaS ecosystem built with **React Native + Expo (Android, iOS & Web)** and **Node.js + Express + TypeScript + Prisma + PostgreSQL**.

## Folder Structure

```text
apna-school/
├── frontend/                 # Unified React Native + Expo (Android, iOS, Web)
├── backend/                  # Express + TypeScript + Prisma + Swagger API (Vercel-ready)
├── packages/
│   ├── shared-types/         # Shared TypeScript interfaces & tenant/auth types
│   ├── shared-validation/    # Shared Zod schemas
│   ├── shared-constants/     # Shared user types, role & permission constants
│   ├── shared-utils/         # Shared formatting & slug utilities
│   └── ui-tokens/            # Centralized Inter typography, colors, spacing & radius tokens
├── prisma/
│   ├── schema.prisma         # Multi-tenant PostgreSQL foundation schema
│   └── seed.ts               # Seed script for system roles, plans & demo tenant
├── docs/
│   ├── architecture/
│   ├── database/
│   └── api/
├── PROJECT_BLUEPRINT.md      # Living Master Blueprint & Decision Log
├── tsconfig.base.json
├── .env.example
└── package.json              # npm workspaces root
```

## Quick Start

1. **Install dependencies** (from root):
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   - Copy `.env.example` to `backend/.env` and `frontend/.env` and update `DATABASE_URL` with your PostgreSQL credentials.
3. **Database setup (Prisma)**:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
4. **Run locally**:
   ```bash
   npm run dev:api      # Express API on http://localhost:5000 (Swagger: /api/v1/docs)
   npm run dev:web      # Expo Web on http://localhost:8081
   npm run dev:mobile   # Expo Go / Android / iOS
   ```

## Vercel Deployment (Testing)

- **Backend:** Import repo in Vercel with Root Directory `backend`. Set `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`.
- **Frontend:** Import repo in Vercel with Root Directory `frontend`. Set `EXPO_PUBLIC_API_URL=https://<backend-domain>.vercel.app/api/v1`.
