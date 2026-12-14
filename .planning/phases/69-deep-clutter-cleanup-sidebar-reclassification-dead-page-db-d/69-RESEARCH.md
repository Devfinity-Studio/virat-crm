---
phase: 69-deep-clutter-cleanup-sidebar-reclassification-dead-page-db-d
research_date: 2026-12-14
status: complete
---

# Phase 69 Research: Deep Clutter Cleanup, Sidebar Reclassification, Dead Page, DB, Dependency and Env Audit

## 1. Unused, Mockup, Duplicated & Orphaned Pages (`src/app/**/page.tsx`)

Scanned all **42** `page.tsx` routes and **19** API routes (`route.ts`) across `src/app/`:

### A. Completely Dead / Static Mockup Pages (0 API calls)
1. **`src/app/documents/page.tsx`** (132 lines, `FeatureGate("documents")`)
   - Renders 5 hardcoded dummy files (`Company Policy 2024`, etc.), 0 backend calls.
   - All interactive controls (`Upload Document`, `Filter`, `Eye`, `Download`, search `<Input>`) are non-functional.
2. **`src/app/attendance/page.tsx`** (52 lines, `FeatureGate("workforce")`)
   - Static placeholder showing `"--"` for `Active Today` and `On Leave`, unused `useState` import, 0 API calls.

### B. Duplicated / Redundant Register Pages
1. **`src/app/reports/advance-register/page.tsx`** (119 lines)
   - Minimal read-only duplicate of **`src/app/advances/page.tsx`** (556 lines — full search, filter, approval, print, edit, Excel export, `+ New Entry`).
   - Also has a non-functional `Export CSV` button (`line 41`).
   - Currently erroneously linked from `DashboardView.tsx:157` (`"Advance"`).
   - Backing procedure `reports.getAdvanceRegister` is referenced ONLY by this page.
2. **`src/app/reports/replacement-register/page.tsx`** (126 lines)
   - Minimal read-only duplicate of **`src/app/replacements/page.tsx`** (332 lines — status filters, attachments gallery, Excel export, `+ Submit Request`).
   - Also has a non-functional `Export CSV` button (`line 41`).
   - Currently erroneously linked from `DashboardView.tsx:164` (`"Replacements"`).
   - Backing procedure `reports.getReplacementRegister` is referenced ONLY by this page.

### C. Orphaned Page (0 Inbound Navigation Links + Dead Primary Button)
1. **`src/app/inventory/transfers/page.tsx`**
   - Zero `Link`, `router.push`, or sidebar/dashboard links point to `/inventory/transfers`.
   - `"New Transfer Request"` button (`line 74`) has no `onClick` handler or creation flow.
   - `virat-crm_stock_transfer` table in Neon currently has **`0` rows**.

### D. Broken Outbound Links & Missing Wrappers on Active Pages
1. **`src/app/admin/imports/page.tsx:127`**: `<Link href="/admin">` points to a non-existent `/admin/page.tsx` (404); lacks `<DashboardLayout>` and `<FeatureGate>`.
2. **`src/app/admin/exports/page.tsx`**: lacks `<DashboardLayout>` and `<FeatureGate>`.
3. **`src/app/crm/[id]/page.tsx:238`**: `<Link href={\`/sales/${order.id}\`}>` points to a non-existent `/sales/[id]/page.tsx` (only `/sales/[id]/edit` and `/sales/print/[id]` exist).
4. **`src/app/replacements/page.tsx`**: lacks `<FeatureGate featureKey="sales">`; defines unused `updateStatus` mutation (`lines 31-37`).
5. **`src/app/admin/developer/page.tsx:46-55`**: `AVAILABLE_FEATURES` lists stale keys (`"replacements"`, `"performance"`) not in `SYSTEM_FEATURES` while omitting 7 active keys.
6. **`src/app/_components/auth/FeatureGate.tsx:31`**: Bypasses only `"Admin"` instead of matching `DesktopSidebar.tsx` (`Admin` and `Developer` + `disabledFeaturesGlobal` check).
7. **`src/app/_components/dashboard/DashboardView.tsx`**: Uses non-existent permission keys (`"attendance"`, `"admin-reports"`), links to duplicate register stubs, and omits active modules.

---

## 2. Dead / Unused UI Buttons

