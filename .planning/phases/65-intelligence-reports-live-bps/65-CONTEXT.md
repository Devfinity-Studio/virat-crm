# Phase 65: Live Intelligence Reports, BPS Matrix & Dynamic Sales/Replacement/Advance Calculations

## Context & User Request
- Fix the **Intelligence Reports** tab (`/admin/reports`) so **Performance Overview** displays actual calculated data from the database (including the corrected & seeded `Sep'26` Ahmedabad data) instead of hardcoded/stale values.
- Move **Branch Performance (BPS)** ahead in the tab order.
- Ensure the summary cards above show actual calculated data.
- Ensure all three sub-view buttons (**BPS Matrix**, **SRs Breakdown**, and **BOM Stock Recon**) actually calculate and display live data.
- Ensure any new sales entries, replacements, advances, etc. are appended correctly and reflected dynamically in the report calculations.

## Key Files to Inspect During Planning
- `src/app/admin/reports/page.tsx`
- `src/app/admin/reports/BpsReportTab.tsx`
- `src/server/api/routers/reports.ts` (and related BPS/sales/replacement/advance queries)
- `src/lib/bps-excel.ts`
