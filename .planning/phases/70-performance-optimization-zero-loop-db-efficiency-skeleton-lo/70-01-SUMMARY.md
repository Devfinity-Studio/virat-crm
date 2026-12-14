# Phase 70-01 Summary: Zero-Loop DB Efficiency, Redis Caching & SQL Batching

## Changes Implemented
- **Redis Caching & Cache Invalidation (`src/lib/redis.ts`, `src/server/lib/config-cache.ts`, `src/server/api/trpc.ts`):**
  - Added `getCachedUserContext` (60s TTL + Date revival, excluding `password`) and `invalidateUserContextCache` wired into all user mutation sites (`users.ts`, `developer.ts`, `auth/login/route.ts`, `location.ts`, `location/batch-sync/route.ts`).
  - Added `getCachedUnreadSummary` / `invalidateUnreadSummaryCache` and `getCachedAdminAlerts` / `invalidateAdminAlertsCache`.
  - Eliminated `getCachedRolePermission` per-key Neon fallback when the role permissions map is populated.
  - Updated `createTRPCContext` to load user context and system settings concurrently from Redis-backed helpers; updated `app-version/route.ts`, `permissions.ts`, and `notifications.ts` to read Redis caches cleanly.
- **Zero-Loop Client Query & SW Tuning (`src/trpc/query-client.ts`, `src/app/sw.ts`, layout & feature components):**
  - Configured React Query with `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, `staleTime: 60_000`, `gcTime: 10 * 60_000`, plus `5 * 60_000` `staleTime` on high-frequency static/semi-static hooks (`getMe`, `getForRole`, `getUsersForDropdown`, `getBranches`).
  - Switched `/api/trpc` in `src/app/sw.ts` from `StaleWhileRevalidate` to `NetworkOnly`.
  - Replaced aggressive background polls with visibility-gated `120s`–`180s` intervals in `DashboardLayout`, `NotificationBell` (consolidated onto `getUnreadSummary`), `BottomNav` (mounted on mobile viewport only via `matchMedia`), and `LiveTeamMap`. Added a 15-minute visibility cooldown on `AppVersionGate`, restricted `LocationTrackerProvider` auto-start to `Employee` role, and gated `admin/developer` polling behind an opt-in Auto-Refresh `<Switch>` (OFF by default).
- **SQL Parallelization, Batching, Projections & Bounds:**
  - Introduced `src/server/lib/user-projections.ts` (`SAFE_USER_RELATION_COLUMNS`, `SAFE_USER_COMPACT_COLUMNS`) and applied it across `sales.ts`, `leaves.ts`, `replacements.ts`, `fieldSupport.ts`, `crm.ts`, `users.ts`, and export routes to strip `password` hashes and auth lockout internals.
  - Parallelized `analytics.ts` (`getWorkforceSummary`), `salesService.ts`, `sales.ts`, `reports.ts` (`reverseGeocode` chunks of 5, scoped `customerVisits`), `location.ts` (`getLiveTeam`), `batch-sync/route.ts`, and `users.ts` (`bulkImportSrEmployees`).
  - Replaced `admin/live-map` row-scan length calculation with `count(*)` SQL aggregation and batched admin notifications in `monitoring.ts` and `alerts.ts`.

## Verification
- `pnpm tsc --noEmit` exited 0.
- `pnpm vitest run`: all 19 test files (99 tests), including new unit tests in `tests/unit/cache-and-batch.test.ts`, passed.
