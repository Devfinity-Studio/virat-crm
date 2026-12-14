# Roadmap

## [v8: Advanced Multi-Tenant Isolation & Live Alerts](file:///c:/Users/TheAstronautGuy/WebstormProjects/virat-crm/.planning/milestones/v8-ROADMAP.md) (Shipped 2026-05-26)

## [v9: Live Tracking & Location Reports](file:///c:/Users/TheAstronautGuy/WebstormProjects/virat-crm/.planning/milestones/v9-ROADMAP.md) (Shipped 2026-05-27)

## [v10: UI Polish, Data Entry Enhancements & Sync Hardening] (Shipped 2026-06-05)

## Milestone 11: Reporting Intelligence & Hierarchy Analytics

- **Phase 48: Daily Reports Fix [COMPLETED]**
  - Goal: Diagnose and resolve the issue preventing users from submitting Daily Activity Reports.
  - Requirements: FIX-01

- **Phase 49: Role-Based Report Scoping & Hierarchy Aggregation [COMPLETED]**
  - Goal: Ensure employees only see their own reports. Implement manager aggregations that recursively calculate reports for all employees under them in the M:N graph hierarchy. Provide Admins unrestricted selection capabilities.
  - Requirements: REP-01, REP-02, REP-03

- **Phase 50: Branch-Level Grouping & Filtering**
  - Goal: Introduce branch-level controls allowing users to filter and view aggregated reports isolated by specific organizational branches.
  - Requirements: BRANCH-01, BRANCH-02

- **Phase 51: Visual Analytics Integration**
  - Goal: Incorporate dynamic charts and visual dashboards using Recharts to display sales trends, top performers, and other critical metrics directly in the reporting view.
  - Requirements: VIS-01, VIS-02

- **Phase 52: Employee Profile & Document Management**
  - Goal: Create a comprehensive employee profile view, enhance employee onboarding with custom joining dates and document uploads (PDF/photo), enable password resets from the profile, and display active login sessions.
  - Requirements: EMP-01, EMP-02, EMP-03, EMP-04, EMP-05

- **Phase 53: Mobile Application Wrapper (Capacitor)**
  - Goal: Compile the existing Next.js web application into standalone native mobile apps for Android and iOS using Capacitor, focusing primarily on the Google Play Store.
  - Requirements: CAP-01, CAP-02

- **Phase 54: Legal, Privacy & Accessibility Compliance**
  - Goal: Implement all necessary legal pages, cookie consent, age verification, and accessibility enhancements to meet compliance requirements.
  - Requirements: COMP-01, COMP-02

- **Phase 55: Technical Debt & Architectural Concerns Remediation [COMPLETED]**
  - Goal: Remediate architectural risks and technical debt documented in CONCERNS.md — root script consolidation, mobile geolocation hardening, router service layer extraction, and dynamic feature access default synchronization.
  - Requirements: DEBT-01, DEBT-02, DEBT-03, DEBT-04

- **Phase 56: Codebase, Directory & Dependency Cleanup [COMPLETED]**
  - Goal: Remove unnecessary files, folders, and dead scratch directories; eliminate unused libraries and redundant npm packages; prune dead environment variables; and clean unused imports and dead code references across the repository.
  - Requirements: CLEAN-01, CLEAN-02, CLEAN-03, CLEAN-04

- **Phase 57: Replacements Workflow Enhancements (AO Selection & Invoice Item Selection) [COMPLETED]**
  - Goal: Add Agricultural Officer (AO) search-by-name/ecode assignment, automatically fetch items from the original sales invoice, and enable itemized/partial product replacement selection.
  - Requirements: REP-AO-01, REP-INV-01, REP-ITEM-01

- **Phase 58: UI and UX Redesign [COMPLETED]**
  - Goal: Completely overhaul the mobile-first UI/UX for non-tech-savvy field employees and admins using Stitch MCP designs in strict light mode with thumb-zone touch targets (52px+), fixed bottom navigation, plain language, and zero technical jargon.
  - Requirements: UI-STITCH-01, UI-LIGHT-01, UI-MOBILE-01, UI-NAV-01, UI-STATUS-01, UI-ADMIN-01

