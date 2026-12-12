# Requirements: Milestone 11 (Reporting Intelligence & Hierarchy Analytics)

## 1. Role-Based Report Scoping (`REP-xx`)

- **REP-01**: **Employee Scope**: Employees can only view their own individual reports (sales, daily activity, mileage, replacements).
- **REP-02**: **Manager Scope**: Managers can view aggregate reports encompassing all employees in their team (respecting the M:N graph hierarchy), plus their own individual reports.
- **REP-03**: **Admin Scope**: Admins have unrestricted access and can explicitly select to view reports for any specific employee, or select any manager to view that manager's team aggregate.

## 2. Branch-Level Reports (`BRANCH-xx`)

- **BRANCH-01**: **Branch Grouping**: Reports can be grouped and aggregated at the branch level.
- **BRANCH-02**: **Branch Filtering**: Implement dropdown filters to isolate report data to specific branches.

## 3. Visual Analytics (`VIS-xx`)

- **VIS-01**: **Sales Graphs**: Add graphical charts (bar/line) to visualize sales performance trends over time.
- **VIS-02**: **Metrics Dashboard**: Incorporate visual metrics (e.g., total sales, top employees, conversion rates) directly into the reporting UI using responsive charts (e.g., Recharts).

## 4. Daily Reports Fix (`FIX-xx`)

- **FIX-01**: **Submission Flow**: Diagnose and fix the "Submit Daily Report" form/page which is currently non-functional.

## 5. Employee Profiles (`EMP-xx`)

- **EMP-01**: **Custom Date of Joining**: The "Date of Joining" field in the Add Employee form must allow employers to input a custom date instead of defaulting to the current date.
- **EMP-02**: **Document & Photo Upload**: Support uploading and naming multiple PDF documents and a profile photo for each employee.
- **EMP-03**: **Employee Profile View**: Clicking an employee on the employee list page should open a dedicated profile view page for that employee.
- **EMP-04**: **Password Reset**: Provide an option on the employee profile page to change the employee's login password.
- **EMP-05**: **Active Sessions Display**: Display all devices/sessions where the employee is currently logged in on their profile page.

## 6. Mobile & Legal Compliance (`CAP-xx`, `COMP-xx`)

- **CAP-01**: **Mobile Application Build**: Compile web application into standalone native mobile apps for Android and iOS using Capacitor.
- **CAP-02**: **App Store Readiness**: Ensure Google Play Store guidelines, permissions, splash screens, and icons are fulfilled.
- **COMP-01**: **Legal Pages & Compliance**: Implement privacy policy, terms of service, cookie consent, and age verification accessible without requiring login.
- **COMP-02**: **Accessibility & Polish**: Improve form controls, contrast, and responsive layout for mobile screens.

## 7. Technical Debt Remediation (`DEBT-xx`)

- **DEBT-01**: **Root Directory & Script Cleanup**: Consolidate active utility scripts into `scripts/`, remove root legacy patch scripts (`patch_*.py`) and obsolete build output logs (`build_output*.txt`).
- **DEBT-02**: **Mobile Geolocation Entitlements & Battery Hardening**: Configure foreground notification channels and background geolocation permissions/entitlements for Android and iOS in Capacitor setup.
- **DEBT-03**: **Router Modularization & Service Layer**: Extract complex transaction and business logic from large routers (`sales.ts`, `users.ts`) into service helpers (`src/server/lib/services/`).
- **DEBT-04**: **Dynamic Feature Access Default Synchronization**: Implement automatic initialization sync ensuring all defined system features have default permission rows seeded in `rolePermissions`.

## 8. Codebase & Dependency Cleanup (`CLEAN-xx`)

- **CLEAN-01**: **File & Directory Cleanup**: Audit and remove unnecessary files, temporary build folders, dead scratch files, and obsolete artifacts across the workspace.
- **CLEAN-02**: **Unused Dependency Removal**: Identify and remove unused or redundant npm packages/libraries from `package.json` and prune `pnpm-lock.yaml`.
- **CLEAN-03**: **Environment Variable Audit**: Clean up unused environment variables from `src/env.js`, `.env`, and `.env.example`, ensuring all active variables are necessary and documented.
- **CLEAN-04**: **Dead Code & Reference Cleanup**: Clean up unused code references, orphaned imports, dead variables, and obsolete exports across `src/` and `tests/`.

