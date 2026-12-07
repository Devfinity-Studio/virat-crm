package com.devfinity.viratcrm;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Enterprise Background Location Tracking Service for Virat CRM.
 * Consolidates:
 * - 25m distanceFilter movement tracking via FusedLocationProviderClient
 * - 5-min stationary heartbeat
 * - Native PROVIDERS_CHANGED GPS-off tamper detection
 * - Native SQLite queue persistence
 * - Strict 20-minute offline buffer cutoff with automatic session purge & force-logout
 */
public class LocationService extends Service {
    private static final String TAG = "ViratLocationService";
    private static final String CHANNEL_ID = "virat_location_tracking_channel";
    private static final int NOTIFICATION_ID = 28352;
    private static final String DEFAULT_BASE_API_URL = "https://virat-crm.vercel.app";
    public static final String ACTION_FLUSH_BATCH = "com.devfinity.viratcrm.ACTION_FLUSH_BATCH";

    private static final long RETENTION_48_HOURS_MS = 48 * 60 * 60 * 1000L;
    private static final int STAGE_THRESHOLD_POINTS = 100;
    private static final int DISTANCE_FILTER_METERS = 25;
    private static final int HEARTBEAT_SECONDS = 300; // 5 minutes
    private static final String KEY_SERVER_CLOCK_OFFSET = "server_clock_offset_ms";
    private static final String KEY_NEXT_SYNC_AT = "next_sync_at";

    private FusedLocationProviderClient fusedLocationClient;
    private LocationCallback locationCallback;
    private ScheduledExecutorService scheduler;
    private PowerManager.WakeLock wakeLock;
    private LocationDatabaseHelper dbHelper;

    private Location lastKnownLocation = null;
    private long lastLocationTime = 0;
    private BroadcastReceiver gpsSwitchReceiver = null;

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            dbHelper = LocationDatabaseHelper.getInstance(this);

