# Phase 68: Live Map Pin Location & Neon Location Logs Report

## Context & User Request
1. **Live Map Pin Click (`LiveTeamMap.tsx`):**
   - Clicking an employee pin must show their written/human-readable location (reverse-geocoded address/place name + lat/lng + timestamp).
2. **Live Map Pin Right-Click Context Menu (`LiveTeamMap.tsx`):**
   - Right-clicking an employee pin in Live Map view must open a context menu with options to:
     - **View Location Logs** (navigates to `/admin/reports?tab=overview&preview=location&userId=<id>`)
     - **Route Playback** (opens/navigates to Route Playback for that employee)
3. **Location Logs Report under Intelligence Reports (`reports.ts` & `admin/reports/page.tsx`):**
   - Fix `getReportData` so `attendance` computes real IST time-interval slabs (`00:00-10:00`, `10:00-14:00`, `14:00-18:00`, `18:00-21:00`) instead of hardcoded `'Field Checkpoint'` / `'GPS Point'`.
   - Display Location Logs properly with written location text, latitude/longitude, and time (`recordedAt` in IST) per interval, and ensure `@media print` prints cleanly.
4. **Neon Location Log Persistence Interval:**
   - Currently `FOUR_HOURS_MS` (`4 * 60 * 60 * 1000` = every 4 hours at UTC boundaries `00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC`) is used for `batch-sync` from Redis `sync:staging:*` to Neon `virat-crm_employee_locations`, which is why `0` rows have been written to Neon yet if devices didn't hit a 4-hour flush or punch-out. Include a more frequent / reliable flush or explicit flush path as needed during planning.
