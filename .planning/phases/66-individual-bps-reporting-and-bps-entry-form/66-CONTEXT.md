# Phase 66: Individual BPS Reporting Format & Admin Add BPS Entry Form

## Context & User Request
1. **Individual Reporting Tab (`Performance Overview` -> `Individual`):**
   - Scan the `BPS` sheet structure from the Excel workbook (`Sl`, `GC/GL`, `Manager`, `PMD`, `Avg PMD/G`, `Demos`, Plant tiers `Single/Disc/Bulk/Free`, `Single Products`, `Combi Products`, `Total Units`, `Free Units`, `Plants Revenue`, `Others Revenue`, `Total Revenue`, `Points`, `Customers`, ratios `D/C`, `D/S`, `P/C`, and productivity per head).
   - Display individual employee/SR entries in that exact BPS format inside **Performance Overview** when `scope === "individual"`.
2. **Add BPS Entry Form on BPS Page (`BpsReportTab.tsx`):**
   - Add an **Add BPS Entry** button and form on the BPS page.
   - Allow Admin to pick **Date / Month**, **Branch**, **SR / Employee**, **PMD**, **Demos**, **Customers**, **Advance / Received / Balance**, and **Product quantities** (Plants by Single/Disc/Bulk/Free tier, Singles, Combos).
   - Auto-calculate and display all derived fields live (`Total Units`, `Free Units`, `Plants Rev`, `Others Rev`, `Total Rev`, `Points`, `D/C`, `D/S`, `P/C`, `Productivity/Head`).
   - Saving appends the entry to the database (`sales` + `sale_items`, `daily_reports`, `customer_visits`, and BOM `inventory` deduction) for that date/month and updates all BPS & Individual Overview totals immediately.

## Key Files
- `src/app/admin/reports/page.tsx`
- `src/app/admin/reports/BpsReportTab.tsx`
- `src/server/api/routers/reports.ts`
- `src/server/lib/services/bpsService.ts`
