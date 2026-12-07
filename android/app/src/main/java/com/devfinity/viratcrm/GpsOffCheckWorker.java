package com.devfinity.viratcrm;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * Redundant WorkManager worker enforcing the 15-minute GPS-off dead-man's switch.
 */
public class GpsOffCheckWorker extends Worker {
    public GpsOffCheckWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        GpsDeadmanHelper.checkAndEnforceExpiry(getApplicationContext());
        return Result.success();
    }
}
