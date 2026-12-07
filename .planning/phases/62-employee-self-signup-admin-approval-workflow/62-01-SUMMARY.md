---
phase: 62
plan: 01
status: complete
wave: 1
---

# Phase 62 Plan 01 Summary: Pending Signup Schema, Neon DDL & Shared User Provisioning Service

## Delivered
- Created [`src/server/db/schema/signupRequests.ts`](file:///e:/work/virat-crm/src/server/db/schema/signupRequests.ts) defining `virat-crm_signup_request` (`signupRequests`) with full employee onboarding fields, `passwordHash` (nullable after decision), JSONB `documents`, `status` (`Pending | Approved | Rejected`), review audit columns (`reviewedBy`, `reviewedAt`, `rejectionReason`, `approvedUserId`), 3 indexes (`signup_req_status_created_idx`, `signup_req_email_idx`, `signup_req_ecode_idx`), and Drizzle relations.
- Exported `signupRequests` in [`src/server/db/schema/index.ts`](file:///e:/work/virat-crm/src/server/db/schema/index.ts).
- Applied `CREATE TABLE IF NOT EXISTS "virat-crm_signup_request"` and its 3 indexes on both Neon `dev` (`br-falling-dawn-ai2d3a5d`) and `production` (`br-tiny-darkness-aid5zfky`) branches.
- Added shared transactional helper `provisionEmployeeUser(dbOrTx, params)` in [`src/server/lib/services/userService.ts`](file:///e:/work/virat-crm/src/server/lib/services/userService.ts) to atomically generate sequential `employeeCode` (when omitted), insert into `users`, insert reporting managers into `userManagers`, and insert documents into `userDocuments`.