- **Phase 59: Product Management & In-Sale Quick-Add [COMPLETED]**
  - Goal: Create a dedicated products catalog management page to view, search, and add products, and integrate an in-sale quick-add product modal on the new sales page with instant auto-selection.
  - Requirements: PROD-CAT-01, PROD-QUICK-01, PROD-API-01, PROD-RBAC-01

- **Phase 60: Native Android Background Location Guard & Visual Permission Gatekeeper**
  - Goal: Build a blocking multi-step visual permission & battery gatekeeper in Next.js/Capacitor that hard-locks access until "Allow all the time" and Unrestricted Battery are verified; implement native foreground service tracking with distance filters (25m), 5–10 min stationary heartbeat, GPS-off detection, native SQLite offline queue, and strict 20-minute auto-purge/logout cutoff.
  - Requirements: LOC-GATE-01, LOC-GATE-02, LOC-GATE-03, LOC-TRACK-01, LOC-BUFFER-01, LOC-BACKEND-01

### Phase 61: Database Optimizer

**Goal:** Enable Neon Postgres scale-to-zero and eliminate egress/query spikes by decoupling live GPS telemetry & 15-minute GPS-off auto-logout into Upstash Redis + Capacitor 8 native WorkManager/AlarmManager with global server-aligned 4-hour cold-storage batch sync windows (`0–45s` deterministic jitter), alongside hardening `postgres-js` for Neon PgBouncer, adding 35+ missing FK/composite indexes, caching static tRPC config, fixing N+1/CTE queries, and consolidating client polling.
**Requirements**: DB-OPT-01, DB-OPT-02, DB-OPT-03, DB-OPT-04, DB-OPT-05, DB-OPT-06, DB-OPT-07, DB-OPT-08, DB-OPT-09, DB-OPT-10
**Depends on:** Phase 60
**Plans:** 5 plans

Plans:
**Wave 1**

- [x] 61-01-PLAN.md — Upstash Redis Foundation, 4-Hour Global Sync Clock Utilities, Neon Pooler Hardening & Schema Index Migration

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 61-02-PLAN.md — Zero-Neon Ephemeral Telemetry APIs (`/api/telemetry/ping`, `/api/telemetry/live`, `/api/location/stage`) & Synchronized 4-Hour Bulk `/api/location/batch-sync`
- [x] 61-03-PLAN.md — Dual-Layer Server Auth/tRPC `GPS_TIMEOUT_LOGOUT` Guard & tRPC Context/Config Caching

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 61-04-PLAN.md — SQL Query/N+1/CTE Optimization, DB Cron Decommissioning & Zero-Neon Live Map Migration
- [x] 61-05-PLAN.md — Capacitor 8 Android Native 15-Min Dead-Man's Switch (`BackgroundLocationGuardPlugin`) & 4-Hour Aligned Cold-Storage Batch Scheduler (`LocationService`)

### Phase 62: Employee Self-Signup & Admin Approval Workflow

**Goal:** Expand `/signup` to collect all fields and required documents from the User Management "Add New Employee" form (`firstName`, `lastName`, `fatherName`, `email`, `password`, `role`/`joiningRole`, `joiningDate`, `dob`, `bloodGroup`, `branchId`, `managerIds`, `profilePhoto`, and 5 onboarding documents), store submissions in a pending approval state without creating active login credentials, and enable Admins to review, approve (creating and saving the user login), or reject pending signups directly inside `/admin/users`.
**Requirements**: SIGNUP-01, SIGNUP-02, SIGNUP-03
**Depends on:** Phase 61
**Plans:** 3 plans

Plans:

- [x] 62-01-PLAN.md — Pending Signup Schema, Neon DDL & Shared User Provisioning Service
- [x] 62-02-PLAN.md — Public Presigned Upload, Pending Signup Queue & Admin Approval/Rejection APIs
- [x] 62-03-PLAN.md — Full Employee Signup UI & Admin Pending Approvals Tab

### Phase 63: Branch Performance Statement (BPS), Combi-Pack BOM & Stock Reconciliation