## 9. Database & Query Optimization (`DB-OPT-xx`)

- **DB-OPT-01**: **Neon Pooler & Driver Hardening**: Configure `postgres-js` in `src/server/db/index.ts` for Neon PgBouncer transaction pooling (`prepare: false`, bounded serverless `max`, `idle_timeout`, `connect_timeout`) and pool lifecycle hooks.
- **DB-OPT-02**: **Schema Indexes & Migration Sync**: Add indexes for all 35 unindexed FK columns, `(role, feature_key)`, `(user_id, is_read, created_at)`, `lower(email)` / `lower(employee_code)`, polymorphic `files(entity_type, entity_id)`, and apply the 3 missing `system_audit_logs` indexes in Neon.
- **DB-OPT-03**: **tRPC Context & Distributed Redis Config Caching**: Cache `systemSettings` and `rolePermissions` in Upstash Redis (`ex: 300`, `redis.del` invalidation across all Vercel serverless instances), strip `password` via explicit column projection in `createTRPCContext`, and eliminate duplicate user queries in `users.getMe` / `storage.getFileUrl`.
- **DB-OPT-04**: **Unbounded Egress & SQL Aggregation**: Fix unbounded `employee_locations` scan in `location.getLiveTeam`, scope `/api/cron/mileage` incrementally, move `reports.getReportData` and `inventory.getLowStockItems` filtering/aggregation into SQL, and paginate unbounded list/REST/export routes.
- **DB-OPT-05**: **N+1 Elimination & CTE Fixes**: Replace per-customer `SUM` N+1 in `crm.getBranchCustomers` with single `LEFT JOIN ... GROUP BY`, batch `sales`/`maintenance` loops, and fix `replacements.ts` / `leaves.ts` recursive CTEs to join `virat-crm_user_managers`.
- **DB-OPT-06**: **Client Polling Consolidation**: Replace `DashboardView` 30s `getLiveTeam` poll with lightweight count query, consolidate `DashboardLayout` + `NotificationBell` 15s full notification polls via `getUnreadCount`, and tighten polling overhead across map/developer views.
- **DB-OPT-07**: **Upstash Redis Ephemeral Telemetry & Global Sync Clock**: Install `@upstash/redis`, configure `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` in `src/env.js` and `src/lib/redis.ts`, and implement zero-Neon `POST /api/telemetry/ping` storing `user:loc:${userId}` (`ex: 900`) + `SADD active:field_users` and returning UTC 4-hour boundary `nextSyncAt` plus deterministic `0–45_000` ms per-user jitter.
- **DB-OPT-08**: **Zero-Neon Admin Live Map & Telemetry Read Path**: Implement zero-Neon `GET /api/telemetry/live` (`SMEMBERS active:field_users` + `MGET user:loc:*`), eliminate per-minute/per-movement Neon hot-writes (`updateTrackingStatus`, `location-engine`, `heartbeat.pulse`), and switch `LiveTeamMap`, `admin/live-map/page.tsx`, and `DashboardView` off Neon live-location queries.
- **DB-OPT-09**: **Dual-Layer 15-Minute GPS-Off Auto-Logout (Zero DB Cron)**: Implement Android native `BackgroundLocationGuardPlugin` Layer A Doze-proof dead-man's switch (`PROVIDERS_CHANGED_ACTION`, monotonic `SystemClock.elapsedRealtime()` `gpsDisabledAtElapsed` in `SharedPreferences`, 15-min `AlarmManager.setExactAndAllowWhileIdle` + `WorkManager`, native `CookieManager.getInstance().removeAllCookies(null)` wipe + `forceLogout` bridge event) plus server-side Layer B lazy `redis.exists("user:loc:${userId}")` wrapped in 1500ms `AbortSignal.timeout` + fail-open `try/catch` (`401 GPS_TIMEOUT_LOGOUT`) while removing DB-polling GPS disconnect crons.
- **DB-OPT-10**: **Synchronized 4-Hour Cold-Storage Batch Sync & Global Redis Staging Drain**: Align Android `LocationService` / `LocationDatabaseHelper` batch uploads strictly to `serverTime`-adjusted global 4-hour `nextSyncAt` boundaries (or explicit shift punch-out), add zero-Neon `POST /api/location/stage` (`RPUSH sync:staging:${userId}`, 48h `EXPIRE`, `SADD active:staged_users ${userId}`), and refactor `POST /api/location/batch-sync` to globally drain `sync:staging:*` across all members of `active:staged_users` plus incoming SQLite points into bulk Neon `INSERT` so offline/logged-out routes are never orphaned.

