---
phase: 61
plan: 04
status: complete
wave: 3
requirements: [DB-OPT-04, DB-OPT-05, DB-OPT-06, DB-OPT-08]
---

# Plan 61-04 Summary: SQL/N+1/CTE Optimization & Zero-Neon Live Map Migration

- Migrated `src/app/_components/maps/LiveTeamMap.tsx`, `src/app/admin/live-map/page.tsx`, and `src/app/_components/dashboard/DashboardView.tsx` off Neon `api.location.getLiveTeam` onto zero-Neon Upstash Redis `/api/telemetry/live` & `readLiveTelemetryFromRedis()`.
- Updated `src/server/api/routers/heartbeat.ts` (`pulse`) to refresh Redis `ex: 900` without Neon hot writes; decommissioned Neon `users` 15-min disconnect polling in `src/app/api/monitoring/check/route.ts`; bounded `location.ts` `getLiveTeam` fallback to trailing 24h (`limit: 500`).
- Consolidated notification polling onto `notifications.getUnreadCount` (`NotificationBell.tsx`) and new `notifications.getUnreadSummary` (`DashboardLayout.tsx`, `notifications.ts` bounded to `limit: 50`), and lengthened `BottomNav.tsx` alert poll to `60s`.
- Eliminated `crm.ts` `getBranchCustomers` N+1 loop via single `GROUP BY` query; fixed `replacements.ts` and `leaves.ts` recursive CTEs to join `virat-crm_user_managers`; pushed `inventory.getLowStockItems` threshold filtering into SQL; replaced `maintenance.archiveStaleData` loop with bulk `INSERT ... SELECT`; scoped `/api/cron/mileage` to trailing 48h with bulk upsert; paginated/projected `/api/rest/sales`.
- Verified `tests/integration/db-query-optimization.test.ts` (3/3 tests passing).