**Goal:** Integrate the Branch Performance Statement (`BPS` & `SRs`) reporting model into Virat CRM: add product classification (`plant` / `single` / `combo`), pricing-tier tracking (`single` / `disc` / `bulk` / `free`), Combi-Pack Bill of Materials (`product_components`) for automatic SKU-level inventory deduction & item-wise stock reconciliation, PMD/headcount & `customer_visits` demo metrics, efficiency ratios (`D/C`, `D/S`, `P/C`, Productivity per Head), and an interactive BPS matrix + Excel export in Reports.
**Requirements**: BPS-01, BPS-02, BPS-03, BPS-04
**Depends on:** Phase 62
**Plans:** 3 plans

Plans:

- [x] 63-01-PLAN.md — Schema, Neon DDL & Combi-Pack BOM Service
- [x] 63-02-PLAN.md — BOM Inventory Deduction, Product Master API & BPS Aggregation Engine
- [x] 63-03-PLAN.md — Product Master Combi-BOM UI, BPS Matrix Dashboard & Excel Export

### Phase 64: Employee & E-Code Bulk Seeding from SRs Excel Workbook

**Goal:** Parse the `SRs ` sheet from the user's Excel workbook (`.xlsx`) to extract employee names, E-Codes, roles, and reporting manager hierarchy for the Ahmedabad branch (without adding any fabricated entries), hash the common initial password (`EMP001`) with bcrypt, and provide both a repeatable `.xlsx` importer in User Management and idempotent Neon seeding (`dev` & `production`).
**Requirements**: EMP-SEED-01, EMP-SEED-02
**Depends on:** Phase 63
**Plans:** 2 plans

Plans:

- [x] 64-01-PLAN.md — SRs Excel Employee Parser, Seeder Script & Unit Tests
- [x] 64-02-PLAN.md — Seed Neon (Dev & Prod) & Add Admin SRs Bulk Import Procedure

### Phase 65: Live Intelligence Reports, BPS Matrix & Dynamic Sales/Replacement/Advance Calculations

**Goal:** Fix the Intelligence Reports tab (`/admin/reports`) so Performance Overview and its KPI cards calculate live metrics from the database (including the seeded `Sep'26` Ahmedabad data) instead of displaying hardcoded/zeroed values, move Branch Performance (BPS) ahead in the tab order, ensure all three views (`BPS Matrix`, `SRs Breakdown`, and `BOM Stock Recon`) calculate and render live data, and guarantee that new sales entries, replacements, and advances dynamically update all report totals and stock reconciliation.
**Requirements**: INT-REP-01, INT-REP-02, INT-REP-03
**Depends on:** Phase 64
**Plans:** 2 plans

Plans:

- [x] 65-01-PLAN.md — Backend Live Intelligence Reports, BPS Matrix & Replacements/Advances Calculations
- [x] 65-02-PLAN.md — Intelligence Reports Tab Ordering, Live KPI Cards & Dynamic Cache Invalidation

### Phase 66: Individual BPS Reporting Format & Admin Add BPS Entry Form

**Goal:** Correct the Individual reporting view in Performance Overview so it displays entries in the exact BPS/SRs Excel format (PMD, Demos, product-wise plant tiers Single/Disc/Bulk/Free, single & combi quantities, revenue, points, customers, ratios D/C, D/S, P/C, and per-head productivity), and add an interactive "Add BPS Entry" form on the BPS page with live auto-calculated preview fields that persists new entries for the chosen month/date and updates all branch and individual totals dynamically.
**Requirements**: IND-BPS-01, IND-BPS-02, BPS-ENTRY-01
**Depends on:** Phase 65
**Plans:** 2 plans

Plans:

- [x] 66-01-PLAN.md — Individual BPS Breakdown Query & Admin `createBpsEntry` Backend Mutation
- [x] 66-02-PLAN.md — Individual BPS Overview Panel & Admin Auto-Calculating Add BPS Entry Form

### Phase 67: Employee Phone Number Registration & Onboarding Congratulations SMS

**Goal:** Add a phone number field to employee registration (both Admin `AddUserForm` and `/signup` + pending approval), persist `phone` on `users` / `signup_requests`, and send a congratulations SMS containing their new Employee Code after successful registration—including the Google Play Store app download link and login instructions whenever the employee is registered as a `Manager`.
**Requirements**: ONB-SMS-01, ONB-SMS-02
**Depends on:** Phase 66
**Plans:** 2 plans

Plans:

