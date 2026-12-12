package com.devfinity.viratcrm;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.location.LocationManager;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.CookieManager;

import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

/**
 * Shared Layer A 15-minute GPS-off dead-man's switch enforcement anchored to
 * monotonic SystemClock.elapsedRealtime() (immune to manual device clock changes).
 */
public final class GpsDeadmanHelper {
    private static final String TAG = "ViratGpsDeadman";
    public static final String PREFS_NAME = "virat_prefs";
    public static final String KEY_AUTH_TOKEN = "auth_token";
    public static final String KEY_GPS_DISABLED_AT_ELAPSED = "gps_disabled_at_elapsed";
    public static final String KEY_FORCE_LOGOUT = "session_force_logged_out";
    public static final String KEY_LOCKOUT_REASON = "lockout_reason";
    public static final String ACTION_FORCE_LOGOUT = "com.devfinity.viratcrm.FORCE_LOGOUT";
    public static final String WORK_NAME = "gps_off_deadman_check";
    public static final long GPS_OFF_CUTOFF_MS = 15 * 60 * 1000L;
    public static final String LOGOUT_REASON =
            "Session expired: Location services were turned off for more than 15 minutes";

    private static final int ALARM_REQUEST_CODE = 61009;

    private GpsDeadmanHelper() {}

    public static boolean isLocationEnabled(Context context) {
        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return lm.isLocationEnabled();
        }
        return lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
                || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
    }

    public static void handleProviderStateChanged(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(KEY_AUTH_TOKEN, null);
        if (token == null || token.isEmpty()) {
            return;
        }

        if (isLocationEnabled(context)) {
            clearPendingDeadmanSwitch(context);
        } else {
            long existing = prefs.getLong(KEY_GPS_DISABLED_AT_ELAPSED, 0L);
            if (existing <= 0L) {
                long nowElapsed = SystemClock.elapsedRealtime();
                prefs.edit().putLong(KEY_GPS_DISABLED_AT_ELAPSED, nowElapsed).apply();
                scheduleDeadmanCheck(context, nowElapsed + GPS_OFF_CUTOFF_MS);
                Log.w(TAG, "GPS disabled; armed 15-min Doze-proof dead-man switch.");
            }
        }
    }

    public static void scheduleDeadmanCheck(Context context, long triggerAtElapsed) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            PendingIntent pi = buildAlarmIntent(context);
            if (am != null && pi != null) {
                boolean canExact = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    canExact = am.canScheduleExactAlarms();
                }
                if (canExact) {
                    am.setExactAndAllowWhileIdle(
                            AlarmManager.ELAPSED_REALTIME_WAKEUP,
                            triggerAtElapsed,
                            pi
                    );
                } else {
                    am.setAndAllowWhileIdle(
                            AlarmManager.ELAPSED_REALTIME_WAKEUP,
                            triggerAtElapsed,
                            pi
                    );
                }
            }
        } catch (SecurityException se) {
            Log.w(TAG, "Exact alarm permission denied, falling back cleanly: " + se.getMessage());
        } catch (Exception e) {
            Log.w(TAG, "AlarmManager scheduling warning: " + e.getMessage());
        }

        try {
            OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(GpsOffCheckWorker.class)
                    .setInitialDelay(15, TimeUnit.MINUTES)
                    .build();
            WorkManager.getInstance(context).enqueueUniqueWork(
                    WORK_NAME,
                    ExistingWorkPolicy.KEEP,
                    work
            );
        } catch (Exception e) {
            Log.w(TAG, "WorkManager scheduling warning: " + e.getMessage());
        }
    }

    public static void clearPendingDeadmanSwitch(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.contains(KEY_GPS_DISABLED_AT_ELAPSED)) {
            prefs.edit().remove(KEY_GPS_DISABLED_AT_ELAPSED).apply();
            Log.i(TAG, "GPS re-enabled within grace period; cleared dead-man switch.");
        }

        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            PendingIntent pi = buildAlarmIntent(context);
            if (am != null && pi != null) {
                am.cancel(pi);
            }
        } catch (Exception ignored) {}

        try {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME);
        } catch (Exception ignored) {}
    }

    public static boolean checkAndEnforceExpiry(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(KEY_AUTH_TOKEN, null);
        if (token == null || token.isEmpty()) {
            return false;
        }

        if (isLocationEnabled(context)) {
            clearPendingDeadmanSwitch(context);
            return false;
        }

        long disabledAtElapsed = prefs.getLong(KEY_GPS_DISABLED_AT_ELAPSED, 0L);
        if (disabledAtElapsed <= 0L) {
            return false;
        }

        long nowElapsed = SystemClock.elapsedRealtime();
        boolean expired =
                (nowElapsed < disabledAtElapsed) ||
                (nowElapsed - disabledAtElapsed >= GPS_OFF_CUTOFF_MS);

        if (expired) {
            executeForceLogout(context);
            return true;
        }
        return false;
    }

    public static void executeForceLogout(Context context) {
        Log.e(TAG, "15-minute GPS-off dead-man switch expired; wiping native cookies & token.");
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .remove(KEY_AUTH_TOKEN)
                .remove(KEY_GPS_DISABLED_AT_ELAPSED)
                .putBoolean(LocationWatchdogHelper.KEY_TRACKING_ENABLED, false)
                .putBoolean(KEY_FORCE_LOGOUT, true)
                .putString(KEY_LOCKOUT_REASON, LOGOUT_REASON)
                .apply();

        // Purge WebView HTTP session cookies natively even if WebView is suspended/killed
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.removeAllCookies(null);
            cm.flush();
        } catch (Exception e) {
            Log.w(TAG, "CookieManager wipe warning: " + e.getMessage());
        }

        LocationWatchdogHelper.disableTracking(context);

        try {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME);
        } catch (Exception ignored) {}

        Intent logoutIntent = new Intent(ACTION_FORCE_LOGOUT);
        logoutIntent.setPackage(context.getPackageName());
        logoutIntent.putExtra("reason", LOGOUT_REASON);
        context.sendBroadcast(logoutIntent);
    }

    private static PendingIntent buildAlarmIntent(Context context) {
        Intent intent = new Intent(context, GpsOffCheckReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags);
    }
}