            // Keep up to 48h of local cold-storage breadcrumbs cleanly
            long cutoff = System.currentTimeMillis() - RETENTION_48_HOURS_MS;
            dbHelper.purgeOlderThan(cutoff);

            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ViratCRM:LocationWakeLock");
                wakeLock.acquire(10 * 60 * 1000L);
            }

            scheduler = Executors.newSingleThreadScheduledExecutor();

            createNotificationChannel();
            startInForeground();
            setupLocationTracking();
            setupGpsSwitchReceiver();
            startHeartbeatScheduler();

            Log.i(TAG, "LocationService initialized successfully.");
        } catch (Exception e) {
            Log.e(TAG, "LocationService onCreate failed: " + e.getMessage(), e);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "VBPL Shift Tracking",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Logs shift mileage and route telemetry while on duty.");
            channel.setShowBadge(false);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void startInForeground() {
        try {
            Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setContentTitle("VBPL - Field Shift Active")
                    .setContentText("Continuous background location logging is active.")
                    .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setOngoing(true)
                    .build();

            boolean hasPermission =
                    ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                    ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && hasPermission) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            Log.e(TAG, "startInForeground failed: " + e.getMessage(), e);
        }
    }

    private void setupLocationTracking() {
        try {
            fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);

            locationCallback = new LocationCallback() {
                @Override
                public void onLocationResult(LocationResult locationResult) {
                    if (locationResult == null) return;
                    for (Location loc : locationResult.getLocations()) {
                        if (loc != null) {
                            handleNewLocation(loc, "location");
                        }
                    }
                }
            };

            boolean hasPermission =
                    ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;

            if (!hasPermission) {
                Log.w(TAG, "Fine location permission missing in LocationService.");
                return;
            }

            // Movement distanceFilter of 25m with 60s max interval
            LocationRequest locationRequest = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 60000)
                    .setMinUpdateDistanceMeters(DISTANCE_FILTER_METERS)
                    .setMinUpdateIntervalMillis(15000)
                    .setWaitForAccurateLocation(false)
                    .build();

            fusedLocationClient.requestLocationUpdates(
                    locationRequest,
                    locationCallback,
                    Looper.getMainLooper()
            );

            Log.i(TAG, "Location updates requested with " + DISTANCE_FILTER_METERS + "m distanceFilter.");
        } catch (SecurityException e) {
            Log.e(TAG, "SecurityException in setupLocationTracking: " + e.getMessage());
        } catch (Exception e) {
            Log.e(TAG, "setupLocationTracking failed: " + e.getMessage(), e);
        }
    }

    private void setupGpsSwitchReceiver() {
        try {
            gpsSwitchReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent != null && LocationManager.PROVIDERS_CHANGED_ACTION.equals(intent.getAction())) {
                        checkGpsHardwareStatus();
                    }
                }
            };
            ContextCompat.registerReceiver(
                    this,
                    gpsSwitchReceiver,
                    new IntentFilter(LocationManager.PROVIDERS_CHANGED_ACTION),
                    ContextCompat.RECEIVER_EXPORTED
            );
        } catch (Exception e) {
            Log.w(TAG, "Failed to register gpsSwitchReceiver: " + e.getMessage());
        }
    }

    private void checkGpsHardwareStatus() {
        GpsDeadmanHelper.handleProviderStateChanged(this);
        if (!GpsDeadmanHelper.isLocationEnabled(this)) {
            Log.w(TAG, "[DEADMAN] GPS hardware was manually turned off; 15m timer armed.");
        }
    }

    private void startHeartbeatScheduler() {
        // Runs every 5 minutes (HEARTBEAT_SECONDS)
        scheduler.scheduleWithFixedDelay(new Runnable() {
            @Override
            public void run() {
                try {
                    // Check GPS status
                    checkGpsHardwareStatus();

                    // Stationary heartbeat: if no movement logged in last 5 mins, insert heartbeat ping
                    long now = System.currentTimeMillis();
                    if (now - lastLocationTime >= (HEARTBEAT_SECONDS * 1000L)) {
                        if (lastKnownLocation != null) {
                            Log.d(TAG, "Inserting stationary heartbeat ping.");
                            dbHelper.insert(
                                    lastKnownLocation.getLatitude(),
                                    lastKnownLocation.getLongitude(),
                                    lastKnownLocation.hasAccuracy() ? lastKnownLocation.getAccuracy() : null,
                                    lastKnownLocation.hasBearing() ? lastKnownLocation.getBearing() : null,
                                    0f,
                                    "stationary_heartbeat",
                                    now
                            );
                        }
                    }

                    // 1. Check 15-min GPS-off dead-man expiry
                    if (GpsDeadmanHelper.checkAndEnforceExpiry(LocationService.this)) {
                        return;
                    }

                    // 2. Refresh Upstash Redis 900s TTL + sync global nextSyncAt via /api/telemetry/ping
                    if (lastKnownLocation != null) {
                        sendTelemetryPing(lastKnownLocation);
                    }

                    // 3. Flush SQLite either to Redis /stage (>=100 pre-window) or Neon /batch-sync (global window)
                    evaluateSyncWindowAndFlush(false);
                } catch (Exception e) {
                    Log.e(TAG, "Heartbeat cycle error: " + e.getMessage());
                }
            }
        }, 30, HEARTBEAT_SECONDS, TimeUnit.SECONDS);
    }

    private void handleNewLocation(Location loc, String eventType) {
        lastKnownLocation = loc;
        lastLocationTime = System.currentTimeMillis();

        dbHelper.insert(
                loc.getLatitude(),
                loc.getLongitude(),
                loc.hasAccuracy() ? loc.getAccuracy() : null,
                loc.hasBearing() ? loc.getBearing() : null,
                loc.hasSpeed() ? loc.getSpeed() : null,
                eventType,
                loc.getTime() > 0 ? loc.getTime() : System.currentTimeMillis()
        );

        // Ping Redis immediately on movement if >5m since last ping, and check 100+ stage / 4h window
        scheduler.execute(() -> {
            sendTelemetryPing(loc);
            evaluateSyncWindowAndFlush(false);
        });
    }

    private String getBaseApiUrl(SharedPreferences prefs) {
        String custom = prefs.getString("api_base_url", null);
        return (custom != null && !custom.isEmpty()) ? custom : DEFAULT_BASE_API_URL;
    }

    private Integer getBatteryLevel() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) {
                int level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (level >= 0 && level <= 100) return level;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private void sendTelemetryPing(Location loc) {
        try {
            SharedPreferences prefs = getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
            String token = prefs.getString(GpsDeadmanHelper.KEY_AUTH_TOKEN, null);
            if (token == null || token.isEmpty()) return;

            JSONObject payload = new JSONObject();
            payload.put("lat", loc.getLatitude());
            payload.put("lng", loc.getLongitude());
            payload.put("accuracy", loc.hasAccuracy() ? loc.getAccuracy() : 10.0);
            if (loc.hasBearing()) payload.put("heading", loc.getBearing());
            if (loc.hasSpeed()) payload.put("speed", loc.getSpeed());
            Integer battery = getBatteryLevel();
            if (battery != null) payload.put("batteryLevel", battery);
            payload.put("timestamp", loc.getTime() > 0 ? loc.getTime() : System.currentTimeMillis());

            String pingUrl = getBaseApiUrl(prefs) + "/api/telemetry/ping";
            HttpResponse res = postJson(pingUrl, token, payload);
            if (res.code >= 200 && res.code < 300 && res.body != null) {
                JSONObject json = new JSONObject(res.body);
                if (json.has("serverTime") && json.has("nextSyncAt")) {
                    long serverTime = json.getLong("serverTime");
                    long nextSyncAt = json.getLong("nextSyncAt");
                    long clockOffset = serverTime - System.currentTimeMillis();
                    prefs.edit()
                            .putLong(KEY_SERVER_CLOCK_OFFSET, clockOffset)
                            .putLong(KEY_NEXT_SYNC_AT, nextSyncAt)
                            .apply();
                }
            } else if (res.code == 401) {
                Log.w(TAG, "Server returned 401 on /api/telemetry/ping.");
                GpsDeadmanHelper.executeForceLogout(this);
            }
        } catch (Exception e) {
            Log.w(TAG, "Telemetry ping failed (non-fatal): " + e.getMessage());
        }
    }

    private synchronized void evaluateSyncWindowAndFlush(boolean forcePunchOut) {
        try {
            SharedPreferences prefs = getSharedPreferences(GpsDeadmanHelper.PREFS_NAME, Context.MODE_PRIVATE);
            String token = prefs.getString(GpsDeadmanHelper.KEY_AUTH_TOKEN, null);
            if (token == null || token.isEmpty()) return;

            long clockOffset = prefs.getLong(KEY_SERVER_CLOCK_OFFSET, 0L);
            long adjustedNow = System.currentTimeMillis() + clockOffset;
            long nextSyncAt = prefs.getLong(KEY_NEXT_SYNC_AT, 0L);
            int queuedCount = dbHelper.getCount();

            boolean inGlobalWindow = nextSyncAt > 0L && adjustedNow >= nextSyncAt;
            if (forcePunchOut || inGlobalWindow) {
                flushQueueToEndpoint(
                        prefs,
                        token,
                        getBaseApiUrl(prefs) + "/api/location/batch-sync",
                        forcePunchOut ? "punch_out" : "global_window"
                );
            } else if (queuedCount >= STAGE_THRESHOLD_POINTS) {
                flushQueueToEndpoint(
                        prefs,
                        token,
                        getBaseApiUrl(prefs) + "/api/location/stage",
                        null
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "Sync evaluation error: " + e.getMessage());
        }
    }

    private void flushQueueToEndpoint(
            SharedPreferences prefs,
            String token,
            String endpointUrl,
            @Nullable String syncTrigger
    ) {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                try {
                    wakeLock.acquire(30000L);
                } catch (Exception ignored) {}
            }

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
                if (res.body != null) {
                    JSONObject json = new JSONObject(res.body);
                    if (json.has("serverTime") && json.has("nextSyncAt")) {
                        long serverTime = json.getLong("serverTime");
                        long nextSyncAt = json.getLong("nextSyncAt");
                        prefs.edit()
                                .putLong(KEY_SERVER_CLOCK_OFFSET, serverTime - System.currentTimeMillis())
                                .putLong(KEY_NEXT_SYNC_AT, nextSyncAt)
                                .putLong("last_successful_sync", serverTime)
                                .apply();
                    }
                }
                Log.d(TAG, "Flushed " + ids.size() + " points to " + endpointUrl);
            } else if (res.code == 401) {
                Log.w(TAG, "Server returned 401 on " + endpointUrl + "; triggering forceLogout.");
                GpsDeadmanHelper.executeForceLogout(this);
            } else {
                Log.w(TAG, "HTTP " + res.code + " from " + endpointUrl);
            }
        } catch (Exception e) {
            Log.w(TAG, "Endpoint flush failure (queued offline): " + e.getMessage());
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

    private HttpResponse postJson(String urlString, String token, JSONObject payload) throws Exception {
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

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startInForeground();
        if (intent != null && ACTION_FLUSH_BATCH.equals(intent.getAction())) {
            scheduler.execute(() -> evaluateSyncWindowAndFlush(true));
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        try {
            if (fusedLocationClient != null && locationCallback != null) {
                fusedLocationClient.removeLocationUpdates(locationCallback);
            }
            if (gpsSwitchReceiver != null) {
                unregisterReceiver(gpsSwitchReceiver);
            }
            if (scheduler != null) {
                scheduler.shutdown();
            }
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception e) {
            Log.e(TAG, "onDestroy cleanup error: " + e.getMessage(), e);
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
