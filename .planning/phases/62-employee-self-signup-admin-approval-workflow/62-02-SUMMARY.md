---
phase: 62
plan: 02
status: complete
wave: 2
---

# Phase 62 Plan 02 Summary: Public Presigned Upload, Pending Signup Queue & Admin Approval/Rejection APIs

## Delivered
- Updated [`src/server/api/routers/storage.ts`](file:///e:/work/virat-crm/src/server/api/routers/storage.ts):
  - Added `getPublicSignupUploadUrl` (`publicProcedure`) with strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), 10MB max file size, `signup-pending/` object-key prefix, and fail-open Upstash Redis IP rate limiting (15 requests / 10 minutes).
  - Added `getPendingSignupDocUrl` (`protectedProcedure`, `Admin`/`Developer` only) scoped to `signup-pending/` keys.
- Updated [`src/server/api/routers/users.ts`](file:///e:/work/virat-crm/src/server/api/routers/users.ts):
  - Added `getPublicSignupOptions` and `checkSignupEmployeeCodeAvailable` (`publicProcedure`, omitting `"Developer"` role).
  - Refactored `signup` to validate all 5 required onboarding documents, reject `"Developer"` role requests, verify email and `employeeCode` uniqueness across both `users` and pending `signupRequests`, hash passwords with bcrypt, store strictly in `signupRequests` (`status: "Pending"`) without writing to `users`, and notify Admins via `notifyAdmins` + `logSystemEvent`.
  - Refactored `createUser` to share `provisionEmployeeUser`.
  - Added `getPendingSignups`, atomic `approveSignupRequest` (conditional `Pending -> Approved` transition inside `db.transaction` + `provisionEmployeeUser` + credential scrub), and `rejectSignupRequest`.
- Updated [`src/server/lib/audit-logger.ts`](file:///e:/work/virat-crm/src/server/lib/audit-logger.ts) with `"SIGNUP_REQUEST" | "USER_MANAGEMENT"` audit event types.
- Created [`tests/integration/signup-approval.test.ts`](file:///e:/work/virat-crm/tests/integration/signup-approval.test.ts) covering all 5 approval, validation, and storage security test cases.
