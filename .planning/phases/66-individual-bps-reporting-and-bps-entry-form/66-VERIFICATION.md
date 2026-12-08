# Phase 66 Verification: Individual BPS Reporting Format & Admin Add BPS Entry Form

- **Status:** PASSED
- **Typecheck (`pnpm tsc --noEmit`):** Exit code `0`
- **Unit & Integration Tests (`pnpm vitest run`):** `14` test files passed (`83` tests passed, `0` failed)

## Verified Changes
- **Backend ([bpsService.ts](file:///E:/work/virat-crm/src/server/lib/services/bpsService.ts), [reports.ts](file:///E:/work/virat-crm/src/server/api/routers/reports.ts)):**
  - Extended `BpsSrRow` with `avgPmdPerGroup`, `ratios` (`dToC`, `dToS`, `pToC`), and `productivityPerHead`, and returned `individualBps` + `bpsCatalog` from `reports.getReportData` when `scope === "individual"`.
  - Added `branchId` to `reports.getSelectableUsers` for branch-filtered SR selection.
  - Added Admin/Developer `reports.createBpsEntry` mutation that server-calculates tier rates & points, inserts `sales` + `saleItems`, deducts BOM physical SKUs from `inventory`, inserts distinct `dailyReports` dates (`PMD`), and inserts `customerVisits` (`Demos`) atomically.
- **Frontend ([page.tsx](file:///E:/work/virat-crm/src/app/admin/reports/page.tsx), [BpsReportTab.tsx](file:///E:/work/virat-crm/src/app/admin/reports/BpsReportTab.tsx)):**
  - Added **Individual BPS Sheet** panel in `Performance Overview` (`scope === "individual"`) rendering PMD, Avg PMD, Demos, Customers, Ratios (`D/C`, `D/S`, `P/C`), Productivity/Head, Plants (`Single`/`Disc`/`Bulk`/`Free`/`Total`), Singles, and Combos.
  - Added **Add BPS Entry** button & modal in `BpsReportTab.tsx` with live auto-calculated preview (`Paid/Free Units`, `Plants Rev`, `Others Rev`, `Total Rev`, `Points`, `Balance`, `Avg PMD`, `D:C`, `P:C`) that persists to the selected date/month and invalidates all report queries.
