package com.devfinity.viratcrm;

import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * WorkManager safety net that revives LocationService and syncs location telemetry
 * if OEM background restrictions kill both the UI task and AlarmManager timers.
 */
public class LocationWatchdogWorker extends Worker {
    private static final String TAG = "ViratWatchdogWorker";

    public LocationWatchdogWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context appCtx = getApplicationContext();
        try {
            if (!LocationWatchdogHelper.isTrackingActive(appCtx)) {
                LocationWatchdogHelper.cancelWatchdog(appCtx);
                return Result.success();
            }

            if (GpsDeadmanHelper.checkAndEnforceExpiry(appCtx)) {
                return Result.success();
            }

            LocationWatchdogHelper.scheduleNextWatchdogAlarm(appCtx, LocationWatchdogHelper.WATCHDOG_INTERVAL_MS);
            LocationWatchdogHelper.startLocationServiceSafely(appCtx);
            LocationWatchdogHelper.fetchAndSyncLocationBlocking(appCtx, false, true);
            return Result.success();
        } catch (Exception e) {
            Log.w(TAG, "LocationWatchdogWorker error: " + e.getMessage());
            return Result.retry();
        }
    }
}
