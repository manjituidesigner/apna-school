# Architecture Overview — Apna-School

- **Multi-Tenant Isolation:** Every school-owned record carries `schoolId` (`UUID`) with foreign key constraints and backend tenant resolution middleware (`resolveTenant`). Client-supplied `schoolId` is never trusted without verifying authenticated membership or domain ownership.
- **Role & Permission Engine:** Supports Platform Super Admin (`PlatformUser`), School Super Admin (`SchoolUser`), Parents, and unlimited dynamic school roles (`Role` -> `RolePermission` -> `Permission`).
- **Centralized Design System:** Shared `ui-tokens` + `ThemeContext` with per-school `themeConfig` JSONB overrides.
