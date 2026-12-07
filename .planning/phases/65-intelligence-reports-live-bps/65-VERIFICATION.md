# Phase 65 Verification: Live Intelligence Reports, BPS Matrix & Dynamic Sales/Replacement/Advance Calculations

- **Status:** PASSED
- **Typecheck (`pnpm tsc --noEmit`):** Exit code `0`
- **Unit & Integration Tests (`pnpm vitest run`):** `14` test files passed (`83` tests passed, `0` failed)

## Verified Changes
- **Backend Live Aggregation ([reports.ts](file:///E:/work/virat-crm/src/server/api/routers/reports.ts), [bpsService.ts](file:///E:/work/virat-crm/src/server/lib/services/bpsService.ts)):**
  - `getReportData` filters sales by `COALESCE(orderDate, createdAt)`, matches both `sales.userId` and `saleAssignments.userId`, deduplicates by `sale.id`, includes `collected` / `advances` / `replacements` / `pmd`, and computes real YoY `growthPct`.
  - `computeBpsMatrix` & `getBranchPerformanceStatement` include monthly `replacements`, `replacementItems` (with BOM explosion into `stockReconciliation.replacedQty`), `advancePaymentAmount` / `receivedAmount` / `balanceAmount`, and groups/SRs with PMD/demo activity even with `0` sales.
  - Added `getAvailableBpsMonths` so the UI surfaces and auto-selects populated months (e.g. `2026-09`).
- **UI & Cache Invalidation ([page.tsx](file:///E:/work/virat-crm/src/app/admin/reports/page.tsx), [BpsReportTab.tsx](file:///E:/work/virat-crm/src/app/admin/reports/BpsReportTab.tsx)):**
  - Moved **Branch Performance (BPS)** to the first & default tab (`activeTab = "bps"`), defaulted Admin Overview scope to `branch` (`preset = "all"`), wired all Overview KPI cards + Yearly Snapshot growth, and fixed `â‚¹` mojibake.
  - Wired `BpsReportTab.tsx` KPI cards and `BPS Matrix` / `SRs Breakdown` / `BOM Stock Recon` sub-views with live revenue/advances/balance/replacements metrics and one-click `Data Months` pills.
  - Added `utils.reports.invalidate()` to sales, advances, and replacement create/update/delete/status mutations.