- [x] 67-01-PLAN.md — Phone Persistence, Congratulations SMS Builder & Manager Play Store Link
- [x] 67-02-PLAN.md — Phone Number Input in Admin Registration & Self-Signup

### Phase 68: Live Map Pin Location/Context Menu & Neon Location Logs Report

**Goal:** Show the employee's written/reverse-geocoded location text when clicking an employee pin in `LiveTeamMap`, add a right-click context menu on employee pins to jump directly to their Location Logs or Route Playback, fix `getReportData` and the Intelligence Reports `Location Logs` view so Neon `employee_locations` logs render with address/text, latitude/longitude, and IST timestamps across time intervals (and print cleanly), and verify/ensure reliable periodic Neon location log flushing.
**Requirements**: MAP-LOC-01, MAP-LOC-02, LOC-LOG-01
**Depends on:** Phase 67
**Plans:** 2 plans

Plans:

- [x] 68-01-PLAN.md — Reverse Geocoding, 15-Min Neon Location Flush & IST Location Logs Query
- [x] 68-02-PLAN.md — Live Map Pin Written Location, Right-Click Context Menu & Printable Location Logs

### Phase 69: Deep Clutter Cleanup, Sidebar Reclassification, Dead Page, DB, Dependency and Env Audit

**Goal:** Clear repository, UI, and database clutter across Virat CRM: audit and list all unused or duplicate pages and remove dead routes; strip unused/dead UI buttons; audit Neon Postgres tables and drop unreferenced/excess tables; reclassify sidebar navigation buttons into clear categories with accurate functional names; remove unused source/asset files and unused or duplicate npm dependencies; and audit all environment variables to present an explicit list of unused/extra env vars for user approval before removal.
**Requirements**: CLN-PAGE-01, CLN-BTN-01, CLN-DB-01, CLN-NAV-01, CLN-FILE-01, CLN-DEP-01, CLN-ENV-01
**Depends on:** Phase 68
**Plans:** 4 plans

Plans:

- [x] 69-01-PLAN.md — Remove Dead/Duplicate Pages, Clear Dead Buttons & Reclassify/Rename Sidebar
- [x] 69-02-PLAN.md — Prune Unused Files, Dead UI Components, Legacy Scripts & Unused/Duplicate Libraries
- [x] 69-03-PLAN.md — Replace Snapshot Fallbacks, Remove Dead Schema/Routers & Drop Excess Neon Tables
- [x] 69-04-PLAN.md — User-Approved Environment Variable Cleanup & Final Deploy Verification

### Phase 70: Performance Optimization, Zero-Loop DB Efficiency, Skeleton Loaders and Stitch-Shadcn-Aceternity UI Refinement

**Goal:** Eliminate Neon Postgres compute-hour burn and background polling loops so Neon scales to zero cleanly; slash initial & navigation latency through Redis/React Query caching, column projections, batch DB writes, and parallel queries; replace spinning/blank loading states with layout-matched ShadCN `<Skeleton>` loaders across all pages and components; and refine the entire UI using Stitch MCP (`projects/14542632693020697439`), installed ShadCN UI (`radix-ui`) components, and Aceternity UI library components—eliminating self-made modals, dropdowns, raw `<select>`/`<table>` hacks, custom switches/tabs/alerts, and conflicting `globals.css` rules.
**Requirements**: PERF-70-01, PERF-70-02, PERF-70-03, PERF-70-04, PERF-70-05, SKEL-70-01, SKEL-70-02, UI-70-01, UI-70-02, UI-70-03, UI-70-04, UI-70-05
**Depends on:** Phase 69
**Plans:** 4 plans

Plans:

- [x] 70-01-PLAN.md — Zero-Loop DB Efficiency, Redis Caching, React Query Config & SQL Batching/Projections
- [x] 70-02-PLAN.md — Stitch MCP Design Sync, ShadCN & Aceternity UI Installation, CSS Cleanup & Global Skeletons
- [x] 70-03-PLAN.md — Replace Self-Made Primitives & Add Skeletons Across Shared, Auth, Dashboard, CRM, Sales & Inventory UI
- [x] 70-04-PLAN.md — Upgrade Admin, Live Map & Reports UI, Full Regression Testing, Build & Cloudflare Deploy
