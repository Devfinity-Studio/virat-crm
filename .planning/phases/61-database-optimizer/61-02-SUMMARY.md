---
phase: 61
plan: 02
status: complete
wave: 2
requirements: [DB-OPT-07, DB-OPT-08, DB-OPT-10]
---

# Plan 61-02 Summary: Zero-Neon Telemetry APIs & Synchronized Global Batch-Sync

- Extended `src/server/lib/auth.ts` `SessionPayload` with non-secret role/display claims (`role`, `firstName`, `lastName`, `employeeCode`, `email`, `branchId`, `profilePhoto`).
- Created zero-Neon routes:
  - `src/app/api/telemetry/ping/route.ts` (`POST`): stores `user:loc:${userId}` (`ex: 900`) + `SADD active:field_users` and returns `{ ok: true, serverTime, nextSyncAt }`.
  - `src/app/api/telemetry/live/route.ts` (`GET`): serves `LiveTeamMap` and `?summary=count` exclusively from Upstash Redis (`SMEMBERS` + `MGET` + lazy `SREM` pruning).
  - `src/app/api/location/stage/route.ts` (`POST`): pushes `100+` overflow breadcrumbs to `sync:staging:${userId}` with 48h TTL (`EXPIRE 172800`) and `SADD active:staged_users ${userId}`.
- Updated `src/app/api/auth/login/route.ts` to seed initial `user:loc:${userId}` (`gpsPending: true`, `ex: 900`) for `Employee` logins; updated `src/app/api/auth/logout/route.ts` & `src/app/api/location/emergency-revoke/route.ts` to clear `user:loc:${userId}`.
- Refactored `src/app/api/location/batch-sync/route.ts` to read `SMEMBERS active:staged_users`, globally drain `sync:staging:*` across all staged users + caller's SQLite batch, sort/dedup, bulk `INSERT` into Neon inside one transaction, and trim/clean Redis queues only after commit.
- Verified `tests/integration/telemetry-redis-sync.test.ts` (4/4 tests passing).
