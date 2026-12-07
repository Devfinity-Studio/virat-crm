---
phase: 63
plan: 01
status: complete
wave: 1
---

# Phase 63 Plan 01 Summary: Schema, Neon DDL & Combi-Pack BOM Service

## Delivered
- Extended [`src/server/db/schema/products.ts`](file:///e:/work/virat-crm/src/server/db/schema/products.ts) with `productType` (`plant | single | combo`), `discPrice`, `bulkPrice`, and `unitLabel`.
- Created [`src/server/db/schema/productComponents.ts`](file:///e:/work/virat-crm/src/server/db/schema/productComponents.ts) (`virat-crm_product_component` + indexes + Drizzle relations) and exported it in [`src/server/db/schema/index.ts`](file:///e:/work/virat-crm/src/server/db/schema/index.ts).
- Extended [`src/server/db/schema/saleItems.ts`](file:///e:/work/virat-crm/src/server/db/schema/saleItems.ts) with `pricingTier` (`single | disc | bulk | free`).
- Applied DDL migrations to both Neon `dev` (`br-falling-dawn-ai2d3a5d`) and `production` (`br-tiny-darkness-aid5zfky`) branches.
- Implemented `explodeSaleItemsToPhysicalSkus` and `resolvePricingTier` in [`src/server/lib/services/bomService.ts`](file:///e:/work/virat-crm/src/server/lib/services/bomService.ts).
