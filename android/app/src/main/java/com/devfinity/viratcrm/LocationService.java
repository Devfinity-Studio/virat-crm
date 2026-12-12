package com.devfinity.viratcrm;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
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

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Enterprise Background Location Tracking Service for Virat CRM.
 * Consolidates:
 * - High-accuracy FusedLocationProviderClient tracking with immediate cold-start fix
 * - 60-second live Redis telemetry heartbeat + 5-min stationary SQLite breadcrumb
 * - Task-removal & Doze survival via LocationWatchdogHelper (AlarmManager + WorkManager)
 * - Native PROVIDERS_CHANGED GPS-off 15-min dead-man's switch enforcement
 * - Native SQLite queue persistence with 4h global window batch-sync & 100-pt staging
 */
public class LocationService extends Service {
    private static final String TAG = "ViratLocationService";
    private static final String CHANNEL_ID = "virat_location_tracking_channel";
    private static final int NOTIFICATION_ID = 28352;
    public static final String ACTION_FLUSH_BATCH = "com.devfinity.viratcrm.ACTION_FLUSH_BATCH";

    private static final long RETENTION_48_HOURS_MS = 48 * 60 * 60 * 1000L;
    private static final float SQLITE_MOVEMENT_METERS = 20f;
    private static final int HEARTBEAT_SECONDS = 60; // 1-minute live telemetry & health check

    private FusedLocationProviderClient fusedLocationClient;
    private LocationCallback locationCallback;
    private ScheduledExecutorService scheduler;
    private LocationDatabaseHelper dbHelper;

    private volatile Location lastKnownLocation = null;
    private volatile Location lastSqlLocation = null;
    private volatile long lastLocationTime = 0;
    private BroadcastReceiver gpsSwitchReceiver = null;

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            dbHelper = LocationDatabaseHelper.getInstance(this);

            // Keep up to 48h of local cold-storage breadcrumbs cleanly
            long cutoff = System.currentTimeMillis() - RETENTION_48_HOURS_MS;
            dbHelper.purgeOlderThan(cutoff);

            scheduler = Executors.newSingleThreadScheduledExecutor();

            createNotificationChannel();
            startInForeground();
            setupLocationTracking();
            setupGpsSwitchReceiver();
            startHeartbeatScheduler();

            if (LocationWatchdogHelper.isTrackingActive(this)) {
                LocationWatchdogHelper.scheduleNextWatchdogAlarm(this, LocationWatchdogHelper.WATCHDOG_INTERVAL_MS);
                LocationWatchdogHelper.schedulePeriodicWorker(this);
            }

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
            Intent launchIntent = new Intent(this, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentIntent = PendingIntent.getActivity(
                    this,
                    28352,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setContentTitle("VBPL - Field Shift Active")
                    .setContentText("Continuous background location logging is active.")
                    .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                    .setContentIntent(contentIntent)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setOngoing(true)
                    .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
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

    @SuppressLint("MissingPermission")
    private void setupLocationTracking() {
        try {
            fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);

            locationCallback = new LocationCallback() {
                @Override
                public void onLocationResult(LocationResult locationResult) {
                    if (locationResult == null) return;
                    for (Location loc : locationResult.getLocations()) {
                        if (loc != null) {
                            handleNewLocation(loc);
                        }
                    }
                }
            };

            if (!LocationWatchdogHelper.hasLocationPermission(this)) {
                Log.w(TAG, "Location permission missing in LocationService.");
                return;
            }

            // Deliver updates every ~30-60s even if stationary so timestamps & battery stay fresh
            LocationRequest locationRequest = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 60_000L)
                    .setMinUpdateDistanceMeters(0f)
                    .setMinUpdateIntervalMillis(20_000L)
                    .setMaxUpdateDelayMillis(90_000L)
                    .setWaitForAccurateLocation(false)
                    .build();

            fusedLocationClient.requestLocationUpdates(
                    locationRequest,
                    locationCallback,
                    Looper.getMainLooper()
            );

            // Immediately acquire an initial location so restarted/stationary sessions never stay null
            fetchFreshLocationAsync(false);

            Log.i(TAG, "Location updates requested (60s interval, immediate seed enabled).");
        } catch (SecurityException e) {
            Log.e(TAG, "SecurityException in setupLocationTracking: " + e.getMessage());
        } catch (Exception e) {
            Log.e(TAG, "setupLocationTracking failed: " + e.getMessage(), e);
        }
    }

