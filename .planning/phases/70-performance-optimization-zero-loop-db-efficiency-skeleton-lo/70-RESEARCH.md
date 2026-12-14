---
phase: 70-performance-optimization-zero-loop-db-efficiency-skeleton-lo
research_date: 2026-12-14
status: complete
---

# Phase 70 Research & Risk Analysis: Performance, DB Efficiency, Skeletons & Stitch/ShadCN/Aceternity UI

## 1. Root Cause of High Neon Compute Hours (43.8 Active Hours in 14 Days)

Inspected Neon project `soft-shape-80876427` (`viratbio`, `free_v3`):
- Branch `production` (`br-tiny-darkness-aid5zfky`): `136,491s` active time, `35,911s` compute time, endpoint `ep-small-bonus-aiczjiz2` (`suspend_timeout_seconds: 0`, observed idle auto-suspend at `300s`).
- Branch `dev` (`br-falling-dawn-ai2d3a5d`): `21,208s` active time, `5,332s` compute time.

Because Neon already suspends after 5 minutes of true inactivity, **the 43.8 active hours come from continuous client polling & uncached requests preventing Neon from ever reaching 5 idle minutes**:
1. `DashboardLayout.tsx:42-45` (`30s` `notifications.getUnreadSummary`) + `NotificationBell.tsx:12-15` (`30s` duplicate `notifications.getUnreadCount`) on every authenticated route.
2. `BottomNav.tsx:31-37` (`60s` `location.getAdminAlerts`) mounted even on desktop viewports inside `<div className="md:hidden">`, duplicating `LiveTeamMap.tsx:138-142` (`45s` `getAdminAlerts`).
3. `admin/developer/page.tsx:100-159` (`10s` `getBlockedEntities` + `15s` `getAuditLogs`).
4. `AppVersionGate.tsx:69-83` -> `/api/app-version/route.ts:22-24` querying Neon directly on every APK foreground resume instead of Redis `getCachedSystemSettings`.
5. `location-engine.ts:37-38,173-180` starting 30s health + 60s ping timers even for Admins/Managers/Developers (`LocationTrackerProvider.tsx:188-195`).
6. `src/app/sw.ts:16-22` registering `StaleWhileRevalidate` on `/api/trpc` (triggering double fetches to Neon on every cached read).
7. `src/trpc/query-client.ts:26` defaulting `refetchOnWindowFocus: true` + `staleTime: 30s` across 5+ simultaneous `users.getMe` subscriptions and non-cached `permissions.getForRole` (`permissions.ts:70-77`), plus `createTRPCContext` (`trpc.ts:27-60`) querying Neon `users.findFirst` on every HTTP call.

---

## 2. Fail Conditions & Mitigation Guards Identified Before Execution

1. **Redis User Context Cache Security Hazard:**
   - *Risk:* Caching `dbUser` in Upstash Redis inside `createTRPCContext` could allow a locked-out or deactivated user (`isActive: false`, `accountLockedUntil`, `role` change) to retain access for up to TTL seconds.
   - *Mitigation:* Cache under `user:ctx:${userId}` (60s TTL, strictly excluding `password`), AND extract `invalidateUserContextCache(userId)` invoked synchronously across every user mutation (`updateUser`, `toggleUserStatus`, `approveSignupRequest`, `resetPassword`, `updateProfile`, `lockUser`, `promoteUser`, `bulkImportSrEmployees`). Keep GPS `verifyFieldGpsSession` check completely independent and uncached by `user:ctx`.
2. **ShadCN `<Select>` Empty-String Runtime Crash:**
   - *Risk:* Replacing raw `<select>` tags where `<option value="">Select...</option>` is used with Radix `<SelectItem value="">` throws a fatal React error (`Select.Item` forbids empty string `value`).
   - *Mitigation:* Always bind `<Select value={val || undefined}>` with `<SelectValue placeholder="..." />` (or explicit non-empty sentinel values like `"__ALL__"` / `"__NONE__"` / `"__NEW__"`), and audit every optional `<Select>` filter carefully.
3. **Leaflet `z-index` Bleed-Over (`LiveTeamMap`):**
   - *Risk:* Standard ShadCN `<Dialog>`, `<Sheet>`, and `<Popover>` default to `z-50`, whereas Leaflet tile/control panes render at `z-[400..1000]`. Replacing custom overlays with `z-50` components would push menus behind the map.
   - *Mitigation:* Pass explicit `z-[1200]` overrides on modals/sheets/menus rendered inside `/admin/live-map` / `LiveTeamMap`.
4. **Capacitor APK & Offline Queue Compatibility:**
   - *Risk:* Gating `LocationTrackerProvider` or debouncing `AppVersionGate` must NOT delay or disable background GPS pings or 15-min GPS-off lockout on `Employee` role devices, nor drop queued offline sales/replacements (`use-sync-manager.ts`).
   - *Mitigation:* Only skip `locationEngine.startTracking()` when `user?.role !== "Employee"`; keep `PermissionRequiredModal` & `AppVersionGate` instant on cold boot (cooldown applies only to subsequent foreground `visibilitychange` checks, and `/api/app-version` reads Redis `getCachedSystemSettings`). Keep `use-sync-manager.ts` untouched on `"online"` events while avoiding unnecessary DB calls when IndexedDB queue is empty.
5. **Aceternity UI + Tailwind v4 Compatibility:**
   - *Risk:* Aceternity components sometimes assume Tailwind v3 `tailwind.config.ts` animations or dark-mode classes.
   - *Mitigation:* Install Aceternity components cleanly via `shadcn@latest` registry (`components.json`), inspect generated keyframes/classes immediately, force strict light-mode Stitch `#2563EB` / `#F8FAFC` / `#FFFFFF` tokens, and verify with `pnpm tsc --noEmit` + `pnpm run build:vinext`.
6. **Notification Cache & Existing Integration Test Contracts:**
   - *Risk:* `tests/integration/db-query-optimization.test.ts` asserts specific string tokens in `NotificationBell.tsx` and `DashboardLayout.tsx`.
   - *Mitigation:* Update `db-query-optimization.test.ts` cleanly alongside consolidating `NotificationBell` onto cached `getUnreadSummary`, and preserve all RBAC/GPS-timeout/BOM/BPS/multi-tenant test invariants.
7. **Print Invoice Layout Preservation:**
   - *Risk:* Modifying global `<table>` or `template.tsx` styles could corrupt thermal/A4 print views (`sales/print/[id]`, `reports/print`, `reports/field-support/print/[id]`, `DailyReportPDFTemplate`).
   - *Mitigation:* Leave the 5 print/PDF `<table>` templates untouched and bypass page-transition wrappers on `/print` routes.
