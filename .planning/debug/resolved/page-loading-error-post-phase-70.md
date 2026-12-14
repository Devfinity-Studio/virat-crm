---
status: resolved
trigger: "/gsd-debug page loading error fix that"
created: 2026-12-14T22:05:00+05:30
updated: 2026-12-14T22:30:00+05:30
---

## Symptoms
- Home `/` threw `Error: No QueryClient set, use QueryClientProvider to set one` at `HydrationBoundary` (`HydrateClient`), triggering Vinext's page error screen (`"This page couldn't load — Reload to try again, or go back"`) in dev and `Minified React error #418` hydration mismatch in production `dist/`.
- `DesktopSidebar.tsx` and `FeatureGate.tsx` triggered React `#418` hydration mismatches when client queries resolved before hydration finished.
- `sales.getSales` and `sales.getSale` failed with PostgreSQL 400 (`column sales_items.product_name does not exist`) on `/sales`, `/sales/new`, `/sales/[id]/edit`, and `/advances`.
- `reports.getMileageReport` (`rows.map is not a function`) and `reports.getAvailableBpsMonths` (`o is not iterable`) failed in Workers `drizzleNeonHttp` because `db.execute()` returns `{ rows: [...] }` rather than a bare array.
- `/sw.js` and `/icon-192.png` returned `404` on every route.

## Root Causes
1. `src/app/page.tsx` wrapped `<DashboardLayout>` in `<HydrateClient>` from `@trpc/react-query/rsc` with un-awaited `void api.*.prefetch()` calls, splitting `@tanstack/react-query` context across RSC/Vite optimized chunks and racing SSR dehydration.
2. `DesktopSidebar.tsx`, `BottomNav.tsx`, `FeatureGate.tsx`, and `DashboardView.tsx` conditionally rendered role/permission-gated elements directly from `useQuery` without a `mounted` guard.
3. `virat-crm_sale_item` in Neon DB lacked the 4 override columns (`product_name`, `brand`, `unit`, `hsn_code`) added to `src/server/db/schema/saleItems.ts` in commit `169d18e`.
4. `src/server/api/routers/reports.ts`, `src/server/lib/reports.ts`, `src/server/api/routers/hierarchy.ts`, `src/server/api/routers/leaves.ts`, and `src/server/api/routers/replacements.ts` assumed `db.execute()` returned an array instead of normalizing `{ rows }` vs array.
5. `src/server/api/routers/users.ts` (`getUserById`) used CommonJS `require("@/server/db/schema/userDocuments")`.
6. `@serwist/next` removed `public/sw.js` during Vite builds and `manifest.json`/`layout.tsx` pointed to missing `/icon-192.png` / `/icon-512.png`.

## Resolution
- Removed `<HydrateClient>` and un-awaited `prefetch()` calls from `src/app/page.tsx`.
- Added `mounted` hydration guards to `DesktopSidebar.tsx`, `BottomNav.tsx`, `FeatureGate.tsx`, and `DashboardView.tsx`.
- Added shared `extractExecuteRows()` helper in `src/server/lib/db-utils.ts` (re-exported from `src/server/db/index.ts`) with unit tests in `tests/unit/db-utils.test.ts`, and applied it across all `db.execute()` row consumers.
- Converted `userDocuments` in `src/server/api/routers/users.ts` to a top-level ESM import.
- Added `product_name`, `brand`, `unit`, `hsn_code` to `"virat-crm_sale_item"` in Neon DB (`ADD COLUMN IF NOT EXISTS`).
- Pointed PWA icons in `src/app/layout.tsx` and `public/manifest.json` to `/androidLogo.png`, and added `src/app/sw.js/route.ts` to serve `/sw.js` with `200` and purge legacy caches.

## Verification
- `pnpm tsc --noEmit` -> exit `0`
- `pnpm vitest run` -> `20 passed (20)`, `102 passed (102)`
- `pnpm run build:vinext` -> exit `0`
- Headless Chrome verification on `vite preview` (`dist/`) confirmed `[OK]` with zero console/page/hydration/SQL errors across all 23 static routes, dynamic routes (`/sales/4/edit`, `/admin/users/[id]`, `/reports/field-support`), and SPA navigation clicks.
- Deployed prebuilt Worker to Cloudflare (`virat-crm`, Version `c328f7ab-79d1-42a0-aecf-37a7ed15edbf`).
