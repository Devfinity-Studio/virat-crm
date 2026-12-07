# Phase 62: Employee Self-Signup & Admin Approval Workflow — Research

**Phase:** 62 (`employee-self-signup-admin-approval-workflow`)
**Researched:** 2026-12-07

## 1. Existing Codebase Findings
- **`src/app/admin/users/AddUserForm.tsx`:** Uses `GenericUploader` (`api.storage.getUploadUrl`), `api.inventory.getBranches`, `api.hierarchy.getManagers`, `api.roles.getAll`, `api.users.getNextEmployeeCode`, `api.users.checkEmployeeCodeAvailable`, and `api.users.createUser`.
- **`src/app/signup/page.tsx`:** Currently only has 6 basic fields (`firstName`, `lastName`, `email`, `employeeCode`, `password`, `branchId`) and calls `api.users.signup` which immediately inserts into `virat-crm_user` (`isActive: true`, `role: "Employee"`).
- **`src/server/api/routers/storage.ts`:** `getUploadUrl` (line 17) is a `protectedProcedure`. Unauthenticated `/signup` users cannot call it directly without a scoped public upload procedure.
- **`src/server/api/routers/roles.ts` & `hierarchy.ts`:** `roles.getAll` is `protectedProcedure` and `hierarchy.getManagers` is `featureProtectedProcedure("admin")`. Both require a public minimal-projection procedure (`users.getPublicSignupOptions`) for `/signup`.
- **`src/app/admin/users/page.tsx`:** Uses `<Tabs>` with `"list"` (`Employee List`) and `"add"` (`Add New Employee`). Adding `"approvals"` (`Pending Approvals`) fits seamlessly into the existing page layout.
- **`src/server/lib/services/userService.ts`:** Houses `calculateNextEmployeeCode` and `syncUserManagers`, making it the ideal location for shared `provisionEmployeeUser` transaction logic.

## 2. Alternatives Considered
- **Rejected Option 1 (`isActive: false` directly inside `virat-crm_user`):** Pollutes `users` with unapproved accounts, consumes `employeeCode` uniqueness prematurely, risks accidental activation via user-toggle UI, and lacks clean `Pending`/`Rejected`/reviewer audit fields. Dedicated `virat-crm_signup_request` (`D-01`) keeps `users` strictly for approved accounts.
- **Rejected Option 2 (Making `storage.getUploadUrl` and `hierarchy.getManagers` public):** Would expose full staff lists and unrestricted R2 upload paths to unauthenticated callers. Dedicated scoped procedures (`getPublicSignupUploadUrl` with MIME/rate-limit guard, `getPublicSignupOptions` with minimal non-PII projection — `D-03`, `D-04`) preserve least privilege.