## 10. Employee Self-Signup & Admin Approval (`SIGNUP-xx`)

- **SIGNUP-01**: **Full-Parity Self-Signup Form**: Expand `/signup` to collect all "Add New Employee" fields (`firstName`, `lastName`, `fatherName`, `email`, `password`, `joiningDate`, `dob`, `bloodGroup`, `role`, `joiningRole`, `branchId`, `managerIds`, auto/manual `employeeCode`, `profilePhoto`, and all 5 required onboarding documents).
- **SIGNUP-02**: **Pending Approval Queue (No Immediate Login)**: Persist self-signup submissions into `virat-crm_signup_request` (`status: "Pending"`, bcrypt-hashed password) without creating active `virat-crm_user` login credentials, notify Admins, and secure public uploads via MIME allowlist & rate limiting.
- **SIGNUP-03**: **Admin Approval Workflow in User Management**: Add a Pending Approvals tab in `/admin/users` to inspect applicant details and uploaded documents, optionally adjust role/branch/E-Code, and Approve (creating & saving login, managers, and documents) or Reject.

## Traceability

| REQ-ID    | Phase | Status |
| --------- | ----- | ------ |
| REP-01    | 49    | [x]    |
| REP-02    | 49    | [x]    |
| REP-03    | 49    | [x]    |
| BRANCH-01 | 50    | [ ]    |
| BRANCH-02 | 50    | [ ]    |
| VIS-01    | 51    | [ ]    |
| VIS-02    | 51    | [ ]    |
| FIX-01    | 48    | [x]    |
| EMP-01    | 52    | [ ]    |
| EMP-02    | 52    | [ ]    |
| EMP-03    | 52    | [ ]    |
| EMP-04    | 52    | [ ]    |
| EMP-05    | 52    | [ ]    |
| CAP-01    | 53    | [ ]    |
| CAP-02    | 53    | [ ]    |
| COMP-01   | 54    | [ ]    |
| COMP-02   | 54    | [ ]    |
| DEBT-01   | 55    | [x]    |
| DEBT-02   | 55    | [x]    |
| DEBT-03   | 55    | [x]    |
| DEBT-04   | 55    | [x]    |
| CLEAN-01  | 56    | [x]    |
| CLEAN-02  | 56    | [x]    |
| CLEAN-03  | 56    | [x]    |
| CLEAN-04  | 56    | [x]    |
| DB-OPT-01 | 61    | [x]    |
| DB-OPT-02 | 61    | [x]    |
| DB-OPT-03 | 61    | [x]    |
| DB-OPT-04 | 61    | [x]    |
| DB-OPT-05 | 61    | [x]    |
| DB-OPT-06 | 61    | [x]    |
| DB-OPT-07 | 61    | [x]    |
| DB-OPT-08 | 61    | [x]    |
| DB-OPT-09 | 61    | [x]    |
| DB-OPT-10 | 61    | [x]    |
| SIGNUP-01 | 62    | [x]    |
| SIGNUP-02 | 62    | [x]    |
| SIGNUP-03 | 62    | [x]    |
| BPS-01    | 63    | [x]    |
| BPS-02    | 63    | [x]    |
| BPS-03    | 63    | [x]    |
| BPS-04    | 63    | [x]    |
| EMP-SEED-01 | 64  | [x]    |
| EMP-SEED-02 | 64  | [x]    |
| INT-REP-01  | 65  | [x]    |
| INT-REP-02  | 65  | [x]    |
| INT-REP-03  | 65  | [x]    |
| IND-BPS-01  | 66  | [x]    |
| IND-BPS-02  | 66  | [x]    |
| BPS-ENTRY-01| 66  | [x]    |
| ONB-SMS-01  | 67  | [x]    |
| ONB-SMS-02  | 67  | [x]    |
| MAP-LOC-01  | 68  | [x]    |
| MAP-LOC-02  | 68  | [x]    |
| LOC-LOG-01  | 68  | [x]    |

