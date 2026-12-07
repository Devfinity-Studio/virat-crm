# Phase 61: Database Optimizer — Context, Reconnaissance & Contract

**Audited via:** Gravitas Engineering Reliability Runtime (Deep Recon) + Neon Postgres Live Telemetry (`pg_stat_user_tables`, `pg_indexes`, `pg_constraint`)
**Date:** 2026-12-02
**Status:** Planned Context / Complete Architecture (`DB-OPT-01`..`DB-OPT-10`)

---

## 1. Policy Record (Gravitas)

```json
{
  "planning": "deep",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": [
    "database-schema-and-indexes",
    "shared-trpc-context",
    "high-fanout-routers",
    "neon-egress-reduction",
    "deep-budget-329-files"
  ]
}
```

---

## 2. Live Neon Postgres Telemetry Baseline (`neondb`, PG 17, 11 MB)

Observed directly from Neon project `soft-shape-80876427`:

- **`pg_stat_statements`:** Not enabled (`false`).
- **`pg_stat_database`:** `blks_hit = 3,977,219`, `blks_read = 92,742` (`97.72%` cache hit), `tup_returned = 22,959,165`, `tup_fetched = 3,056,740`, `xact_commit = 196,021`.
- **Hot Table Anomalies (`pg_stat_user_tables`):**
  | Table | Approx Rows | Total Size | `seq_scan` | `seq_tup_read` | `idx_scan` | `idx_tup_fetch` | Key Diagnosis |
  |---|---:|---:|---:|---:|---:|---:|---|
  | `virat-crm_employee_locations` | 5,738 | 1,344 kB | 6 | 8,656 | 933 | **838,897** | Unbounded full-table read in `location.getLiveTeam` (~899 rows fetched per scan) & `/api/cron/mileage` |
  | `virat-crm_user` | 14 | 160 kB | **54,857** | **446,990** | 39,599 | 39,677 | Re-queried per tRPC call (`SELECT *` incl. `password`), missing `branch_id`/`role`/`lower(...)` indexes |
  | `virat-crm_employee_tracking_status` | 9 | 72 kB | 966 | 3,834 | **55,758** | 55,749 | Heavy continuous writes + polls |
  | `virat-crm_system_settings` | 1 | 32 kB | 3 | 0 | **41,092** | 41,081 | 1 static config row queried unconditionally in `createTRPCContext` on every single tRPC call |
  | `virat-crm_role_permission` | 60 | 24 kB | **2,578** | **73,397** | **0** | 0 | No index on `(role, feature_key)`, uncached middleware check on every `featureProtectedProcedure` |
  | `virat-crm_notification` | 20 | 64 kB | **2,156** | **29,394** | 2 | 2 | No index on `(user_id, is_read, created_at)`; unbounded 15s polling |
  | `virat-crm_system_audit_logs` | 209 | 144 kB | 83 | 12,320 | **0** | 0 | 3 indexes defined in Drizzle schema (`systemAuditLogs.ts:36-38`) are **missing in Neon `pg_indexes`** |
  | `virat-crm_daily_report` | 5 | 32 kB | 90 | 153 | 1 | 2 | Missing indexes on `user_id`, `branch_id`, `report_date`, `customer_id` |

- **35 Unindexed Foreign Key Columns Across 17 Tables** (verified via `pg_constraint` vs `pg_index`):
  - `virat-crm_customer`: `created_by`
  - `virat-crm_daily_report`: `branch_id`, `customer_id`, `user_id`
  - `virat-crm_field_support_reports`: `branch_id`, `manager_id`
  - `virat-crm_field_support_report_items`: `report_id`
  - `virat-crm_file`: `uploaded_by` (plus polymorphic `(entity_type, entity_id)`)
  - `virat-crm_inventory`: `branch_id` (unique index is `(product_id, branch_id)`, useless for `WHERE branch_id = ?`)
  - `virat-crm_inventory_transaction`: `branch_id`, `product_id`, `user_id`
  - `virat-crm_notification`: `user_id`
  - `virat-crm_push_subscription`: `user_id`
  - `virat-crm_replacement`: `ao_id`, `branch_id`, `original_sale_id`, `user_id`
  - `virat-crm_replacement_item`: `replacement_id`, `product_id`
  - `virat-crm_role_permission`: `role` (needs composite unique index `(role, feature_key)`)
  - `virat-crm_sale`: `customer_id`, `manager_id`
  - `virat-crm_sale_assignment`: `user_id` (PK is `(sale_id, user_id, role)`)
  - `virat-crm_sale_item`: `product_id`, `sale_id`
  - `virat-crm_stock_transfer`: `approved_by_id`, `from_branch_id`, `received_by_id`, `requested_by_id`, `to_branch_id`
  - `virat-crm_user`: `branch_id`, `role`
  - `virat-crm_user_document`: `user_id`
  - `virat-crm_user_managers`: `manager_id` (PK is `(user_id, manager_id)`)