    @SuppressLint("MissingPermission")
    private void fetchFreshLocationAsync(boolean forcePing) {
        if (fusedLocationClient == null || !LocationWatchdogHelper.hasLocationPermission(this)) return;

        try {
            fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                    .addOnSuccessListener(scheduler, loc -> {
                        if (loc != null) {
                            lastKnownLocation = loc;
                            lastLocationTime = System.currentTimeMillis();
                            LocationWatchdogHelper.recordStationaryIfDue(this, loc, "stationary_heartbeat");
                            LocationWatchdogHelper.sendTelemetryPing(this, loc, !forcePing);
                            LocationWatchdogHelper.evaluateSyncWindowAndFlush(this, false);
                        } else {
                            fusedLocationClient.getLastLocation()
                                    .addOnSuccessListener(scheduler, lastLoc -> {
                                        if (lastLoc != null) {
                                            lastKnownLocation = lastLoc;
                                            lastLocationTime = System.currentTimeMillis();
                                            LocationWatchdogHelper.recordStationaryIfDue(this, lastLoc, "stationary_heartbeat");
                                            LocationWatchdogHelper.sendTelemetryPing(this, lastLoc, !forcePing);
                                            LocationWatchdogHelper.evaluateSyncWindowAndFlush(this, false);
                                        }
                                    });
                        }
                    });
        } catch (Exception e) {
            Log.w(TAG, "fetchFreshLocationAsync warning: " + e.getMessage());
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
        scheduler.scheduleWithFixedDelay(new Runnable() {
            @Override
            public void run() {
                try {
                    if (!LocationWatchdogHelper.isTrackingActive(LocationService.this)) {
                        stopSelf();
                        return;
                    }

                    // 1. Check 15-min GPS-off dead-man expiry
                    if (GpsDeadmanHelper.checkAndEnforceExpiry(LocationService.this)) {
                        return;
                    }

                    long now = System.currentTimeMillis();
                    Location current = lastKnownLocation;

                    // 2. If no recent fix (>90s or null after restart), actively fetch fresh fix
                    if (current == null || (now - lastLocationTime) >= 90_000L) {
                        fetchFreshLocationAsync(false);
                        return;
                    }

                    // 3. Log stationary SQLite breadcrumb every 5 minutes and ping Redis every 60s
                    LocationWatchdogHelper.recordStationaryIfDue(LocationService.this, current, "stationary_heartbeat");
                    LocationWatchdogHelper.sendTelemetryPing(LocationService.this, current, true);
                    LocationWatchdogHelper.evaluateSyncWindowAndFlush(LocationService.this, false);
                } catch (Exception e) {
                    Log.e(TAG, "Heartbeat cycle error: " + e.getMessage());
                }
            }
        }, 10, HEARTBEAT_SECONDS, TimeUnit.SECONDS);
    }

    private void handleNewLocation(Location loc) {
        lastKnownLocation = loc;
        lastLocationTime = System.currentTimeMillis();

        boolean movedEnoughForSql = lastSqlLocation == null || loc.distanceTo(lastSqlLocation) >= SQLITE_MOVEMENT_METERS;
        if (movedEnoughForSql) {
            lastSqlLocation = loc;
            dbHelper.insert(
                    loc.getLatitude(),
                    loc.getLongitude(),
                    loc.hasAccuracy() ? loc.getAccuracy() : null,
                    loc.hasBearing() ? loc.getBearing() : null,
                    loc.hasSpeed() ? loc.getSpeed() : null,
                    "location",
                    loc.getTime() > 0 ? loc.getTime() : System.currentTimeMillis()
            );
            LocationWatchdogHelper.markDbInsertedNow(this);
        } else {
            LocationWatchdogHelper.recordStationaryIfDue(this, loc, "stationary_heartbeat");
        }

        scheduler.execute(() -> {
            LocationWatchdogHelper.sendTelemetryPing(LocationService.this, loc, true);
            LocationWatchdogHelper.evaluateSyncWindowAndFlush(LocationService.this, false);
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startInForeground();

        if (!LocationWatchdogHelper.isTrackingActive(this)) {
            Log.i(TAG, "Tracking not active in prefs; stopping LocationService cleanly.");
            stopSelf();
            return START_NOT_STICKY;
        }

        LocationWatchdogHelper.scheduleNextWatchdogAlarm(this, LocationWatchdogHelper.WATCHDOG_INTERVAL_MS);

        if (intent != null && ACTION_FLUSH_BATCH.equals(intent.getAction())) {
            scheduler.execute(() -> LocationWatchdogHelper.evaluateSyncWindowAndFlush(LocationService.this, true));
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        Log.i(TAG, "App task swiped/removed from Recents; keeping native LocationService resilient.");
        if (LocationWatchdogHelper.isTrackingActive(this)) {
            LocationWatchdogHelper.scheduleRestartAlarm(this, 1500L);
            LocationWatchdogHelper.scheduleNextWatchdogAlarm(this, LocationWatchdogHelper.WATCHDOG_INTERVAL_MS);
            LocationWatchdogHelper.enqueueImmediateRestartWork(this);
        }
        super.onTaskRemoved(rootIntent);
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
                scheduler.shutdownNow();
            }
        } catch (Exception e) {
            Log.e(TAG, "onDestroy cleanup error: " + e.getMessage(), e);
        }

        // If stopped unexpectedly by OS while shift tracking is still active, arm immediate restart
        if (LocationWatchdogHelper.isTrackingActive(this)) {
            Log.w(TAG, "LocationService destroyed while tracking active; scheduling automatic restart.");
            LocationWatchdogHelper.scheduleRestartAlarm(this, 2000L);
            LocationWatchdogHelper.enqueueImmediateRestartWork(this);
        }

        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
