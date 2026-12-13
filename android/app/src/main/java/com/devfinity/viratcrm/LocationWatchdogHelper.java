package com.devfinity.viratcrm;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.android.gms.tasks.Tasks;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Coordinates lifecycle resilience, Doze-proof AlarmManager + WorkManager watchdogs,
 * and shared telemetry ping / SQLite batch-sync HTTP delivery so tracking continues
 * seamlessly even after the app task is swiped away or closed.
 */
public final class LocationWatchdogHelper {
    private static final String TAG = "ViratLocWatchdog";

    public static final String KEY_TRACKING_ENABLED = "tracking_enabled";
    public static final String KEY_API_BASE_URL = "api_base_url";
    public static final String KEY_LAST_NATIVE_PING_AT = "last_native_ping_at";
    public static final String KEY_LAST_DB_INSERT_AT = "last_native_db_insert_at";
    public static final String KEY_SERVER_CLOCK_OFFSET = "server_clock_offset_ms";
    public static final String KEY_NEXT_SYNC_AT = "next_sync_at";
    public static final String KEY_LAST_SUCCESSFUL_SYNC = "last_successful_sync";

    public static final String DEFAULT_BASE_API_URL = "https://crm.viratbioplaantec.com";
    public static final int STAGE_THRESHOLD_POINTS = 100;
    public static final long PING_MIN_INTERVAL_MS = 45_000L;
    public static final long WATCHDOG_INTERVAL_MS = 120_000L; // 2 minutes Doze wakeup
    public static final long STATIONARY_SQLITE_INTERVAL_MS = 300_000L; // 5 minutes

    private static final int WATCHDOG_ALARM_REQUEST_CODE = 61010;
    private static final int RESTART_ALARM_REQUEST_CODE = 61011;
    private static final String PERIODIC_WORK_NAME = "virat_location_watchdog_periodic";
    private static final String IMMEDIATE_RESTART_WORK_NAME = "virat_location_immediate_restart";

    private static final Object SYNC_LOCK = new Object();

    private LocationWatchdogHelper() {}

    public static void enableTracking(
            Context context,
            @Nullable String token,
            @Nullable String apiBaseUrl
    ) {
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();

        if (token != null && !token.isEmpty()) {
            editor.putString(GpsDeadmanHelper.KEY_AUTH_TOKEN, token);
            editor.putLong("last_token_update", System.currentTimeMillis());
            editor.putBoolean(GpsDeadmanHelper.KEY_FORCE_LOGOUT, false);
            editor.remove(GpsDeadmanHelper.KEY_LOCKOUT_REASON);
            editor.putLong(KEY_LAST_SUCCESSFUL_SYNC, System.currentTimeMillis());
        }

        if (isValidHttpUrl(apiBaseUrl)) {
            editor.putString(KEY_API_BASE_URL, stripTrailingSlash(apiBaseUrl));
        }

        editor.putBoolean(KEY_TRACKING_ENABLED, true);
        editor.apply();

        scheduleNextWatchdogAlarm(appCtx, WATCHDOG_INTERVAL_MS);
        schedulePeriodicWorker(appCtx);
        startLocationServiceSafely(appCtx);
    }

    public static void updateTokenAndBaseUrl(
            Context context,
            @Nullable String token,
            @Nullable String apiBaseUrl
    ) {
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();

        if (token != null && !token.isEmpty()) {
            editor.putString(GpsDeadmanHelper.KEY_AUTH_TOKEN, token);
            editor.putLong("last_token_update", System.currentTimeMillis());
            editor.putBoolean(GpsDeadmanHelper.KEY_FORCE_LOGOUT, false);
            editor.remove(GpsDeadmanHelper.KEY_LOCKOUT_REASON);
            editor.putLong(KEY_LAST_SUCCESSFUL_SYNC, System.currentTimeMillis());
        }

        if (isValidHttpUrl(apiBaseUrl)) {
            editor.putString(KEY_API_BASE_URL, stripTrailingSlash(apiBaseUrl));
        }

        editor.apply();
    }

    public static void disableTracking(Context context) {
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_TRACKING_ENABLED, false).apply();

