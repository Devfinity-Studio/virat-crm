package com.devfinity.viratcrm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Doze-proof AlarmManager receiver checking elapsed-realtime 15-minute GPS-off deadline.
 */
public class GpsOffCheckReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        GpsDeadmanHelper.checkAndEnforceExpiry(context);
    }
}
