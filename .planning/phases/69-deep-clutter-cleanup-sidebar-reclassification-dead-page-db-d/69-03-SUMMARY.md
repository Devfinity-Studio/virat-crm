---
phase: 69-deep-clutter-cleanup-sidebar-reclassification-dead-page-db-d
plan: 03
status: complete
---

# Summary 69-03: Excess DB Table Cleanup & Dead Router Removal

- Replaced empty `performanceSnapshots` fallback queries for `preset === "all"` in `src/server/api/routers/analytics.ts` with direct live `sales` SQL queries.
- Deleted `src/server/api/routers/maintenance.ts`, removed `maintenance` from `src/server/api/root.ts`, removed unused transfer procedures from `src/server/api/routers/inventory.ts`, removed dead schema modules (`performance.ts`, `archive.ts`, `stockTransfers.ts`) from `src/server/db/schema/index.ts`, and updated `tests/integration/db-query-optimization.test.ts`.
- Verified `0` rows and dropped 6 excess/unreferenced Neon Postgres tables on project `soft-shape-80876427` (`virat-crm_breadcrumbs`, `virat-crm_location_logs`, `virat-crm_replacements_archive`, `virat-crm_sales_archive`, `virat-crm_performance_snapshots`, `virat-crm_stock_transfer`), leaving 32 active schema tables.
