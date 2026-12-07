---
phase: 61
slug: database-optimizer
status: ready
nyquist_compliant: true
wave_count: 3
plan_count: 5
---

# Phase 61: Validation & Verification Contract (Nyquist)

## 1. Baseline (Pre-Phase 61)
- TypeScript Check: `pnpm tsc --noEmit` -> **0 errors**
- Vitest Suite: `pnpm vitest run` -> **7 test files passed, 58 tests passed** (`tests/validation.test.ts` + 6 files under `tests/integration/`)
- Android Java Source: `android/gradlew.bat compileDebugJavaWithJavac` (run from `android/`)

---

## 2. Per-Plan Automated Test & Probe Matrix

| Plan | Wave | Requirements | New / Updated Automated Tests | Verification Commands |
|---|---|---|---|---|
| `61-01` | 1 | `DB-OPT-07`, `DB-OPT-01`, `DB-OPT-02` | `tests/unit/redis-sync-clock.test.ts` (4h UTC alignment, deterministic `0–45_000ms` jitter, clock-offset scheduling, Neon driver `prepare:false` config check) | `pnpm tsc --noEmit`, `pnpm vitest run tests/unit/redis-sync-clock.test.ts` |
| `61-02` | 2 | `DB-OPT-07`, `DB-OPT-08`, `DB-OPT-10` | `tests/integration/telemetry-redis-sync.test.ts` (mocked `@upstash/redis` + Drizzle DB spy proving zero Neon calls on `/api/telemetry/ping`, `/api/telemetry/live`, `/api/location/stage`; 48h TTL + `SADD active:staged_users` in stage; global drain of `sync:staging:*` across all `active:staged_users` + SQLite merge into bulk Neon `INSERT` on `/api/location/batch-sync`) | `pnpm vitest run tests/integration/telemetry-redis-sync.test.ts`, static import check verifying zero `db`/`drizzle` imports in telemetry/stage routes |
| `61-03` | 2 | `DB-OPT-03`, `DB-OPT-09` | `tests/integration/gps-timeout-middleware.test.ts` (`401 GPS_TIMEOUT_LOGOUT` when `user:loc:${userId}` missing for field Employee, `1500ms AbortSignal.timeout` + fail-open `NextResponse.next()` on transient Redis error/timeout, bypass for `/api/telemetry/*`, `/api/auth/*`, and Admin/Developer roles; Redis `ex: 300` `rolePermissions` & `systemSettings` cache + `redis.del` invalidation; `password` omitted from `ctx.dbUser`) | `pnpm tsc --noEmit`, `pnpm vitest run tests/integration/gps-timeout-middleware.test.ts` |
| `61-04` | 3 | `DB-OPT-04`, `DB-OPT-05`, `DB-OPT-06` | `tests/integration/db-query-optimization.test.ts` (`crm.getBranchCustomers` balanced SQL join shape, `replacements`/`leaves` CTE referencing `user_managers`, `reports`/`inventory`/`maintenance` bounded queries, `LiveTeamMap`/`DashboardView` using `/api/telemetry/live` & `getUnreadCount`) | `pnpm tsc --noEmit`, `pnpm vitest run`, `Select-String` check confirming zero live Neon `getLiveTeam` map polls |
| `61-05` | 3 | `DB-OPT-09`, `DB-OPT-10` | `tests/integration/location-tracking.test.ts` (updated/extended for `forceLogout` listener + `nextSyncAt` server-time delta alignment alongside backward-compatible offline queue tests) + Android Gradle Java compilation | `pnpm tsc --noEmit`, `pnpm vitest run`, `cmd /c "cd /d android && gradlew.bat compileDebugJavaWithJavac"` |

---

## 3. Manual / Live Environment Verification Checklists

### 3.1 Neon Branch Migration & `EXPLAIN ANALYZE` Gate (`DB-OPT-02`)
1. Run `pnpm drizzle-kit generate` (or inspect generated SQL migration) and apply onto Neon **`dev`** branch first before touching `production`.
2. Verify `pg_indexes` on `dev` shows new FK indexes + `system_audit_logs` indexes + `(role, feature_key)` + `(user_id, is_read, created_at)`.
3. Confirm `EXPLAIN ANALYZE` shows `Index Scan` / `Bitmap Index Scan` on hot tables before promoting to `production`.

### 3.2 Global 4-Hour Window Alignment Checklist (`DB-OPT-07`..`DB-OPT-10`)
1. Seed `.env` with valid `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
2. Authenticate two field employee accounts (`userA`, `userB`) with deliberately offset simulated device clocks (`-3m` vs `+7m`).
3. Send `POST /api/telemetry/ping` from both accounts; verify:
   - Upstash keys `user:loc:userA` and `user:loc:userB` exist with `TTL <= 900`, `active:field_users` contains both IDs, and Neon compute stays idle (zero Postgres queries executed).
   - Both responses share the exact same UTC 4-hour boundary base (`Math.ceil(serverTime / 14_400_000) * 14_400_000`) plus distinct deterministic jitter offsets within `[0, 45_000)` ms.
4. Simulate active movement + 5–10m stationary heartbeats for 30 minutes; verify Redis TTL resets while **zero** rows write to Neon `employee_locations`.
5. Buffer `105` breadcrumbs prior to `nextSyncAt`; verify flush hits `POST /api/location/stage` -> `sync:staging:${userId}` (48h TTL) + `SADD active:staged_users` without waking Neon, and test simulated mid-window offline user `userC` whose points sit in `sync:staging:userC`.
6. Open Admin Live Map (`GET /api/telemetry/live`); verify live coordinates render from Redis with zero Neon SQL queries.
7. Disable GPS on Android device for >= 15 minutes (and test changing manual wall-clock time backward to verify `SystemClock.elapsedRealtime()` immunity + `AlarmManager.setExactAndAllowWhileIdle` wakeup + `CookieManager` wipe), and separately simulate transient Upstash timeout (`>1500ms`) confirming middleware fails open without 500s.
8. Reach `serverTime >= nextSyncAt`; verify `userA`'s `POST /api/location/batch-sync` globally drains `sync:staging:userA`, `sync:staging:userB`, **and** orphaned `sync:staging:userC` from `active:staged_users` in one bulk Neon `INSERT` inside the shared 45-second global window and schedules the next 4-hour UTC slot.