| File | Line(s) | Control / Label | Defect |
|---|---|---|---|
| `src/app/documents/page.tsx` | 25-27, 33-44, 90-103 | `Upload Document`, Search, `Filter`, `Eye`, `Download` | Hardcoded page; zero handlers (page removal resolves) |
| `src/app/reports/advance-register/page.tsx` | 41-43 | `Export CSV` | No `onClick` handler (page removal resolves) |
| `src/app/reports/replacement-register/page.tsx` | 41-43 | `Export CSV` | No `onClick` handler (page removal resolves) |
| `src/app/inventory/page.tsx` | 165-168 | `Filters` button | No `onClick` handler; no filter UI exists |
| `src/app/inventory/page.tsx` | 302-314 | Disabled SKU `<input>` | Permanently `disabled` with dead `onChange` handler |
| `src/app/inventory/transfers/page.tsx` | 74-77 | `New Transfer Request` | No `onClick` handler or modal |
| `src/app/_components/crm/CustomerList.tsx` | 59-62 | `Filters` button | No `onClick` handler |
| `src/app/advances/new/page.tsx` | 664 | Empty `Brand` `<Input disabled />` | Unbound empty disabled input under Brand header (can match catalog brand like Sales or fix cleanly) |

---

## 3. Sidebar Classification & Renaming (`DesktopSidebar.tsx` + `DashboardLayout.tsx`)

### Current Issues
- Duplicate/confusing category boundaries (`Live Field View` & `Intelligence Reports` buried in `Administration`; `Manage Organization` under `Settings`; dead `Workforce` & `Documents` stubs under `HR Transactions`).
- Vague or inconsistent labels (`Customer Master`, `Sales Register`, `Inventory`, `Intelligence Reports`, `Bulk Exports`, `Bulk Imports`, `Workforce`).
- Repeated `FileText` icon used for `Inventory`, `Daily Reports`, `Mileage Reports`, `Field Support Reports`, `Documents`.

### Target Sidebar Taxonomy (5 Clear Categories)
1. **Overview**
   - `Dashboard` (`/`, `Home`) — `dashboard`
2. **Sales & Customers**
   - `Customers` (`/crm`, `Contact`) — was `Customer Master` (`crm`)
   - `Sales Invoices` (`/sales`, `ShoppingBag`) — was `Sales Register` (`sales`)
   - `Advance Bookings` (`/advances`, `Wallet`) — was `Advance Register` (`sales`)
   - `Replacements` (`/replacements`, `RefreshCcw`) — (`sales`)
3. **Catalog & Stock**
   - `Branch Stock` (`/inventory`, `Boxes`) — was `Inventory` with `FileText` (`inventory`)
   - `Products & BOM` (`/products`, `Package`) — was `Products Master` (`sales || inventory`)
4. **Field & Reports**
   - `Daily Activity Log` (`/reports`, `ClipboardList`) — was `Daily Reports` (`reports`)
   - `Mileage & Travel` (`/reports/mileage`, `Route`) — was `Mileage Reports` (`reports`)
   - `Field Support Log` (`/reports/field-support`, `UserCheck`) — was `Field Support Reports` (`field-support` + Manager/Admin)
   - `Performance & BPS` (`/admin/reports`, `BarChart3`) — was `Intelligence Reports` (`reports` + Manager/Admin)
   - `Live Team Map` (`/admin/live-map`, `MapPin`) — was `Live Field View` (`live-map` + Manager/Admin)
5. **Admin & Account**
   - `Team Hierarchy` (`/admin/org-chart`, `Network`) — was `Org Chart` (`org-chart` + Manager/Admin)
   - `Employees & Signups` (`/admin/users`, `Users`) — was `User Management` (`isAdmin`)
   - `Role Permissions` (`/admin/feature-access`, `ShieldCheck`) — was `Feature Access` (`isAdmin`)
   - `Branches & E-Codes` (`/admin/manage`, `Building2`) — was `Manage Organization` (`isAdmin`)
   - `Export Data` (`/admin/exports`, `Download`) — was `Bulk Exports` (`isAdmin`)
   - `Import Products` (`/admin/imports`, `Upload`) — was `Bulk Imports` (`isAdmin`)
   - `Developer Console` (`/admin/developer`, `Terminal`) — (`user?.role === "Developer"`)
   - `My Profile` (`/profile`, `User`) — always visible

Also update `DashboardLayout.tsx` `getPageTitle()` to match every route (including `/advances`, `/replacements`, `/admin/manage`) cleanly.

---

## 4. Database Tables Audit (Neon Project `soft-shape-80876427`)

