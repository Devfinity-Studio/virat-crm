---
status: resolved
trigger: "/gsd-debug the search bar on the sales register is not working properlu it just loads into a skeleton after typing the first digit."
created: 2026-12-14T23:04:01+05:30
updated: 2026-12-14T23:12:00+05:30
---

## Symptoms
- Typing the first character into the Sales Register (`/sales`) search input caused the entire page to unmount into `<RoutePageSkeleton />` and threw PostgreSQL error `invalid reference to FROM-clause entry for table "virat-crm_sale"` on `sales.getSales`.

## Root Causes
1. `src/app/sales/page.tsx` and `src/app/advances/page.tsx` wrapped the entire page content (including the search `<Input>`) in `<PageWrapper isLoading={isLoading}>` without `placeholderData: (previousData) => previousData` on `useInfiniteQuery`. When `debouncedSearch` changed after typing the first character, `isLoading` switched to `true` and unmounted the entire view into a full-page skeleton.
2. `src/server/api/routers/sales.ts` (`sales.getSales`) used correlated `exists()` subqueries referencing `sales.id`, `sales.userId`, `sales.managerId`, and `sales.branchId` inside `ctx.db.query.sales.findMany(...)`. Because Drizzle's relational query builder aliases `"virat-crm_sale"`, PostgreSQL rejected those references with `invalid reference to FROM-clause entry for table "virat-crm_sale"`.

## Resolution
- Updated [page.tsx](file:///e:/work/virat-crm/src/app/sales/page.tsx) and [page.tsx](file:///e:/work/virat-crm/src/app/advances/page.tsx): removed `isLoading={isLoading}` from `<PageWrapper>`, added `placeholderData: (previousData) => previousData` to `api.sales.getSales.useInfiniteQuery`, and added a non-disruptive `isFetching && !isLoading` spinner inside the search box.
- Replaced correlated `exists()` subqueries in [sales.ts](file:///e:/work/virat-crm/src/server/api/routers/sales.ts) (`getSales` search filter and Employee assignment filter) with non-correlated `inArray()` subqueries.

## Verification
- `pnpm tsc --noEmit` exited `0`; `pnpm vitest run` passed all `20` test files (`102 passed`).
- `pnpm run build:vinext` succeeded (`built in 4.74s`).
- Headless Chrome verification on `vite preview` (`/sales`) confirmed typing the first character (`"1"`) kept input focus (`stillFocused: true`) with `0` skeletons and `20` rows, and typing `"zzzzz"` updated cleanly to `No Sales Found` (`rowCount: 0`) with `0` console/runtime/tRPC errors.
- Deployed prebuilt Worker `virat-crm` with `--secrets-file .env.prod`.