        cancelWatchdog(appCtx);

        try {
            appCtx.stopService(new Intent(appCtx, LocationService.class));
        } catch (Exception e) {
            Log.w(TAG, "stopService warning: " + e.getMessage());
        }
    }

    public static boolean isTrackingActive(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(GpsDeadmanHelper.KEY_AUTH_TOKEN, null);
        boolean forceLogout = prefs.getBoolean(GpsDeadmanHelper.KEY_FORCE_LOGOUT, false);
        boolean trackingEnabled = prefs.getBoolean(KEY_TRACKING_ENABLED, true);
        return token != null && !token.isEmpty() && !forceLogout && trackingEnabled;
    }

    public static boolean hasLocationPermission(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean startLocationServiceSafely(Context context) {
        Context appCtx = context.getApplicationContext();
        if (!isTrackingActive(appCtx) || !hasLocationPermission(appCtx)) {
            return false;
        }
        try {
            Intent serviceIntent = new Intent(appCtx, LocationService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(serviceIntent);
            } else {
                appCtx.startService(serviceIntent);
            }
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Could not start foreground LocationService from background context: " + e.getMessage());
            return false;
        }
    }

    public static void scheduleRestartAlarm(Context context, long delayMs) {
        if (!isTrackingActive(context)) return;
        scheduleAlarmInternal(context, RESTART_ALARM_REQUEST_CODE, delayMs);
    }

    public static void scheduleNextWatchdogAlarm(Context context, long delayMs) {
        if (!isTrackingActive(context)) return;
        scheduleAlarmInternal(context, WATCHDOG_ALARM_REQUEST_CODE, delayMs);
    }

    private static void scheduleAlarmInternal(Context context, int requestCode, long delayMs) {
        try {
            Context appCtx = context.getApplicationContext();
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            PendingIntent pi = buildWatchdogAlarmIntent(appCtx, requestCode);
            if (am == null || pi == null) return;

            long triggerAtElapsed = SystemClock.elapsedRealtime() + Math.max(1000L, delayMs);
            boolean canExact = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                canExact = am.canScheduleExactAlarms();
            }

            if (canExact) {
                am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAtElapsed, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAtElapsed, pi);
            }
        } catch (SecurityException se) {
            Log.w(TAG, "Exact alarm permission unavailable, falling back: " + se.getMessage());
            try {
                AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
                PendingIntent pi = buildWatchdogAlarmIntent(context, requestCode);
                if (am != null && pi != null) {
                    am.setAndAllowWhileIdle(
                            AlarmManager.ELAPSED_REALTIME_WAKEUP,
                            SystemClock.elapsedRealtime() + Math.max(1000L, delayMs),
                            pi
                    );
                }
            } catch (Exception ignored) {}
        } catch (Exception e) {
            Log.w(TAG, "Watchdog alarm scheduling warning: " + e.getMessage());
        }
    }

    public static void schedulePeriodicWorker(Context context) {
        if (!isTrackingActive(context)) return;
        try {
            PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(
                    LocationWatchdogWorker.class,
                    15,
                    TimeUnit.MINUTES
            ).build();
            WorkManager.getInstance(context.getApplicationContext()).enqueueUniquePeriodicWork(
                    PERIODIC_WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    work
            );
        } catch (Exception e) {
            Log.w(TAG, "Periodic watchdog WorkManager warning: " + e.getMessage());
        }
    }

    public static void enqueueImmediateRestartWork(Context context) {
        if (!isTrackingActive(context)) return;
        try {
            OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(LocationWatchdogWorker.class)
                    .setInitialDelay(2, TimeUnit.SECONDS)
                    .build();
            WorkManager.getInstance(context.getApplicationContext()).enqueueUniqueWork(
                    IMMEDIATE_RESTART_WORK_NAME,
                    ExistingWorkPolicy.REPLACE,
                    work
            );
        } catch (Exception e) {
            Log.w(TAG, "Immediate restart WorkManager warning: " + e.getMessage());
        }
    }

    public static void cancelWatchdog(Context context) {
        Context appCtx = context.getApplicationContext();
        try {
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                PendingIntent watchdogPi = buildWatchdogAlarmIntent(appCtx, WATCHDOG_ALARM_REQUEST_CODE);
                PendingIntent restartPi = buildWatchdogAlarmIntent(appCtx, RESTART_ALARM_REQUEST_CODE);
                if (watchdogPi != null) am.cancel(watchdogPi);
                if (restartPi != null) am.cancel(restartPi);
            }
        } catch (Exception ignored) {}

        try {
            WorkManager wm = WorkManager.getInstance(appCtx);
            wm.cancelUniqueWork(PERIODIC_WORK_NAME);
            wm.cancelUniqueWork(IMMEDIATE_RESTART_WORK_NAME);
        } catch (Exception ignored) {}
    }

    private static PendingIntent buildWatchdogAlarmIntent(Context context, int requestCode) {
        Intent intent = new Intent(context, LocationWatchdogReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    public static String getBaseApiUrl(SharedPreferences prefs) {
        String custom = prefs.getString(KEY_API_BASE_URL, null);
        return isValidHttpUrl(custom) ? stripTrailingSlash(custom) : DEFAULT_BASE_API_URL;
    }

    @Nullable
    public static Integer getBatteryLevel(Context context) {
        try {
            BatteryManager bm = (BatteryManager) context.getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) {
                int level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (level >= 0 && level <= 100) return level;
            }
        } catch (Exception ignored) {}
        return null;
    }

    /**
     * Resolves a fresh GPS/network fix (with getLastLocation fallback), persists a
     * stationary SQLite record if due, sends a telemetry ping, and checks sync windows.
     */
    @SuppressLint("MissingPermission")
    @Nullable
    public static Location fetchAndSyncLocationBlocking(
            Context context,
            boolean forcePing,
            boolean allowStationaryDbInsert
    ) {
        Context appCtx = context.getApplicationContext();
        if (!isTrackingActive(appCtx) || !hasLocationPermission(appCtx)) {
            return null;
        }
        if (GpsDeadmanHelper.checkAndEnforceExpiry(appCtx)) {
            return null;
        }

        PowerManager.WakeLock wl = acquireShortWakeLock(appCtx, "ViratCRM:WatchdogSyncLock", 20_000L);
        try {
            FusedLocationProviderClient client = LocationServices.getFusedLocationProviderClient(appCtx);
            Location loc = null;

            try {
                loc = Tasks.await(
                        client.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null),
                        8,
                        TimeUnit.SECONDS
                );
            } catch (Exception e) {
                Log.d(TAG, "getCurrentLocation fallback to getLastLocation: " + e.getMessage());
            }

            if (loc == null) {
                try {
                    loc = Tasks.await(client.getLastLocation(), 4, TimeUnit.SECONDS);
                } catch (Exception ignored) {}
            }

            if (loc != null) {
                if (allowStationaryDbInsert) {
                    recordStationaryIfDue(appCtx, loc, "watchdog_heartbeat");
                }
                sendTelemetryPing(appCtx, loc, !forcePing);
            }

            evaluateSyncWindowAndFlush(appCtx, false);
            return loc;
        } finally {
            releaseWakeLockQuietly(wl);
        }
    }

    public static void recordStationaryIfDue(Context context, Location loc, String eventType) {
        SharedPreferences prefs = context.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long lastInsertAt = prefs.getLong(KEY_LAST_DB_INSERT_AT, 0L);
        if (now - lastInsertAt >= STATIONARY_SQLITE_INTERVAL_MS) {
            LocationDatabaseHelper.getInstance(context).insert(
                    loc.getLatitude(),
                    loc.getLongitude(),
                    loc.hasAccuracy() ? loc.getAccuracy() : null,
                    loc.hasBearing() ? loc.getBearing() : null,
                    loc.hasSpeed() ? loc.getSpeed() : 0f,
                    eventType,
                    loc.getTime() > 0 ? loc.getTime() : now
            );
            prefs.edit().putLong(KEY_LAST_DB_INSERT_AT, now).apply();
        }
    }

    public static void markDbInsertedNow(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putLong(KEY_LAST_DB_INSERT_AT, System.currentTimeMillis()).apply();
    }

    public static void sendTelemetryPing(Context context, Location loc, boolean respectMinInterval) {
        if (loc == null) return;
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(GpsDeadmanHelper.KEY_AUTH_TOKEN, null);
        if (token == null || token.isEmpty() || !isTrackingActive(appCtx)) return;

        long now = System.currentTimeMillis();
        if (respectMinInterval) {
            long lastPingAt = prefs.getLong(KEY_LAST_NATIVE_PING_AT, 0L);
            if (now - lastPingAt < PING_MIN_INTERVAL_MS) {
                return;
            }
        }

        PowerManager.WakeLock wl = acquireShortWakeLock(appCtx, "ViratCRM:PingLock", 15_000L);
        try {
            JSONObject payload = new JSONObject();
            payload.put("lat", loc.getLatitude());
            payload.put("lng", loc.getLongitude());
            payload.put("accuracy", loc.hasAccuracy() ? loc.getAccuracy() : 10.0);
            if (loc.hasBearing()) payload.put("heading", loc.getBearing());
            if (loc.hasSpeed()) payload.put("speed", loc.getSpeed());
            Integer battery = getBatteryLevel(appCtx);
            if (battery != null) payload.put("batteryLevel", battery);
            payload.put("timestamp", loc.getTime() > 0 ? loc.getTime() : now);

            String pingUrl = getBaseApiUrl(prefs) + "/api/telemetry/ping";
            HttpResponse res = postJson(pingUrl, token, payload);
            if (res.code >= 200 && res.code < 300) {
                SharedPreferences.Editor editor = prefs.edit().putLong(KEY_LAST_NATIVE_PING_AT, System.currentTimeMillis());
                if (res.body != null && !res.body.isEmpty()) {
                    JSONObject json = new JSONObject(res.body);
                    if (json.has("serverTime") && json.has("nextSyncAt")) {
                        long serverTime = json.getLong("serverTime");
                        long nextSyncAt = json.getLong("nextSyncAt");
                        long clockOffset = serverTime - System.currentTimeMillis();
                        editor.putLong(KEY_SERVER_CLOCK_OFFSET, clockOffset)
                              .putLong(KEY_NEXT_SYNC_AT, nextSyncAt);
                    }
                }
                editor.apply();
            } else if (res.code == 401) {
                Log.w(TAG, "Server returned 401 on /api/telemetry/ping.");
                GpsDeadmanHelper.executeForceLogout(appCtx);
            }
        } catch (Exception e) {
            Log.w(TAG, "Telemetry ping failed (non-fatal): " + e.getMessage());
        } finally {
            releaseWakeLockQuietly(wl);
        }
    }

    public static void evaluateSyncWindowAndFlush(Context context, boolean forcePunchOut) {
        synchronized (SYNC_LOCK) {
            Context appCtx = context.getApplicationContext();
            try {
                SharedPreferences prefs = appCtx.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
                String token = prefs.getString(GpsDeadmanHelper.KEY_AUTH_TOKEN, null);
                if (token == null || token.isEmpty()) return;

                LocationDatabaseHelper dbHelper = LocationDatabaseHelper.getInstance(appCtx);
                long clockOffset = prefs.getLong(KEY_SERVER_CLOCK_OFFSET, 0L);
                long adjustedNow = System.currentTimeMillis() + clockOffset;
                long nextSyncAt = prefs.getLong(KEY_NEXT_SYNC_AT, 0L);
                int queuedCount = dbHelper.getCount();

                boolean inGlobalWindow = nextSyncAt > 0L && adjustedNow >= nextSyncAt;
                if (forcePunchOut || inGlobalWindow) {
                    flushQueueToEndpoint(
                            appCtx,
                            prefs,
                            dbHelper,
                            token,
                            getBaseApiUrl(prefs) + "/api/location/batch-sync",
                            forcePunchOut ? "punch_out" : "global_window"
                    );
                } else if (queuedCount >= STAGE_THRESHOLD_POINTS) {
                    flushQueueToEndpoint(
                            appCtx,
                            prefs,
                            dbHelper,
                            token,
                            getBaseApiUrl(prefs) + "/api/location/stage",
                            null
                    );
                }
            } catch (Exception e) {
                Log.w(TAG, "Sync evaluation error: " + e.getMessage());
            }
        }
    }

    private static void flushQueueToEndpoint(
            Context context,
            SharedPreferences prefs,
            LocationDatabaseHelper dbHelper,
            String token,
            String endpointUrl,
            @Nullable String syncTrigger
    ) {
        PowerManager.WakeLock wl = acquireShortWakeLock(context, "ViratCRM:FlushLock", 30_000L);
        try {
            List<LocationDatabaseHelper.QueueEntry> batch = dbHelper.getBatch(250);
            if (batch.isEmpty() && syncTrigger == null) return;

            JSONArray arr = new JSONArray();
            final List<Long> ids = new ArrayList<>();
            for (LocationDatabaseHelper.QueueEntry entry : batch) {
                arr.put(entry.json);
                ids.add(entry.id);
            }

            JSONObject payload = new JSONObject();
            payload.put("locations", arr);
            if (syncTrigger != null) {
                payload.put("syncTrigger", syncTrigger);
            }

            HttpResponse res = postJson(endpointUrl, token, payload);
            if (res.code >= 200 && res.code < 300) {
                if (!ids.isEmpty()) {
                    dbHelper.deleteBatch(ids);
                }
                if (res.body != null && !res.body.isEmpty()) {
                    JSONObject json = new JSONObject(res.body);
                    if (json.has("serverTime") && json.has("nextSyncAt")) {
                        long serverTime = json.getLong("serverTime");
                        long nextSyncAt = json.getLong("nextSyncAt");
                        prefs.edit()
                                .putLong(KEY_SERVER_CLOCK_OFFSET, serverTime - System.currentTimeMillis())
                                .putLong(KEY_NEXT_SYNC_AT, nextSyncAt)
                                .putLong(KEY_LAST_SUCCESSFUL_SYNC, serverTime)
                                .apply();
                    }
                }
                Log.d(TAG, "Flushed " + ids.size() + " points to " + endpointUrl);
            } else if (res.code == 401) {
                Log.w(TAG, "Server returned 401 on " + endpointUrl + "; triggering forceLogout.");
                GpsDeadmanHelper.executeForceLogout(context);
            } else {
                Log.w(TAG, "HTTP " + res.code + " from " + endpointUrl);
            }
        } catch (Exception e) {
            Log.w(TAG, "Endpoint flush failure (queued offline): " + e.getMessage());
        } finally {
            releaseWakeLockQuietly(wl);
        }
    }

    private static class HttpResponse {
        final int code;
        final String body;
        HttpResponse(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }

    private static HttpResponse postJson(String urlString, String token, JSONObject payload) throws Exception {
        URL url = new URL(urlString);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        try {
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setDoOutput(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            byte[] out = payload.toString().getBytes("UTF-8");
            try (OutputStream os = conn.getOutputStream()) {
                os.write(out);
            }

            int responseCode = conn.getResponseCode();
            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                    responseCode >= 200 && responseCode < 400 ? conn.getInputStream() : conn.getErrorStream()
            ))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            } catch (Exception ignored) {}
            return new HttpResponse(responseCode, sb.toString());
        } finally {
            conn.disconnect();
        }
    }

    @Nullable
    private static PowerManager.WakeLock acquireShortWakeLock(Context context, String tag, long timeoutMs) {
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                PowerManager.WakeLock wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, tag);
                wl.setReferenceCounted(false);
                wl.acquire(timeoutMs);
                return wl;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static void releaseWakeLockQuietly(@Nullable PowerManager.WakeLock wl) {
        if (wl != null) {
            try {
                if (wl.isHeld()) wl.release();
            } catch (Exception ignored) {}
        }
    }

    private static boolean isValidHttpUrl(@Nullable String url) {
        return url != null && (url.startsWith("https://") || url.startsWith("http://"));
    }

    private static String stripTrailingSlash(String url) {
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
