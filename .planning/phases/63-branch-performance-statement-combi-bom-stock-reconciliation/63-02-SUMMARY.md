---
phase: 63
plan: 02
status: complete
wave: 2
---

# Phase 63 Plan 02 Summary: BOM Inventory Deduction, Product Master API & BPS Aggregation Engine

## Delivered
- Updated [`src/server/lib/services/salesService.ts`](file:///e:/work/virat-crm/src/server/lib/services/salesService.ts) with `resolveExplodedStockItems` and wired BOM-exploded physical SKU stock deduction/restoration into `decrementInventoryStock` and `restoreInventoryStock`.
- Updated [`src/server/api/routers/sales.ts`](file:///e:/work/virat-crm/src/server/api/routers/sales.ts) (`createSale`, `updateSale`, `updateSaleStatus`, `deleteSale`) to persist `pricingTier` and log BOM-exploded `inventoryTransactions`.
- Updated [`src/server/api/routers/inventory.ts`](file:///e:/work/virat-crm/src/server/api/routers/inventory.ts) (`getProducts`, `addProduct`, `updateProduct`, `getStockReconciliation`) to manage `productType`, tier prices, and Combi-Pack BOM components.
- Built [`src/server/lib/services/bpsService.ts`](file:///e:/work/virat-crm/src/server/lib/services/bpsService.ts) (`computeBpsMatrix`) and exposed `getBranchPerformanceStatement` in [`src/server/api/routers/reports.ts`](file:///e:/work/virat-crm/src/server/api/routers/reports.ts).
- Added integration tests in [`tests/integration/bps-bom.test.ts`](file:///e:/work/virat-crm/tests/integration/bps-bom.test.ts).
