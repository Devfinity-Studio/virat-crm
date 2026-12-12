package com.devfinity.viratcrm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

/**
 * BroadcastReceiver triggered on system reboot to restore
 * background location tracking service automatically if the shift
 * is active and GPS dead-man's switch was not violated.
 */
public class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "ViratBootReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        try {
            String action = intent.getAction();

            if (Intent.ACTION_BOOT_COMPLETED.equals(action) ||
                "android.intent.action.QUICKBOOT_POWERON".equals(action) ||
                Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {

                if (LocationWatchdogHelper.isTrackingActive(context)) {
                    // elapsedRealtime resets on reboot: if GPS was off prior to reboot and is still off, force logout cleanly
                    SharedPreferences prefs = context.getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
                    long previousDisabledAt = prefs.getLong(GpsDeadmanHelper.KEY_GPS_DISABLED_AT_ELAPSED, 0L);
                    if (previousDisabledAt > 0L && !GpsDeadmanHelper.isLocationEnabled(context)) {
                        Log.w(TAG, "Device rebooted while GPS remained disabled. Enforcing dead-man logout.");
                        GpsDeadmanHelper.executeForceLogout(context);
                        return;
                    }

                    GpsDeadmanHelper.clearPendingDeadmanSwitch(context);

                    Log.i(TAG, "Device rebooted/updated with active shift. Resuming LocationService & Watchdog...");
                    LocationWatchdogHelper.scheduleNextWatchdogAlarm(context, LocationWatchdogHelper.WATCHDOG_INTERVAL_MS);
                    LocationWatchdogHelper.schedulePeriodicWorker(context);
                    LocationWatchdogHelper.enqueueImmediateRestartWork(context);
                    LocationWatchdogHelper.startLocationServiceSafely(context);
                } else {
                    Log.i(TAG, "Device rebooted/updated with no active session. LocationService not restarted.");
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "BootReceiver onReceive error: " + e.getMessage(), e);
        }
    }
}