---

## 3. Codebase Findings & Exact Hotspots

### A. Driver & Connection Pooling (`DB-OPT-01`)
- [src/server/db/index.ts](file:///e:/work/virat-crm/src/server/db/index.ts#L15): Calls `postgres(env.DATABASE_URL)` with default options while `.env` points to a Neon `-pooler` PgBouncer hostname (`usesPooler: true`, `pgbouncer: null`). Missing `prepare: false`, explicit serverless pool sizing (`max`, `idle_timeout`, `connect_timeout`), and Vercel `attachDatabasePool` lifecycle integration.

### B. Schema Indexes & Migration Drift (`DB-OPT-02`)
- **Migration drift:** [src/server/db/schema/systemAuditLogs.ts](file:///e:/work/virat-crm/src/server/db/schema/systemAuditLogs.ts#L36-L38) declares 3 indexes (`event_type`, `created_at`, `user_id`) not present in Neon `pg_indexes`.
- **Hot unindexed lookups:**
  - `rolePermissions(role, featureKey)` queried per guarded tRPC call (`2,578` seq_scans).
  - `notifications(userId, isRead, createdAt)` queried every 15s (`2,156` seq_scans).
  - Functional case-insensitive lookups in [src/app/api/auth/login/route.ts](file:///e:/work/virat-crm/src/app/api/auth/login/route.ts#L122-L130) and [src/server/api/routers/users.ts](file:///e:/work/virat-crm/src/server/api/routers/users.ts#L305-L441) (`lower(email)`, `lower(employee_code)`) bypass standard B-tree indexes.
  - Multi-column `ILIKE '%...%'` searches (`sales`, `dailyReports`, `systemAuditLogs`, `customers`) need pagination + trigram (`pg_trgm`) evaluation where needed.

### C. tRPC Context & Redundant Queries (`DB-OPT-03`)
- [src/server/api/trpc.ts](file:///e:/work/virat-crm/src/server/api/trpc.ts#L18-L54): `createTRPCContext` sequentially runs `users.findFirst` (`SELECT *` including `password`) + `systemSettings.findFirst` (`"global"`) on **every** tRPC call.
- [src/server/api/trpc.ts](file:///e:/work/virat-crm/src/server/api/trpc.ts#L198-L203): `featureProtectedProcedure` runs an extra uncached `rolePermissions` DB query on every protected procedure call for non-Admin/Developer users.
- Duplicate user fetches:
  - `users.getMe` ([src/server/api/routers/users.ts](file:///e:/work/virat-crm/src/server/api/routers/users.ts#L194-L206)) re-fetches `users` even though `ctx.dbUser` was already loaded.
  - `storage.getFileUrl` ([src/server/api/routers/storage.ts](file:///e:/work/virat-crm/src/server/api/routers/storage.ts#L88-L90)) re-queries `users` for `ctx.dbUser.id`.

### D. Unbounded Egress & Client-Side Aggregation (`DB-OPT-04`)
1. `location.getLiveTeam` ([src/server/api/routers/location.ts](file:///e:/work/virat-crm/src/server/api/routers/location.ts#L339-L357)): Fetches **all rows** of `employee_locations ORDER BY recorded_at DESC` (no `WHERE`, no `LIMIT`, no `DISTINCT ON`) every 12s/30s.
2. `/api/cron/mileage` ([src/app/api/cron/mileage/route.ts](file:///e:/work/virat-crm/src/app/api/cron/mileage/route.ts#L26-L31)): Fetches **all** historical `employeeLocations` rows from day 1 on every cron trigger, followed by sequential per-group upserts (lines 102–121).
3. `reports.getReportData` ([src/server/api/routers/reports.ts](file:///e:/work/virat-crm/src/server/api/routers/reports.ts#L109-L214)): Downloads unbounded sales & location rows into Node memory for `"all"` preset and aggregates in `.filter()` / `.reduce()` loops instead of SQL `DATE_TRUNC` + `GROUP BY`.
4. `analytics.getWorkforceSummary` ([src/server/api/routers/analytics.ts](file:///e:/work/virat-crm/src/server/api/routers/analytics.ts#L168-L196)): Fetches `branchUsers` twice sequentially instead of `INNER JOIN`; `getSalesExport` & `getAttendanceExport` (lines 232–294) have unbounded exports.
5. `inventory.getLowStockItems` ([src/server/api/routers/inventory.ts](file:///e:/work/virat-crm/src/server/api/routers/inventory.ts#L340-L360)): Fetches full `inventory` table + relations, then filters low stock in Node `.filter()`.
6. Unbounded list/export queries & `SELECT *` user password exposure: `api/rest/sales/route.ts`, `api/export/sales/route.ts`, `api/export/customers/route.ts`, `notifications.getMyNotifications`, `replacements.getMyReplacements`/`getReplacements`, `leaves.getLeaves`, `fieldSupport.getAll`, `users.getAllUsers`, `developer.getBlockedEntities`.

### E. N+1 Loops & CTE Schema Mismatch (`DB-OPT-05`)
- `crm.getBranchCustomers` ([src/server/api/routers/crm.ts](file:///e:/work/virat-crm/src/server/api/routers/crm.ts#L98-L112)): Runs `Promise.all(results.map(... SELECT SUM(balance_amount) FROM sales WHERE customer_id = ...))` — classic N+1 query per customer.
- `sales.updateSale` ([src/server/api/routers/sales.ts](file:///e:/work/virat-crm/src/server/api/routers/sales.ts#L506-L563)) & `salesService.decrementInventoryStock` ([src/server/lib/services/salesService.ts](file:///e:/work/virat-crm/src/server/lib/services/salesService.ts#L93-L115)): Per-item sequential SQL loops inside transactions.
- `maintenance.archiveStaleData` ([src/server/api/routers/maintenance.ts](file:///e:/work/virat-crm/src/server/api/routers/maintenance.ts#L137-L150)): Loops `for (const id of ids)` executing per-row `INSERT ... SELECT` instead of a single bulk set-based SQL statement.
- **CTE Bug Discovered:** `replacements.ts` ([lines 40-48](file:///e:/work/virat-crm/src/server/api/routers/replacements.ts#L40-L48)) and `leaves.ts` ([lines 48-56](file:///e:/work/virat-crm/src/server/api/routers/leaves.ts#L48-L56), [lines 88-96](file:///e:/work/virat-crm/src/server/api/routers/leaves.ts#L88-L96)) query non-existent column `"virat-crm_user".manager_id` instead of `"virat-crm_user_managers"`.

### F. Frontend Polling & Payload Optimization (`DB-OPT-06`)
- `DashboardView.tsx:72-75` polls `location.getLiveTeam` every 30s solely to count online agents (`liveTeam.filter(...).length`) instead of a tiny `getOnlineCount` query.
- `DashboardLayout.tsx:42-45` and `NotificationBell.tsx:16-18` both poll full `getMyNotifications` every 15s (never using existing `getUnreadCount` which has only `2` idx_scans!).
- `LiveTeamMap.tsx:75-83` (12s `getLiveTeam`, 10s `getAdminAlerts`), `BottomNav.tsx:31-37` (30s `getAdminAlerts`), `admin/developer/page.tsx:101-156` (10s `getBlockedEntities`, 15s `getAuditLogs`).

### G. Live Location Decoupling & Neon Scale-to-Zero (`DB-OPT-07`, `DB-OPT-08`)
- **Problem:** Neon compute currently never scales to zero because Android `LocationService.java#L252,L280` immediately POSTs `/api/location/batch-sync` on every movement (25m) and 5-minute heartbeat, Web `location-engine.ts#L346` POSTs `/api/location/batch-sync` every 60s, `LocationTrackerProvider.tsx#L78` mutates `api.location.updateTrackingStatus` on GPS events (`<30s`), `/api/monitoring/check` polls `users` every 15 minutes, `admin/live-map/page.tsx#L11` SSR-queries `api.location.getLiveTeam()`, and `LiveTeamMap.tsx#L75` polls Neon every 12 seconds.
- **Target Architecture:**
  - Install `@upstash/redis` (not yet in `package.json`), configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in `src/env.js` and `.env.example`, and expose `src/lib/redis.ts` + deterministic global 4-hour UTC window math (`FOUR_HOURS_MS = 4 * 60 * 60 * 1000`, `nextGlobalSyncAt = Math.ceil(now / FOUR_HOURS_MS) * FOUR_HOURS_MS`, deterministic per-user jitter `0..45_000` ms derived from `userId`).
  - `POST /api/telemetry/ping` (`zero` Neon/Drizzle imports): writes `user:loc:${userId}` with strict `ex: 900` (15-min TTL) and adds `SADD active:field_users ${userId}`; returns `{ ok: true, serverTime, nextSyncAt }`.
  - `GET /api/telemetry/live` (`zero` Neon/Drizzle imports): reads `SMEMBERS active:field_users` + `MGET user:loc:*` exclusively from Upstash Redis (and prunes stale/expired IDs from `active:field_users` without touching Neon) so admin live map views/polls never wake Neon compute.

### H. Dual-Layer 15-Minute GPS-Off Auto-Logout — Zero DB Cron (`DB-OPT-09`)
- **Layer A (Capacitor 8 / Android Native `BackgroundLocationGuardPlugin`):**
  - Listen to `LocationManager.PROVIDERS_CHANGED_ACTION`. Immediately record monotonic `gpsDisabledAtElapsed = SystemClock.elapsedRealtime()` in `virat_prefs` `SharedPreferences` when GPS providers turn off (immune to manual device clock tampering) and schedule a Doze-proof 15-minute `AlarmManager.setExactAndAllowWhileIdle` (`ELAPSED_REALTIME_WAKEUP`, `canScheduleExactAlarms()` + `setAndAllowWhileIdle` fallback, backed by static `GpsOffCheckReceiver` + `WorkManager` backup).
  - Cancel pending alarm/worker & clear `gpsDisabledAtElapsed` immediately if GPS is re-enabled within 15 minutes.
  - After 15 minutes elapsed (on `GpsOffCheckReceiver` fire OR on app resume in `@capacitor/app` / plugin lifecycle), wipe native `auth_token` + session prefs, call `CookieManager.getInstance().removeAllCookies(null)` + `.flush()` natively (in case WebView is suspended), emit `forceLogout` JS event to the WebView bridge, and redirect `/login` with `"Session expired: Location services were turned off for more than 15 minutes"`.
  - While GPS is active, `LocationService` pings `POST /api/telemetry/ping` every 5–10 minutes (`HEARTBEAT_SECONDS = 300`) to keep the 900s Redis TTL fresh and sync `nextSyncAt`.
- **Layer B (Server-Side Lazy Validation):**
  - In protected middleware / tRPC `isAuthed` (excluding `/api/telemetry/*`, `/api/auth/*`, `/api/health`, `/api/app-version`, login/clock-in routes, and non-field roles such as `Admin`/`Developer`/`Manager` without field shift telemetry), wrap `await redis.exists(\`user:loc:${user.id}\`)` with a **1500ms `AbortSignal.timeout`** and `try/catch` that fails open (`NextResponse.next()`) on transient Upstash network timeouts/errors so Redis blips never cause 500 outages.
  - If `0` (expired TTL without recent ping), reject immediately with `401 Unauthorized` and machine code `"GPS_TIMEOUT_LOGOUT"` so the frontend clears session cookies/storage and navigates to `/login`.
  - To prevent false lockouts immediately upon `/login` before the browser/Android app fires its first `/api/telemetry/ping`, `/api/auth/login` seeds an initial 900s presence entry (`gpsPending: true`, `ex: 900`), while GPS-off triggers explicit key deletion/15-min expiry.
  - Remove field GPS disconnect DB polling from `/api/monitoring/check/route.ts`.

### I. Synchronized Global 4-Hour Cold-Storage Batch Sync & Staging (`DB-OPT-10`)
- **Overflow Staging (`POST /api/location/stage`, zero Neon imports):** When Android SQLite (`LocationDatabaseHelper`) accumulates `100+` buffered breadcrumbs *before* `nextSyncAt`, flush intermediate breadcrumbs into Upstash Redis list `RPUSH sync:staging:${userId}` with a **48h TTL** (`172_800` s) and record `SADD active:staged_users ${userId}` instead of waking Neon.
- **Global Synchronized Flush (`POST /api/location/batch-sync`):**
  - Triggered when `serverTime >= nextSyncAt` (the shared global UTC 4-hour boundary `00:00, 04:00, 08:00, 12:00, 16:00, 20:00` + deterministic `0–45s` user jitter) or on explicit shift punch-out (`/api/auth/logout` or shift end).
  - Globally drains `sync:staging:*` for **all** members of `SMEMBERS active:staged_users` (not just the caller's userId) so routes from users who logged out or lost connectivity mid-window are never orphaned in Redis; merges staged points with the device's incoming SQLite batch, sorts per-user by `recordedAt` ascending, deduplicates identical `(userId, recordedAt, lat, lng)` coordinates, executes **bulk `INSERT`** into Neon `employee_locations` inside one transaction (plus per-user `employeeTrackingStatus` upsert), trims/clears drained Redis staging queues, and returns `{ ok: true, inserted, serverTime, nextSyncAt }`.
  - Updates `batch-sync/route.ts` to allow legitimate 48-hour staged / cold-storage batch points (`MAX_BATCH_WINDOW_AGE_MS = 48 * 60 * 60 * 1000` matching the 48h `sync:staging:*` TTL so orphaned offline/logged-out routes drain cleanly) instead of rejecting >20-minute offline breadcrumbs with 401, while keeping the 15-min GPS-off cutoff enforced by Layer A + Layer B (`user:loc:${userId}` TTL / `gps_disabled` status)!

---

## 4. Requirements (`DB-OPT-01` .. `DB-OPT-10`)

- **`DB-OPT-01`**: Configure `postgres-js` connection pooling in `src/server/db/index.ts` (`prepare: false` for `-pooler`, bounded `max`, `idle_timeout`, `connect_timeout`) and integrate `@vercel/functions` `attachDatabasePool` where applicable.
- **`DB-OPT-02`**: Add missing FK, composite, functional (`lower`), and partial indexes across Drizzle schema files, repair schema-vs-DB index drift (`virat-crm_system_audit_logs`), and generate/verify Drizzle migrations against Neon branch before prod.
- **`DB-OPT-03`**: Cache `systemSettings` and `rolePermissions` in Upstash Redis (`ex: 300`, `redis.del` invalidation across all Vercel serverless instances); project `users` columns in `createTRPCContext` (never expose `password`); eliminate redundant current-user queries in `users.getMe` and `storage.getFileUrl`.
- **`DB-OPT-04`**: Eliminate unbounded egress & JS aggregation (`location.getLiveTeam` / historical cold routes bounded recency, incremental `/api/cron/mileage`, SQL `DATE_TRUNC`/`GROUP BY` in `reports.getReportData`, SQL filtering in `inventory.getLowStockItems`, cursor/limit pagination on REST/list endpoints).
- **`DB-OPT-05`**: Eliminate N+1 queries (`crm.getBranchCustomers` single `LEFT JOIN ... GROUP BY`, bulk SQL in `maintenance.archiveStaleData` & `sales`/`salesService` line items) and fix `replacements.ts`/`leaves.ts` recursive CTEs to use `virat-crm_user_managers`.
- **`DB-OPT-06`**: Replace full-payload polling on `DashboardView`, `DashboardLayout`, `NotificationBell`, `BottomNav`, and `LiveTeamMap` with lightweight count/summary queries and visibility-aware intervals; benchmark before/after query counts & Neon egress.
- **`DB-OPT-07`**: Install `@upstash/redis`, configure `src/env.js` & `src/lib/redis.ts`, and implement zero-Neon `POST /api/telemetry/ping` storing `user:loc:${userId}` (`ex: 900`) + `SADD active:field_users` and returning UTC 4-hour `nextSyncAt` plus deterministic `0–45_000` ms jitter.
- **`DB-OPT-08`**: Implement zero-Neon `GET /api/telemetry/live` (`SMEMBERS active:field_users` + `MGET user:loc:*`) and migrate `LiveTeamMap`, `admin/live-map/page.tsx`, `DashboardView`, and client location trackers off continuous Neon reads/writes.
- **`DB-OPT-09`**: Implement Dual-Layer 15-minute GPS-Off auto-logout (zero DB cron): Android `BackgroundLocationGuardPlugin` Layer A (`PROVIDERS_CHANGED_ACTION`, monotonic `SystemClock.elapsedRealtime()` `gpsDisabledAtElapsed`, 15-min Doze-proof `AlarmManager.setExactAndAllowWhileIdle` + `WorkManager`, native `CookieManager.getInstance().removeAllCookies(null)` wipe + `forceLogout` event) + server Layer B lazy `redis.exists("user:loc:${userId}")` wrapped in `1500ms AbortSignal.timeout` + fail-open `try/catch` (`401 GPS_TIMEOUT_LOGOUT`).
- **`DB-OPT-10`**: Implement synchronized global 4-hour Neon cold-storage flush: Android `LocationService`/`LocationDatabaseHelper` `serverTime`-delta `nextSyncAt` scheduler, zero-Neon `POST /api/location/stage` (`48h` TTL + `SADD active:staged_users`) for `100+` buffer overflow, and `POST /api/location/batch-sync` globally draining `sync:staging:*` across all `active:staged_users` + incoming SQLite points into bulk Neon `INSERT`.

---

## <decisions>
- **D-01:** `@upstash/redis` over HTTP (`REST`) is the sole telemetry backing store for live coordinates, active field user index, 15-min TTL presence, and `100+` overflow staging; telemetry routes (`/api/telemetry/ping`, `/api/telemetry/live`, `/api/location/stage`) MUST have zero Drizzle/Postgres/Neon imports.
- **D-02:** Global Neon batch sync windows align strictly to fixed UTC 4-hour boundaries (`00:00`, `04:00`, `08:00`, `12:00`, `16:00`, `20:00` UTC via `Math.ceil(now / 14_400_000) * 14_400_000`) plus deterministic per-user jitter in `[0, 45_000)` ms derived from FNV-1a/SHA-256 hash of `userId`, eliminating per-device staggered wakeups while preventing thundering-herd bursts.
- **D-03:** `user:loc:${userId}` in Redis stores lightweight field-user display metadata (`userId`, `firstName`, `lastName`, `employeeCode`, `role`, `branchId`, `lat`, `lng`, `accuracy`, `heading`, `speed`, `batteryLevel`, `timestamp`, `statusBadge`, `gpsPending`) alongside coordinate state so `GET /api/telemetry/live` serves `LiveTeamMap` without ever querying Neon `users` during polling; expired member IDs returned as `null` from `MGET` are lazily pruned via `SREM active:field_users`.
- **D-04:** Dual-Layer 15-min GPS-off enforcement targets field users (`role === "Employee"`). Desktop `Admin`, `Developer`, and `Manager` sessions are exempt from Layer B `GPS_TIMEOUT_LOGOUT`. To eliminate login-to-first-ping race conditions on `/` boot (`users.getMe`), `/api/auth/login` (and Web/Native startup ping) seeds `user:loc:${userId}` (`ex: 900`, `gpsPending: true` until first coordinate arrives) ONLY when Redis env vars are configured.
- **D-05:** `POST /api/location/stage` records `SADD active:staged_users ${userId}` and sets a 48h TTL (`ex: 172_800`) on `sync:staging:${userId}`. `POST /api/location/batch-sync` globally drains `sync:staging:*` for ALL members of `active:staged_users` (plus caller's incoming SQLite array) during the single Neon wakeup so routes from users who logged out or lost connectivity mid-window are never orphaned, sorts/deduplicates per `(userId, recordedAt, lat, lng)`, executes bulk `db.insert(employeeLocations).values(...)` inside one DB transaction, trims/removes drained Redis keys, and removes the 20-minute offline age rejection for valid 4-hour window points.
- **D-06:** Client `LocationService.java` computes `serverClockOffsetMs = serverTime - System.currentTimeMillis()` from every `/api/telemetry/ping` and `/api/location/batch-sync` response and schedules exact 4-hour upload triggers using `nextSyncAt - (System.currentTimeMillis() + serverClockOffsetMs)` rather than unsynchronized Android wall clocks, and flushes to `/api/location/stage` whenever SQLite queue count >= `100` prior to `nextSyncAt`.
- **D-07:** Android `BackgroundLocationGuardPlugin` owns the Layer A 15-minute `PROVIDERS_CHANGED_ACTION` dead-man's switch using `AlarmManager.setExactAndAllowWhileIdle` anchored to monotonic `SystemClock.elapsedRealtime()` (`gpsDisabledAtElapsed` in `virat_prefs`, immune to manual device clock tampering, with `canScheduleExactAlarms()` guard + `GpsOffCheckReceiver` + `WorkManager` backup), calls `CookieManager.getInstance().removeAllCookies(null)` + `.flush()` natively alongside `notifyListeners("forceLogout", { reason })` and broadcast `com.devfinity.viratcrm.FORCE_LOGOUT` when GPS stays off >= 15 minutes; existing `tests/integration/location-tracking.test.ts` contracts in `@/lib/offline-location-queue` remain intact for web fallback tests unless explicitly superseded.
- **D-08:** `postgres-js` in `src/server/db/index.ts` configures `prepare: false` for Neon PgBouncer `-pooler`, bounded `max: 5` (serverless), `idle_timeout: 20`, `connect_timeout: 10`, and optional `@vercel/functions` `attachDatabasePool` so idle connections release quickly and allow Neon scale-to-zero after every 4-hour batch window.
- **D-09:** Drizzle schema indexes (`DB-OPT-02`) add all 35 missing FK indexes, composite `(role, feature_key)`, `(user_id, is_read, created_at)`, polymorphic `(entity_type, entity_id)`, functional `lower(email)` / `lower(employee_code)`, and sync the 3 missing `virat-crm_system_audit_logs` indexes using idempotent Drizzle SQL tested on Neon `dev` branch before `production`.
- **D-10:** `createTRPCContext` uses explicit column projection on `users` (excluding `password`), backs `systemSettings` (`cache:system_settings:global`) and `rolePermissions` (`cache:role_permissions:${role}`) in Upstash Redis (`ex: 300`, `redis.del` invalidation on update across all Vercel serverless instances with 1500ms fail-open DB fallback), and eliminates duplicate user re-queries in `users.getMe` and `storage.getFileUrl`.
- **D-11:** Heavy Neon routers migrate aggregation and filtering into SQL (`crm.getBranchCustomers` `LEFT JOIN ... GROUP BY`, `reports.getReportData` `DATE_TRUNC` + `GROUP BY`, `inventory.getLowStockItems` SQL `WHERE`, incremental `/api/cron/mileage`, bulk SQL in `maintenance.archiveStaleData` and `salesService`), while fixing `replacements.ts` and `leaves.ts` CTEs to join `virat-crm_user_managers`.
- **D-12:** Protected route lazy validation (`Layer B`) runs cleanly across Next.js Edge `middleware.ts` (wrapping `redis.exists("user:loc:${userId}")` with `1500ms` `AbortSignal.timeout` + `try/catch` failing open `NextResponse.next()` on transient Upstash network errors/timeouts) and tRPC `isAuthed`, failing open only if Upstash is unconfigured/unreachable and strictly returning `401 GPS_TIMEOUT_LOGOUT` when Redis returns `0`.
</decisions>

---

## 5. Failure Modes & Guardrails (Gravitas Adversarial Review)

| Risk / Failure Mode | Probability | Mitigation Strategy |
|---|---|---|
| False `GPS_TIMEOUT_LOGOUT` immediately after login before first ping completes | High | `D-04`: Seed `user:loc:${userId}` (`ex: 900`, `gpsPending: true`) on `/api/auth/login` for field `Employee` users and exempt `/api/telemetry/*`, `/api/auth/*`, and desktop roles (`Admin`, `Developer`, `Manager`). |
| Device clock drift wakes Neon early or outside the shared 45s global 4-hour window | High | `D-06`: Compute `serverClockOffsetMs = serverTime - System.currentTimeMillis()` from `/api/telemetry/ping` response and schedule sync delay as `nextSyncAt - adjustedNow`. |
| Android Doze or manual clock tampering bypasses 15-minute GPS-off dead-man check | Medium | `D-07`: Schedule via `AlarmManager.setExactAndAllowWhileIdle` anchored to monotonic `SystemClock.elapsedRealtime()` (`GpsOffCheckReceiver`), natively purge `CookieManager.getInstance().removeAllCookies(null)`, and check elapsed delta on `handleOnResume`. |
| Transient Upstash network latency/blip causes 500 outages across all middleware routes | Medium | `D-12`: Wrap `redis.exists` in `1500ms` `AbortSignal.timeout` (`retry: false`) + `try/catch` failing open (`NextResponse.next()`). |
| Concurrent Redis list read + delete drops newly staged points or orphans logged-out users | Medium | `D-05`: `POST /api/location/stage` adds `SADD active:staged_users` + 48h TTL; `batch-sync` drains all `active:staged_users` and trims only committed `N` items (`LTRIM key N -1`). |
| `LiveTeamMap` breaks or shows "Unknown Employee" if zero-Neon `GET /api/telemetry/live` lacks user profile fields | High | Store `{ firstName, lastName, employeeCode, role, branchId, ... }` inside `user:loc:${userId}` JSON payload on `/login` and `/api/telemetry/ping` (`D-03`), keeping Neon completely asleep on live map polls. |
| Schema migration / index creation fails or locks table on prod Neon branch | Medium | Test generated Drizzle migration on `dev` Neon branch first; use `CREATE INDEX IF NOT EXISTS` (`D-09`). |
| Upstash Redis credentials missing in local dev / unit test environment | Medium | Guard `src/lib/redis.ts` cleanly with typed env config (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), mock Redis in Vitest unit tests, and surface explicit `.env` setup requirement before `/gsd-execute-phase 61` (`D-12`). |

---

## 6. Verification Plan (Gravitas + Nyquist)
- Baseline recorded before planning: `pnpm tsc --noEmit` (clean) + `pnpm vitest run` (**7 test files, 58 tests passing**).
- Post-implementation gates:
  1. Unit tests verifying UTC 4-hour global alignment (`00/04/08/12/16/20h UTC`), deterministic jitter bounds (`[0, 45000)`), zero-Neon `/api/telemetry/ping` & `/api/telemetry/live` contracts, atomic `/api/location/stage` + `/api/location/batch-sync` merge/dedup, Layer B `401 GPS_TIMEOUT_LOGOUT` guard, cached permissions invalidation, SQL aggregation, and CTE manager authorization.
  2. Live SQL `EXPLAIN ANALYZE` verification on Neon `dev` branch confirming index scans on `role_permission`, `notification`, `daily_report`, and `system_audit_logs`.
  3. 4-hour Global Alignment Verification Checklist: confirm across two simulated/physical devices with distinct `userId`s and skewed client clocks that `nextSyncAt` maps to the exact same `Math.ceil(serverTime / 14_400_000) * 14_400_000` epoch + distinct `0–45s` jitter, zero `/api/location/batch-sync` requests fire during active stationary/moving 5–10m pings, overflow >100 routes only to Redis `/api/location/stage`, and Neon `employee_locations` receives a single bulk `INSERT` inside the 45-second global window.
  4. Full `pnpm tsc --noEmit && pnpm vitest run && pnpm build` + Android `gradlew.bat compileDebugJavaWithJavac` passing cleanly.
