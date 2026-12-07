# Phase 61: Database Optimizer & Neon Scale-to-Zero Architecture — Research

**Phase:** 61 (`database-optimizer`)
**Researched:** 2026-12-02
**Methodology:** Gravitas Deep Reconnaissance + Neon Postgres Telemetry (`soft-shape-80876427`)

---

## 1. Executive Synthesis & Neon Scale-to-Zero Math

Neon compute bills actively whenever any connection executes a query and stays awake for a **5-minute idle suspension timeout** afterward. With field employees actively moving or pinging every 1–5 minutes, every write (`LocationService.java` every movement / 5 min, `location-engine.ts` every 60s, `LocationTrackerProvider.tsx` every 30s, `monitoring/check` every 15m) plus Admin Live Map polling (`LiveTeamMap.tsx` every 12s, `DashboardView.tsx` every 30s) previously kept Neon compute awake **24/7**.

Moving live location & presence to **Upstash Redis** (`@upstash/redis` REST HTTP) and synchronizing all field cold-storage writes to **fixed UTC 4-hour server boundaries** (`00:00`, `04:00`, `08:00`, `12:00`, `16:00`, `20:00` UTC + deterministic `0–45_000` ms user jitter) collapses all device Neon writes into one 45-second window every 4 hours, letting Neon compute scale to zero for **~3 hours 54 minutes per 4-hour cycle** (assuming no interactive CRM requests during off-hours, and dramatically reducing active billing during low-concurrency windows).

---

## 2. Verified Current Codebase Inventory & Behavior

### 2.1 Database Driver & Schemas
- `src/server/db/index.ts` (lines 1–18): Instantiates `postgres(env.DATABASE_URL)` with default `postgres-js` settings against a Neon `-pooler` connection string (`sslmode=require`), lacking `prepare: false` (required by PgBouncer transaction pooling), serverless `max` connection caps, `idle_timeout`, and `connect_timeout`.
- `src/server/db/schema/systemAuditLogs.ts` (lines 36–38): Declares 3 indexes (`event_type`, `created_at`, `user_id`) absent in Neon `pg_indexes`.
- 35 unindexed FK columns across 17 schema tables verified via `pg_constraint` vs `pg_index` (listed in `61-CONTEXT.md` Section 2).

### 2.2 Auth, Middleware & Environment
- `package.json`: Uses `pnpm@11.3.0`, Next `^15.2.3`, `@capacitor/* ^8.4.2`, `postgres ^3.4.4`, `drizzle-orm ^0.41.0`, `@trpc/server ^11.17.0`. **`@upstash/redis` is not yet installed.**
- `src/env.js` & `.env.example`: Currently have no `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` validation entries (`emptyStringAsUndefined: true`).
- `src/middleware.ts`: Uses Edge-compatible `jose` (`decrypt`) for session/Bearer auth; currently passes `/api/trpc`, `/api/rest`, `/api/health`, `/api/app-version`, `/api/location/batch-sync`, and `/api/location/emergency-revoke` straight through via `publicPaths`.
- `src/app/api/auth/login/route.ts`: Sets `session` HTTP-only cookie + returns bearer `token`, and upserts `employeeTrackingStatus` (lines 338–356). Crucial race finding: right after `/login` redirects to `/`, the React tree fires `api.users.getMe` before telemetry startup finishes — seeding `user:loc:${userId}` (`ex: 900`, `gpsPending: true`) on login prevents false `401 GPS_TIMEOUT_LOGOUT` on first load.
- `src/server/api/trpc.ts`: `createTRPCContext` (lines 18–54) fetches `users` with `SELECT *` (including `password`) + `systemSettings` (`"global"`) on every request; `featureProtectedProcedure` (lines 159–223) runs an extra uncached `rolePermissions` DB query on every call.

