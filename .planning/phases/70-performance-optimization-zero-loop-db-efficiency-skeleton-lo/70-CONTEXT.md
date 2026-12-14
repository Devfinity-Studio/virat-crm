---
phase: 70-performance-optimization-zero-loop-db-efficiency-skeleton-lo
type: context
created: 2026-12-14
---

# Phase 70 Gravitas Baseline Context

## 1. Neon Compute Hours & Polling Loops (Why Database Hours Are Burning)

1. **Neon Auto-Suspend Disabled (`soft-shape-80876427` / `viratbio`):**
   - `default_endpoint_settings.suspend_timeout_seconds: 0` (scale-to-zero disabled; endpoint stays continuously active 24/7).
   - Consumption already at **`157,699s` (~43.8 active hours)** and `41,243s` compute time since `2026-12-01` (`free_v3`).
   - Action: Enable Neon endpoint auto-suspend (e.g. `300` seconds) AND remove background client loops that repeatedly wake Neon.

2. **Active Polling Loops (`setInterval` / `refetchInterval` / Visibility Hooks):**
   - `src/app/_components/layout/DashboardLayout.tsx:42-45`: `notifications.getUnreadSummary` polls every **30s** across every page -> hits Neon `createTRPCContext` (`users.findFirst`) + 2 `notifications` queries.
   - `src/app/_components/notifications/NotificationBell.tsx:12-15`: **Duplicate** 30s poll (`notifications.getUnreadCount`) mounted inside the same `DashboardLayout` header (`getUnreadSummary` already returns `count`).
   - `src/app/_components/layout/BottomNav.tsx:31-37`: `location.getAdminAlerts` polls every **60s** for Admin/Developer **even on desktop** because `<BottomNav />` is mounted unconditionally inside `<div className="md:hidden">`.
   - `src/app/_components/maps/LiveTeamMap.tsx:138-142`: Overlapping **45s** `location.getAdminAlerts` poll on `/admin/live-map`.
   - `src/app/admin/developer/page.tsx:100-106, 148-159`: **10s** `getBlockedEntities` + **15s** `getAuditLogs` polls hitting Neon whenever Developer Console is open.
   - `src/app/_components/version/AppVersionGate.tsx:69-83` + `src/app/api/app-version/route.ts:22-24`: Every Android app resume triggers `GET /api/app-version`, querying Neon `systemSettings` directly instead of `getCachedSystemSettings(db)`.
   - `src/lib/location-engine.ts:37-38, 173-180` + `LocationTrackerProvider.tsx:188-195`: Runs 30s `/api/health` + 60s `/api/telemetry/ping` even for non-Employee roles.
   - `src/app/sw.ts:16-22`: Serwist `StaleWhileRevalidate` on `/api/trpc` fires background revalidation requests to Neon.

3. **React Query & Backend Redundancy:**
   - `src/trpc/query-client.ts:26`: `staleTime: 30_000` + default `refetchOnWindowFocus: true` + default `refetchOnReconnect: true` forces full refetches on every tab switch/phone unlock.
   - `users.getMe` is subscribed independently in 5+ layout wrappers (`LocationTrackerProvider`, `BottomNav`, `DashboardLayout`, `DesktopSidebar`, `FeatureGate`) plus individual pages with inconsistent `staleTime`.
   - `permissions.getForRole` (`src/server/api/routers/permissions.ts:70-77`) hits Neon directly instead of `getCachedRolePermissionsMap` (`src/server/lib/config-cache.ts:100`); `getCachedRolePermission` (`:136-152`) hits DB per missing key.
   - `src/app/page.tsx` does not prefetch for `<HydrateClient>`, causing immediate client re-fetch on mount.
   - Sequential awaits & remaining N+1 loops: `analytics.getWorkforceSummary` (queries `users` twice sequentially), `location.getLiveTeam`, `location.getEmployeeTodayRoute`, `notifications.getUnreadSummary`, `developer.getBlockedEntities`, `reports.getReportData` (sequential `reverseGeocode` loops + sequential queries), `salesService.ts` (`decrementInventoryStock` / `restoreInventoryStock` + nested `alerts.ts` `checkAndNotifyLowStock`), `sales.updateSale` SKU loop, `reports.createBpsEntry` loop, `users.bulkImportSrEmployees` loop, `batch-sync/route.ts` sequential Redis `llen/lrange` + DB upsert loops.
   - Unbounded queries & missing projections: `sales.getSales` (returns full `user`/`manager`/`assignments.user` rows including `password` hashes!), `crm.getBranchCustomers`, `replacements`, `users.getAllUsers`, `users.getOrgTree`, `users.getUsersForDropdown`, `inventory`, `location`, `reports`, `leaves`, `fieldSupport`, `developer`, `/api/export/*`, `/api/cron/mileage`, and `admin/live-map/page.tsx:19-23` (loads all visit IDs just for `.length`).

