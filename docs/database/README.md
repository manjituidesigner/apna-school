# Database Foundation — Apna-School

Managed via **Prisma ORM** (`prisma/schema.prisma`) targeting **PostgreSQL**.

## Foundation Models
- `PlatformUser`
- `School` & `SchoolDomain`
- `SchoolUser`
- `Role`, `Permission`, `RolePermission`, `UserRole`
- `Module`, `SubscriptionPlan`, `PlanModule`, `SchoolSubscription`
- `AuditLog`

Run `npm run prisma:validate`, `npm run prisma:generate`, `npm run prisma:migrate`, and `npm run prisma:seed` from the repository root.
