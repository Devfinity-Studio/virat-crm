---
phase: 61
plan: 03
status: complete
wave: 2
requirements: [DB-OPT-03, DB-OPT-09]
---

# Plan 61-03 Summary: Layer B Middleware Fail-Open Guard & Distributed Redis Config Cache

- Created `src/server/lib/config-cache.ts` backing `systemSettings` (`cache:system_settings:global`) and `rolePermissions` (`cache:role_permissions:${role}`) in Upstash Redis (`ex: 300`) with `redis.del` invalidation across Vercel serverless instances (`developer.ts`, `permissions.ts`) and 1500ms timeout fail-open DB fallback.
- Updated `src/middleware.ts` to enforce Layer B `verifyFieldGpsSession` (`1500ms` `AbortSignal.timeout` + `try/catch` failing open `NextResponse.next()` on transient Upstash blips; returning `401 GPS_TIMEOUT_LOGOUT` / `/login?reason=GPS_TIMEOUT_LOGOUT` on confirmed expiry `0`; exempting `/api/telemetry/*`, `/api/auth/*`, `/api/location/stage`, `/api/location/batch-sync`, and non-Employee roles).
- Updated `src/server/api/trpc.ts` (`createTRPCContext` explicit `users` column projection omitting `password`, Redis-cached `settings` + `rolePermissions`, defense-in-depth `isAuthed` Layer B check).
- Deduplicated user queries in `src/server/api/routers/users.ts` (`getMe`, `add-employee-without-docs`) and `src/server/api/routers/storage.ts` (`getFileUrl`).
- Verified `tests/integration/gps-timeout-middleware.test.ts` (4/4 tests passing).