### 2.3 Telemetry, Location Routes & Live Map
- `src/app/api/location/batch-sync/route.ts`: Authenticates via cookie/Bearer, rejects offline points older than `MAX_OFFLINE_BUFFER_AGE_MS = 20 * 60 * 1000` (`SKEW_ALLOWANCE_MS = 30 * 1000`), and writes straight to Neon `employeeLocations`, `employeeTrackingStatus`, `users`, `adminAlerts`, `systemAuditLogs`.
- `src/app/api/monitoring/check/route.ts`: Cron endpoint querying `users` for `lastActiveAt < 15m`.
- `src/server/api/routers/location.ts`:
  - `getLiveTeam` (lines 309–451): Queries `users`, `employeeTrackingStatus`, and unbounded `employeeLocations`, returning `{ id, firstName, lastName, employeeCode, email, profilePhoto, role, branchId, tracking: { lastLatitude, lastLongitude, lastAccuracy, lastHeading, lastSpeed, lastUpdatedAt, locationPermissionStatus, isOnline, isLockedOut, lockoutReason, statusBadge } }`.
  - `getEmployeeTodayRoute` (lines 457–522): Cold-storage route playback from `employeeLocations` (should remain Neon-backed since historical route inspections are explicit admin cold-storage actions, **not** periodic polls).
- `src/app/admin/live-map/page.tsx`: Server component line 11 calls `await api.location.getLiveTeam()` on page load!
- `src/app/_components/maps/LiveTeamMap.tsx`: Lines 75–83 poll `api.location.getLiveTeam` every `12_000` ms and `getAdminAlerts` every `10_000` ms. Expects exact `tracking` + profile shape.
- `src/app/_components/dashboard/DashboardView.tsx`: Line 72 polls `getLiveTeam` every `30_000` ms only for `.length`.

### 2.4 Android Native Capacitor 8 Plugin & Foreground Service
- `android/app/build.gradle`: Has `play-services-location` and `capacitor-android`, lacks `androidx.work:work-runtime` (needed alongside Doze-proof `AlarmManager.setExactAndAllowWhileIdle` fallback).
- `android/variables.gradle` & `android/app/src/main/AndroidManifest.xml`: `targetSdkVersion = 36` (`compileSdkVersion = 36`, `minSdkVersion = 24`). Calling `AlarmManager.setExactAndAllowWhileIdle` on API 31+/36 requires `<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />`, runtime `alarmManager.canScheduleExactAlarms()` guard (falling back to `setAndAllowWhileIdle` if ungranted), plus a static exported=`false` `<receiver>` (`GpsOffCheckReceiver`) so alarms fire even when `MainActivity`/WebView is suspended or killed!
- `android/app/src/main/java/com/devfinity/viratcrm/BackgroundLocationGuardPlugin.java`: Currently exposes permission/battery/service/lockout helpers over `"virat_prefs"` `SharedPreferences`. Does **not** yet listen to `PROVIDERS_CHANGED_ACTION`, track monotonic `SystemClock.elapsedRealtime()` `gpsDisabledAtElapsed`, schedule Doze-proof `AlarmManager.setExactAndAllowWhileIdle` checks, natively call `CookieManager.getInstance().removeAllCookies(null)` on expiry, or emit `notifyListeners("forceLogout", ...)`.
- `android/app/src/main/java/com/devfinity/viratcrm/LocationService.java`: Hardcodes `SERVER_URL = "https://virat-crm.vercel.app/api/location/batch-sync"` (line 59) and `CUTOFF_20_MINUTES_MS` (line 61); triggers `triggerBatchUpload()` on every 25m movement (`#L280`) and 5-min heartbeat (`#L252`). Already registers `PROVIDERS_CHANGED_ACTION` (`#L190-L204`) and uses `LocationDatabaseHelper.java`.
- `android/app/src/main/java/com/devfinity/viratcrm/LocationDatabaseHelper.java`: Manages SQLite `virat_location_queue.db` (`location_queue` table, `getCount`, `getBatch`, `deleteBatch`, `purgeAll`).

---

## 3. Architectural Alternatives Considered (Gravitas)

