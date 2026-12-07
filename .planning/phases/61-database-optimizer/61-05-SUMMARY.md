---
phase: 61
plan: 05
status: complete
wave: 3
requirements: [DB-OPT-09, DB-OPT-10]
---

# Plan 61-05 Summary: Android Native Dead-Man's Switch & Server-Aligned Batch Scheduler

- Added `androidx.work:work-runtime:2.9.1` to `android/app/build.gradle` and `SCHEDULE_EXACT_ALARM` + static `<receiver android:name=".GpsOffCheckReceiver" />` to `android/app/src/main/AndroidManifest.xml`.
- Created `GpsDeadmanHelper.java`, `GpsOffCheckReceiver.java`, and `GpsOffCheckWorker.java` implementing monotonic `SystemClock.elapsedRealtime()` 15-min GPS-off deadline, Doze-proof `AlarmManager.setExactAndAllowWhileIdle` (with `canScheduleExactAlarms()` fallback) + `WorkManager`, and native `CookieManager.getInstance().removeAllCookies(null)` + `.flush()`.
- Updated `BackgroundLocationGuardPlugin.java` (`PROVIDERS_CHANGED_ACTION` + `FORCE_LOGOUT` receivers, `handleOnResume()` check, `flushShiftBatch`, `forceLogout` Capacitor bridge event) and `BootReceiver.java`.
- Updated `LocationService.java` to ping `/api/telemetry/ping` every 5m, calibrate `server_clock_offset_ms = serverTime - System.currentTimeMillis()`, flush `>= 100` SQLite points to `/api/location/stage`, and trigger `/api/location/batch-sync` strictly at `serverTime`-adjusted `nextSyncAt` or explicit punch-out.
- Updated `src/lib/background-location-guard.ts` (`computeAdjustedDelayMs`, `forceLogout` listener), `src/lib/location-engine.ts`, `src/app/_components/location/LocationTrackerProvider.tsx` (removed 30s Neon mutation, wired `forceLogout` & `appStateChange`), `src/trpc/react.tsx` (`401 GPS_TIMEOUT_LOGOUT` interceptor), and `src/app/login/page.tsx`.
- Verified `tests/integration/location-tracking.test.ts` (10/10 tests passing) and `gradlew.bat compileDebugJavaWithJavac` (`BUILD SUCCESSFUL`).