Neon currently has **38** tables in `public`; Drizzle (`src/server/db/schema/index.ts`) defines **36** tables.

### Excess / Unreferenced Tables Identified
1. **`virat-crm_breadcrumbs`** (`0` rows in Neon; **NOT** in Drizzle schema; only mentioned in comment inside `src/lib/redis.ts`). → **Drop safely**
2. **`virat-crm_location_logs`** (`0` rows in Neon; **NOT** in Drizzle schema; `0` code references). → **Drop safely**
3. **`virat-crm_replacements_archive`** (`0` rows in Neon; `0` code references anywhere outside `schema/archive.ts`). → **Drop safely + remove from schema**
4. **`virat-crm_sales_archive`** (`0` rows in Neon; only referenced by uncalled `src/server/api/routers/maintenance.ts`). → **Drop safely + remove `maintenanceRouter` & `archive.ts`**
5. **`virat-crm_performance_snapshots`** (`0` rows in Neon; only written by uncalled `maintenanceRouter.rebuildSnapshots` and read only by `analytics.ts` when `preset === "all"` — replacing `"all"` with live `sales` SQL queries removes all need for snapshot tables). → **Drop safely + remove `schema/performance.ts` & update `analytics.ts`**
6. **`virat-crm_stock_transfer`** (`0` rows in Neon; only used by orphaned `/inventory/transfers` page which has 0 inbound links and a dead button). → **Confirm/Drop with `/inventory/transfers` cleanup**

All remaining **32** tables in `schema/` (`users`, `userManagers`, `roles`, `branches`, `employeeLocations`, `employeeTrackingStatus`, `adminAlerts`, `sales`, `leaves`, `products`, `productComponents`, `saleItems`, `replacements`, `replacementItems`, `notifications`, `files`, `pushSubscriptions`, `inventory`, `inventoryTransactions`, `rolePermissions`, `customers`, `dailyReports`, `systemSettings`, `ipBlocks`, `dailyMileage`, `customerVisits`, `saleAssignments`, `fieldSupportReports`, `fieldSupportReportItems`, `userDocuments`, `systemAuditLogs`, `signupRequests`) have active references and are kept intact.

---

## 5. Unused Files & Clutter Inventory

### A. Dead Files in `src/` (47 files)
- **App / Non-UI Dead Files (4):**
  - `src/app/sales/new/page_form.txt` (605-line leftover scratch copy)
  - `src/app/_components/dev/MockLocationPinger.tsx`
  - `src/app/_components/layout/Footer.tsx`
  - `src/components/PageTransition.tsx`
- **Unused Shadcn UI Components — Direct (33 files) + Transitive (5 files) + Dead Hook (1 file):**
  - `accordion.tsx`, `alert-dialog.tsx`, `alert.tsx`, `aspect-ratio.tsx`, `breadcrumb.tsx`, `button-group.tsx`, `carousel.tsx`, `chart.tsx`, `collapsible.tsx`, `combobox.tsx`, `command.tsx`, `context-menu.tsx`, `direction.tsx`, `drawer.tsx`, `dropdown-menu.tsx`, `empty.tsx`, `field.tsx`, `hover-card.tsx`, `input-otp.tsx`, `item.tsx`, `kbd.tsx`, `menubar.tsx`, `native-select.tsx`, `navigation-menu.tsx`, `pagination.tsx`, `progress.tsx`, `radio-group.tsx`, `resizable.tsx`, `scroll-area.tsx`, `sidebar.tsx`, `slider.tsx`, `spinner.tsx`, `toggle-group.tsx`
  - Transitive: `input-group.tsx`, `separator.tsx`, `toggle.tsx`, `tooltip.tsx`, `src/hooks/use-mobile.ts`
- **One-off Legacy DB Scripts in `src/server/db/` (5 files):**
  - `src/server/db/check_table.ts`, `drop_enum.ts`, `drop_table.ts`, `fix-users.ts`, `generate_vapid.js` *(Keep `src/server/db/migrate.ts` and `src/server/db/seed.ts` only if intentionally used, or check in Wave 2)*
- **Orphaned Scripts in `scripts/` (10 legacy scripts):**
  - `scripts/sync_db.js` (duplicate of `sync_db.ts`), `scripts/sync_db.ts`, `scripts/check-permissions.ts`, `scripts/check-users.ts`, `scripts/db-check.ts`, `scripts/generate-daily-reports.ts`, `scripts/generate-fake-sales.ts`, `scripts/generate-sample-reports.ts`, `scripts/set-password.ts`, `scripts/test-distinct.ts` *(Note: `scripts/seed-sr-employees.ts` was used in Phase 64 seeding; keep or confirm with user)*.