---

## 2. Skeleton Loading Deficiencies (`src/app/**`)

- `src/components/ui/skeleton-provider.tsx` is a no-op stub; `<Skeleton>` (`skeleton.tsx`) is used in only 2 files (`ReportList.tsx`, `TimeSlabHistory.tsx`).
- `PageWrapper.tsx` overlays `<Loader2 className="animate-spin" />` over dummy `"ORD-000000"` placeholder rows (`sales/page.tsx`, `advances/page.tsx`).
- Almost every page and modal (`sales/[id]/edit`, `sales/print/[id]`, `replacements`, `replacements/new`, `crm/[id]/edit`, `products`, `profile`, `admin/users`, `admin/users/[id]`, `admin/manage`, `admin/reports`, `BpsReportTab`, `PendingApprovalsTab`, `MileageReportList`, `field-support`, `admin/developer`, `NotificationBell`, `FileGallery`, `EmployeeSearchCombobox`, `FeatureGate`) uses spinners, raw `"Loading..."` strings, or flashes `0` KPI stats / false empty states (`LiveTeamMap`, `admin/feature-access`) instead of layout-matched ShadCN `<Skeleton>` views + Next `loading.tsx` segments.

---

## 3. UI Refinement Plan (Stitch MCP + ShadCN UI + Aceternity UI)

- **Stitch Project:** `Virat CRM` (`projects/14542632693020697439`, Light mode Royal Blue `#2563EB` / `#f8fafc` / `#ffffff`, rounded cards, clean Inter typography) — design target screens via Stitch MCP for core shells/views before implementing.
- **Self-Made Components & Raw HTML to Eliminate (`src/app/_components/**` & `src/app/**/page.tsx`):**
  - Install missing ShadCN primitives via `shadcn` (`alert-dialog`, `command`, `dropdown-menu`, `context-menu`, `progress`, `tooltip`, `separator`, `scroll-area`, `alert`, `drawer`) and register `@aceternity` registry in `components.json` to install Aceternity UI library components cleanly (`BentoGrid`, `FileUpload`, hero/background/spotlight cards).
  - Replace **27 raw `<select>` elements** (11 files) -> ShadCN `<Select>` / searchable `<Combobox>`.
  - Replace **22 app `<table>` elements** (13 files) -> ShadCN `<Table>`.
  - Replace **9 `fixed inset-0` dialogs + 4 full-screen overlays** -> ShadCN `<Dialog>` / `<Sheet>` / `<AlertDialog>`.
  - Replace manual dropdowns/menus/drawers (`NotificationBell`, `LiveTeamMap` alerts & context menu, `admin/users` bottom sheet & floating menu) -> `<Popover>`, `<Sheet>`, `<DropdownMenu>`, `<ContextMenu>`.
  - Replace custom switches (`admin/feature-access`), custom tab bars (`org-chart`, `BpsReportTab`, `ReportList`, `sales`, `advances`, `PermissionRequiredModal`), custom progress bar (`FileUploader`), and native `confirm()`/`alert()` calls (`9+` files) -> `<Switch>`, `<Tabs>`, `<Progress>` / Aceternity `FileUpload`, `<AlertDialog>` + `sonner`.
  - Replace homegrown `EmployeeSearchCombobox`, `MultiSelectInput`, `TargetUserSelect`, and `<datalist>` inputs -> `<Command>` + `<Popover>` + `<Badge>`.
  - Fix `src/styles/globals.css` conflicts (remove over-broad `min-h-11 min-w-11` on all `<a>`/`<button>`/`<input>`, align font variables, clean hardcoded green-orange gradients in `DashboardLayout.tsx`/`DesktopSidebar.tsx`, fix `viewport` zoom lock in `layout.tsx`, stop double nested page padding).
