package com.devfinity.viratcrm;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Backwards-compatibility bridge plugin.
 */
@CapacitorPlugin(name = "LocationBridge")
public class LocationBridgePlugin extends Plugin {
    private static final String TAG = "ViratLocationBridge";

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void getAppInfo(PluginCall call) {
        try {
            Context context = getContext();
            PackageManager pm = context.getPackageManager();
            PackageInfo pInfo = pm.getPackageInfo(context.getPackageName(), 0);

            long buildNumber;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                buildNumber = pInfo.getLongVersionCode();
            } else {
                buildNumber = pInfo.versionCode;
            }

            JSObject ret = new JSObject();
            ret.put("name", "VBPL");
            ret.put("packageId", context.getPackageName());
            ret.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.1.7");
            ret.put("versionCode", buildNumber);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Failed to get app info: " + e.getMessage());
            call.reject("Failed to get app info: " + e.getMessage());
        }
    }

    @PluginMethod
    public void startService(PluginCall call) {
        try {
            Context context = getContext();
            String token = call.getString("token");
            String apiBaseUrl = call.getString("apiBaseUrl");

            LocationWatchdogHelper.enableTracking(context, token, apiBaseUrl);

            Log.i(TAG, "Native LocationService & watchdog started via LocationBridge.");
            call.resolve();
        } catch (Exception e) {
            Log.e(TAG, "Failed to start native LocationService: " + e.getMessage());
            call.reject("Failed to start native LocationService: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        try {
            Context context = getContext();
            LocationWatchdogHelper.disableTracking(context);
            Log.i(TAG, "Native LocationService & watchdog stopped via LocationBridge.");
            call.resolve();
        } catch (Exception e) {
            Log.e(TAG, "Failed to stop native LocationService: " + e.getMessage());
            call.reject("Failed to stop native LocationService: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setToken(PluginCall call) {
        try {
            String token = call.getString("token");
            String apiBaseUrl = call.getString("apiBaseUrl");
            LocationWatchdogHelper.updateTokenAndBaseUrl(getContext(), token, apiBaseUrl);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to set token: " + e.getMessage());
        }
    }
}