### B. Root / Public Clutter
- `public/index.html` (0 bytes)
- `.env.local` (contains only `VERCEL_OIDC_TOKEN`)
- `start-database.sh` (unused create-t3-app local Docker Postgres script)
- `.vercel/`, `.next/`, `tsconfig.tsbuildinfo` (ignored build/deploy caches)

---

## 6. Unused & Duplicate Dependencies (`package.json`)

- **Unused Direct Packages (15):**
  `pdfmake`, `csv-stringify`, `react-leaflet-cluster`, `@turf/boolean-point-in-polygon`, `@turf/simplify`, `@radix-ui/react-avatar`, `@radix-ui/react-checkbox`, `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-popover`, `@radix-ui/react-select`, `@radix-ui/react-tabs`, `@capacitor/push-notifications`, `@capacitor/splash-screen`, `@capacitor/status-bar` *(verify Capacitor Gradle sync if removing unused Capacitor plugins)*
- **Transitively Dead Packages after UI pruning (6 + 1):**
  `@base-ui/react`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-resizable-panels`, `vaul`, plus `next-themes` (once unused `useTheme` in `sonner.tsx` is simplified for Light Mode Only)
- **Duplicate / Legacy Dev Packages:**
  - `@turf/helpers` (`@turf/turf` already exports `point` used in `api/cron/mileage/route.ts`)
  - `@radix-ui/react-label` & `@radix-ui/react-slot` (duplicated by `radix-ui` already in `package.json`; refactor `src/components/ui/form.tsx` to import from `radix-ui`)
  - `@types/turf` (legacy v3 types; `@turf/turf` v7 ships its own types)
  - `@types/bcryptjs` (`bcryptjs` v3 ships its own `.d.ts`)
  - `puppeteer` (only used by dead `scripts/generate-sample-reports.ts`)
  - `trpc-to-openapi` (types-only `OpenApiMeta` with no OpenAPI server generator — either strip dead `.meta({ openapi })` or note)
  - `@types/leaflet` (move from `dependencies` → `devDependencies`)
  - `@serwist/next`, `serwist` (webpack Next.js SW plugin ignored by `vinext` Vite build; check alongside `src/app/sw.ts` + `next.config.js` wrapper)
  - *(Note: `next` and `eslint-config-next` are retained until verified whether `vinext` type resolution requires `next` types.)*

---

## 7. Extra / Unused Environment Variables Inventory (For User Approval)

*(Variable NAMES only — zero secret values)*

1. **Zero References Anywhere in Repo (Safe to remove from `.env.local`):**
   - `VERCEL_OIDC_TOKEN` (`.env.local` only)
2. **Declared in `src/env.js` ONLY — Unused because values are hardcoded in runtime code:**
   - `NEXT_PUBLIC_GEOCODING_API_URL` (`src/lib/geocoding.ts` hardcodes Nominatim URL)
   - `NEXT_PUBLIC_MAP_TILE_URL` (`LiveTeamMap.tsx` hardcodes OSM tile URL)
   - `NEXT_PUBLIC_MAP_ATTRIBUTION` (`LiveTeamMap.tsx` hardcodes OSM attribution)
3. **Legacy Vercel / Node Fallback `process.env.*` Reads (Unconfigured in `.env*` / Cloudflare):**
   - `VERCEL_URL` (`src/trpc/react.tsx`)
   - `PORT` (`src/trpc/react.tsx`)
   - `CRON_SECRET` (`api/cron/mileage`, `api/monitoring/check`)
4. **Optional / Unconfigured Fallback `process.env.*` Reads (Not set in `.env` / `.dev.vars`):**
   - SMS/URL options (`src/server/lib/communication.ts`): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `SMS_WEBHOOK_URL`, `PLAY_STORE_APP_URL`, `NEXT_PUBLIC_APP_URL`
   - App version lock overrides (`src/app/api/app-version/route.ts`): `MIN_APP_VERSION_CODE`, `LATEST_APP_VERSION_CODE`, `MIN_APP_VERSION_NAME`, `LATEST_APP_VERSION_NAME`, `PLAY_STORE_URL`, `MARKET_URL`
5. **Consistency Notice:**
   - `AUTH_SECRET` is configured in `.env`, `.dev.vars`, and `.env.example`, and missing from `.env.prod`.
