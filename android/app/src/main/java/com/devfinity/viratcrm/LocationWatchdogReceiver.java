package com.devfinity.viratcrm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Doze-proof AlarmManager receiver that keeps LocationService alive after task removal
 * and ensures fresh location pings continue on schedule even under OEM Doze restrictions.
 */
public class LocationWatchdogReceiver extends BroadcastReceiver {
    private static final String TAG = "ViratWatchdogReceiver";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context appCtx = context.getApplicationContext();

        if (!LocationWatchdogHelper.isTrackingActive(appCtx)) {
            LocationWatchdogHelper.cancelWatchdog(appCtx);
            return;
        }

        if (GpsDeadmanHelper.checkAndEnforceExpiry(appCtx)) {
            return;
        }

        // Reschedule the next Doze wakeup immediately
        LocationWatchdogHelper.scheduleNextWatchdogAlarm(appCtx, LocationWatchdogHelper.WATCHDOG_INTERVAL_MS);

        // Revive LocationService if OS terminated it after app closure
        LocationWatchdogHelper.startLocationServiceSafely(appCtx);

        // If native ping is overdue (>60s), fetch a fresh fix and ping right from the wakeup window
        SharedPreferences prefs = appCtx.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
        long lastPingAt = prefs.getLong(LocationWatchdogHelper.KEY_LAST_NATIVE_PING_AT, 0L);
        boolean pingDue = (System.currentTimeMillis() - lastPingAt) >= LocationWatchdogHelper.PING_MIN_INTERVAL_MS;

        if (!pingDue) {
            return;
        }

        final PendingResult pendingResult = goAsync();
        EXECUTOR.execute(() -> {
            try {
                LocationWatchdogHelper.fetchAndSyncLocationBlocking(appCtx, false, true);
            } catch (Exception e) {
                Log.w(TAG, "Watchdog sync error: " + e.getMessage());
            } finally {
                pendingResult.finish();
            }
        });
    }
}
