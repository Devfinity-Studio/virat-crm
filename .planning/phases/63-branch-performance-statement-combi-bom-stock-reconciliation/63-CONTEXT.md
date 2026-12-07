# Phase 63 Context: Branch Performance Statement (BPS), Combi-Pack BOM & Stock Reconciliation

## Source Material
Based on the user-provided `BPS` + `SRs ` Excel workbook (`BRANCH PERFORMANCE STATEMENT` for Ahmedabad):
- **2 Sheets:** `SRs ` (Sales Representative monthly breakdown) and `BPS` (Branch Performance Statement rolled up by GC/GL & Manager + Office Sales + Branch Totals).
- **Product Divisions:**
  1. **Plants:** 16 varieties (Teak Tissue Culture, Mahogany, Lemon, Guava, Sandalwood, Red Chandan, Mango, Coconut, Sitafal, Amla, Mango Small, Apple Ber, Orange, Chiku, Anjir, Khare) with `Single`, `Disc`, `Bulk`, `Total`, and `Free` columns.
  2. **Single Products:** Individual agro-inputs (`JP`, `DP`, `Dharani`, `Dhanik`, `Dhanus`, `Vijaya CMS`, `Vijetha Prom`, `Khass`, `Vingro G`, `Vijaya 666`, etc.).
  3. **Combination Products (Combi Packs):** Bundled packs (`JP + VL + DP`, `Kazana + VL + DP`, `Vijaya 999`, `Naval + Khaniza`, etc.) with pack-level points & pricing.
- **Stock Reconciliation (BOM Explosion):** Combi Packs explode into underlying physical SKU quantities (`Jupitor 2L/1L/500ml`, `Vingro L 3L/2L/1L`, `Leader`, `Dhanraj 200g–10Kg`, etc.) for accurate inventory deduction and stock reconciliation.
- **KPIs, Ratios & Productivity:** `Group`, `SRs`, `PMD`, `Avg PMD P/G = PMD / 30 / Group`, `Demos` (`customer_visits`), `Points = SUM(qty * pointsPerQty)`, `Cust.`, `D/C`, `D/S`, `P/C`, and per-head productivity (`Demos`, `Points`, `Revenue`, `Cust` divided by `Avg PMD P/G`), plus `Closing Stock`.

## Architectural Decisions
1. **Normalized BOM Table (`virat-crm_product_component`):** Store Combi-Pack recipes in PostgreSQL rather than hardcoded spreadsheet formulas so Admins can add/edit Combi Packs in `/products` without code changes.
2. **Fail-Safe Division & Non-Combo Compatibility:** Existing products default to `productType = 'single'` and `pricingTier = 'single'` so all existing sales/inventory flows remain 100% backward-compatible.
3. **ExcelJS Export (`src/lib/bps-excel.ts`):** Reuse the already-installed `exceljs` (`^4.4.0`) package to generate the 2-sheet (`SRs ` + `BPS`) `.xlsx` workbook with frozen panes, grouped headers, and live formulas.