### Alternative A: Sync Telemetry Model (`AlarmManager.setExactAndAllowWhileIdle` + `elapsedRealtime()` + `CookieManager` vs `WorkManager` / Wall-Clock Only)
- **Chosen (`D-07`):** Doze-proof `AlarmManager.setExactAndAllowWhileIdle` anchored to monotonic `SystemClock.elapsedRealtime()` (`15 * 60 * 1000L`, immune to manual device clock tampering, backed by `<receiver>` `GpsOffCheckReceiver` + `WorkManager` / `handleOnResume` fallback), wiping WebView session cookies natively via `CookieManager.getInstance().removeAllCookies(null)` + `.flush()` AND emitting `forceLogout`.
- **Rejected:** `System.currentTimeMillis()` timestamps + JS/non-idle `WorkManager` — users could advance/rewind the system clock or Android OEM Doze could defer execution, and `notifyListeners("forceLogout")` alone cannot clear HTTP cookies when WebView is suspended.

### Alternative A2: Middleware Fail-Open vs Fail-Closed on Upstash Network Blips
- **Chosen (`D-12`):** Wrap Layer B `redis.exists("user:loc:${userId}")` in `src/middleware.ts` with `AbortSignal.timeout(1500)` (`retry: false`) + `try/catch` failing open (`NextResponse.next()`) on transient Upstash network errors/timeouts so CRM availability never collapses into 500 outages.
- **Rejected:** Unbounded blocking Upstash calls in `middleware.ts` — Upstash default retries or transient edge DNS latency would stall/500 every protected route.

### Alternative A3: Distributed Upstash Redis Config Cache vs In-Process Memory Cache
- **Chosen (`D-10`):** Store `systemSettings` (`cache:system_settings:global`) and `rolePermissions` (`cache:role_permissions:${role}`) in Upstash Redis (`ex: 300`) with `redis.del(...)` invalidation on updates + 1500ms timeout/DB fallback.
- **Rejected:** Process-local Map cache — Vercel serverless spawns isolated isolates where toggling a permission on one function instance would leave sibling instances serving stale state for up to TTL duration.

### Alternative B: Profile Metadata in Redis Live Map (`GET /api/telemetry/live`)
- **Chosen (`D-03`):** Embed minimal non-sensitive user display fields (`firstName`, `lastName`, `employeeCode`, `role`, `branchId`, `profilePhoto`) inside `user:loc:${userId}` JSON (populated on `/login` and `/api/telemetry/ping`).
- **Rejected:** Querying Neon `users` table during `GET /api/telemetry/live` or maintaining a separate Neon roster cache on every map poll — querying Neon violates the zero-Neon constraint on admin live-map viewing and would wake compute every 12 seconds!
- **Rejected Alternative 2:** Storing profile photo base64 blobs in Redis — only pass URL/short ref (`profilePhoto` URL) if present, never binary payloads.

### Alternative C: Global 4-Hour Window Coordination
- **Chosen (`D-02`, `D-06`):** Pure stateless deterministic server computation (`Math.ceil(serverTime / FOUR_HOURS_MS) * FOUR_HOURS_MS + deterministicJitter(userId, 45_000)`) returned on every `/api/telemetry/ping` and `/api/location/batch-sync`, paired with client `serverClockOffsetMs` correction.
- **Rejected:** Storing global batch schedules in Postgres or relying on client `System.currentTimeMillis()` — client clock skew across Android phones can reach minutes/hours and break the single 45-second Neon wake window.

### Alternative D: Global Overflow Staging Drain (`active:staged_users` + 48h TTL)
- **Chosen (`D-05`):** Offload intermediate SQLite buffers (`>= 100` points before `nextSyncAt`) to Redis list `sync:staging:${userId}` (`ex: 172_800` / 48h) + `SADD active:staged_users ${userId}` via `POST /api/location/stage`, and globally drain ALL members of `active:staged_users` during `POST /api/location/batch-sync` whenever Neon wakes so mid-window logouts or connectivity drops never orphan staged breadcrumbs in Redis.
- **Rejected:** Draining only caller's `sync:staging:${session.userId}` in `batch-sync` — employees who logged out or lost signal before the 4-hour tick would leave breadcrumbs trapped in Redis until TTL expiry.
- **Rejected Alternative 2:** Writing overflow directly to Neon or dropping points >100 in SQLite — writing wakes Neon randomly; dropping loses route audit trails.
