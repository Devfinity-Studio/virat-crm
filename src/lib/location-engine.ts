import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import {
  enqueueLocation,
  flushOfflineQueue,
  setOfflineStartedAt,
  clearOfflineStartedAt,
  isBufferExpired,
  setLockedOut,
  isLockedOut,
} from "./offline-location-queue";

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
  "BackgroundGeolocation",
);

import { LocationBridge } from "./version-checker";

export type PermissionState = "GRANTED" | "DENIED" | "PROMPT" | "NOT_SUPPORTED";

export interface LocationCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: Date;
}

export interface LocationEngineCallbacks {
  onPositionUpdate?: (pos: LocationCoordinates) => void;
  onPermissionChange?: (state: PermissionState) => void;
  onOfflineStatusChange?: (isOffline: boolean) => void;
  onLockout?: (reason: string) => void;
}

const PERSIST_INTERVAL_MS = 60 * 1000; // 60 seconds ping interval
const HEALTH_POLL_INTERVAL_MS = 30 * 1000;

class LocationEngine {
  private isRunning = false;
  private isNative = false;
  private watchId: number | null = null;
  private nativeWatcherId: string | null = null;
  private persistenceTimer: ReturnType<typeof setInterval> | null = null;
  private healthPollTimer: ReturnType<typeof setInterval> | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private latestPosition: LocationCoordinates | null = null;
  private lastPersistedAt: number = 0;
  private callbacks: LocationEngineCallbacks = {};

  constructor() {
    this.isNative =
      typeof window !== "undefined" && Capacitor.isNativePlatform();
  }

  public setCallbacks(callbacks: LocationEngineCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  /**
   * Check current geolocation permission status.
   */
  public async checkPermission(): Promise<PermissionState> {
    if (typeof window === "undefined") return "NOT_SUPPORTED";

    if (this.isNative) {
      try {
        // Native background location permissions
        return "GRANTED";
      } catch {
        return "PROMPT";
      }
    }

    if (!("permissions" in navigator) || !("geolocation" in navigator)) {
      return "NOT_SUPPORTED";
    }

    try {
      const status = await navigator.permissions.query({
        name: "geolocation" as PermissionName,
      });
      if (status.state === "granted") return "GRANTED";
      if (status.state === "denied") return "DENIED";
      return "PROMPT";
    } catch {
      return "PROMPT";
    }
  }

  /**
   * Request location permission from user.
   */
  public async requestPermission(): Promise<boolean> {
    if (typeof window === "undefined") return false;

    if (this.isNative) {
      // In Capacitor native, background geolocation requests fine + coarse + background
      return true;
    }

    return new Promise((resolve) => {
      if (!("geolocation" in navigator)) {
        resolve(false);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        () => {
          this.callbacks.onPermissionChange?.("GRANTED");
          resolve(true);
        },
        (error) => {
          console.warn("Geolocation permission prompt error:", error);
          this.callbacks.onPermissionChange?.("DENIED");
          resolve(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    });
  }

  /**
   * Request Screen Wake Lock for Web browser layer.
   */
  private async acquireWakeLock(): Promise<void> {
    if (typeof window === "undefined" || this.isNative) return;
    if ("wakeLock" in navigator && !this.wakeLock) {
      try {
        this.wakeLock = await navigator.wakeLock.request("screen");
        this.wakeLock.addEventListener("release", () => {
          this.wakeLock = null;
        });
      } catch (err) {
        console.warn("Wake Lock request failed:", err);
      }
    }
  }

  /**
   * Start high-accuracy location tracking engine.
   */
  public async startTracking(): Promise<boolean> {
    if (this.isRunning || typeof window === "undefined") return true;

    // Check if employee was already locked out
    if (isLockedOut()) {
      this.callbacks.onLockout?.("Offline timeout lockout active.");
      return false;
    }

    this.isRunning = true;
    await this.acquireWakeLock();

    // Re-acquire wake lock on visibility change (Web)
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }

    // Network listeners
    window.addEventListener("online", this.handleOnline);
    window.addEventListener("offline", this.handleOffline);

    // Initial online probe
    if (!navigator.onLine) {
      this.handleOffline();
    } else {
      void this.probeHealth();
    }

    // Start 30s health polling for resilient reconnection
    this.healthPollTimer = setInterval(() => {
      void this.probeHealth();
    }, HEALTH_POLL_INTERVAL_MS);

    // Start 60-second persistent checkpoint flush timer
    this.persistenceTimer = setInterval(() => {
      void this.persistCurrentCheckpoint();
    }, PERSIST_INTERVAL_MS);

    if (this.isNative) {
      return this.startNativeTracking();
    } else {
      return this.startWebTracking();
    }
  }

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === "visible") {
      void this.acquireWakeLock();
    }
  };

  /**
   * Web Geolocation Watcher
   */
  private startWebTracking(): boolean {
    if (!("geolocation" in navigator)) {
      console.warn("Geolocation API not available in browser");
      return false;
    }

    this.watchId = navigator.geolocation.watchPosition(
      (position) => {
        this.handleNewPosition({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy ?? null,
          heading: position.coords.heading ?? null,
          speed: position.coords.speed ?? null,
          recordedAt: new Date(position.timestamp),
        });
      },
      (error) => {
        console.warn("Geolocation watch update:", error.message);
        if (error.code === error.PERMISSION_DENIED) {
          this.callbacks.onPermissionChange?.("DENIED");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      },
    );

    return true;
  }

  /**
   * Android APK Native Background Geolocation
   */
  private async startNativeTracking(): Promise<boolean> {
    try {
      // Start native Foreground Service so tracking continues even when app is closed / screen locked
      let token = typeof window !== "undefined" ? localStorage.getItem("virat_auth_token") : null;
      if (!token && typeof window !== "undefined") {
        try {
          const tokenRes = await fetch("/api/auth/token");
          if (tokenRes.ok) {
            const data = (await tokenRes.json()) as { token?: string };
            if (data.token) {
              token = data.token;
              localStorage.setItem("virat_auth_token", token);
            }
          }
        } catch (fetchErr) {
          console.warn("Failed to fetch fresh auth token for location bridge:", fetchErr);
        }
      }

      const apiBaseUrl = typeof window !== "undefined" ? window.location.origin : undefined;
      try {
        await LocationBridge.startService({
          ...(token ? { token } : {}),
          ...(apiBaseUrl ? { apiBaseUrl } : {}),
        });
      } catch (bridgeErr) {
        console.warn("LocationBridge startService warning:", bridgeErr);
      }

      this.nativeWatcherId = await BackgroundGeolocation.addWatcher(
        {
          backgroundMessage: "VBPL is actively logging field location.",
          backgroundTitle: "VBPL Location Tracking",
          requestPermissions: true,
          stale: false,
          distanceFilter: 0,
        },
        (location, error) => {
          if (error) {
            console.warn("Native background geolocation event:", error);
            if (error.code === "NOT_AUTHORIZED") {
              this.callbacks.onPermissionChange?.("DENIED");
            }
            return;
          }
          if (location) {
            this.handleNewPosition({
              latitude: location.latitude,
              longitude: location.longitude,
              accuracy: location.accuracy ?? null,
              heading: location.bearing ?? null,
              speed: location.speed ?? null,
              recordedAt: new Date(location.time ?? Date.now()),
            });
          }
        },
      );
      return true;
    } catch (err) {
      console.warn("Native background geolocation initialization failed, fallback to Web:", err);
      return this.startWebTracking();
    }
  }

  /**
   * Ingest a new coordinate sample.
   */
  private async handleNewPosition(pos: LocationCoordinates): Promise<void> {
    this.latestPosition = pos;
    this.callbacks.onPositionUpdate?.(pos);

    // If offline, buffer locally
    if (!navigator.onLine) {
      setOfflineStartedAt(Date.now());
      this.callbacks.onOfflineStatusChange?.(true);

      // Check if 22-minute grace period has expired
      if (isBufferExpired()) {
        this.handleLockout("Offline grace period (22 mins) expired.");
        return;
      }

      await enqueueLocation({
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        heading: pos.heading,
        speed: pos.speed,
        recordedAt: pos.recordedAt.toISOString(),
        isOfflineSynced: true,
      });
      return;
    }

    // If first point upon login or 60 seconds elapsed, persist immediately
    const now = Date.now();
    if (now - this.lastPersistedAt >= PERSIST_INTERVAL_MS) {
      await this.persistCurrentCheckpoint();
    }
  }

  /**
   * Persist current canonical checkpoint to server.
   */
  public async persistCurrentCheckpoint(): Promise<void> {
    if (!this.latestPosition) return;
    const pos = this.latestPosition;
    this.lastPersistedAt = Date.now();

    const token = typeof window !== "undefined" ? localStorage.getItem("virat_auth_token") : null;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const res = await fetch("/api/telemetry/ping", {
        method: "POST",
        headers,
        body: JSON.stringify({
          lat: pos.latitude,
          lng: pos.longitude,
          accuracy: pos.accuracy,
          heading: pos.heading,
          speed: pos.speed,
          timestamp: pos.recordedAt.getTime(),
        }),
        keepalive: true,
      });

      if (res.status === 401) {
        return;
      }

      if (!res.ok) {
        throw new Error(`Telemetry ping failed: ${res.status}`);
      }
    } catch (err) {
      console.warn("Failed to send telemetry ping, queuing offline:", err);
      setOfflineStartedAt(Date.now());
      this.callbacks.onOfflineStatusChange?.(true);
      await enqueueLocation({
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        heading: pos.heading,
        speed: pos.speed,
        recordedAt: pos.recordedAt.toISOString(),
        isOfflineSynced: true,
      });
    }
  }

  /**
   * Health probe for active reconnection detection.
   */
  private async probeHealth(): Promise<void> {
    if (typeof window === "undefined") return;

    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) {
        // Connection is alive
        const result = await flushOfflineQueue();
        if (result.lockedOut) {
          this.handleLockout("Offline grace period expired while disconnected.");
        } else {
          clearOfflineStartedAt();
          this.callbacks.onOfflineStatusChange?.(false);
        }
      } else {
        this.handleOffline();
      }
    } catch {
      this.handleOffline();
    }
  }

  private handleOnline = (): void => {
    void this.probeHealth();
  };

  private handleOffline = (): void => {
    setOfflineStartedAt(Date.now());
    this.callbacks.onOfflineStatusChange?.(true);

    if (isBufferExpired()) {
      this.handleLockout("Offline grace period (22 mins) expired.");
    }
  };

  /**
   * Lockout handler:
   * Notify callback and block UI non-destructively without wiping user credentials.
   */
  private handleLockout(reason: string): void {
    setLockedOut(true, reason);
    this.stopTracking();
    this.callbacks.onLockout?.(reason);
  }

  /**
   * Location Revoke alert:
   * Notifies server when location permission or GPS hardware is disabled,
   * without destroying the user's active session.
   */
  public triggerEmergencyRevoke(reason: string): void {
    if (typeof window === "undefined") return;

    console.warn("[LOCATION REVOKE ALERT]", reason);
    this.stopTracking();

    const payload = JSON.stringify({ reason });

    if ("sendBeacon" in navigator) {
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon("/api/location/emergency-revoke", blob);
    } else {
      void fetch("/api/location/emergency-revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      });
    }
  }

  /**
   * Pause WebView JS intervals & watchers without stopping the native Android
   * foreground service (used during WebView teardown / React unmount so
   * closed-app background tracking persists continuously).
   */
  public pauseForegroundWatchers(): void {
    this.stopTracking({ stopNativeService: false });
  }

  /**
   * Stop tracking engine. By default stops the native foreground service too
   * (used for manual Sign Out and lockout). Pass `{ stopNativeService: false }`
   * when only detaching WebView JS listeners.
   */
  public stopTracking(options?: { stopNativeService?: boolean }): void {
    this.isRunning = false;

    const shouldStopNative = options?.stopNativeService ?? true;
    if (this.isNative && shouldStopNative) {
      try {
        void LocationBridge.stopService();
      } catch (bridgeErr) {
        console.warn("LocationBridge stopService warning:", bridgeErr);
      }
    }

    if (this.watchId !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }

    if (this.nativeWatcherId !== null) {
      void BackgroundGeolocation.removeWatcher({
        id: this.nativeWatcherId,
      });
      this.nativeWatcherId = null;
    }

    if (this.persistenceTimer) {
      clearInterval(this.persistenceTimer);
      this.persistenceTimer = null;
    }

    if (this.healthPollTimer) {
      clearInterval(this.healthPollTimer);
      this.healthPollTimer = null;
    }

    if (this.wakeLock) {
      void this.wakeLock.release();
      this.wakeLock = null;
    }

    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
      window.removeEventListener("offline", this.handleOffline);
      if (typeof document !== "undefined") {
        document.removeEventListener(
          "visibilitychange",
          this.handleVisibilityChange,
        );
      }
    }
  }
}

export const locationEngine = new LocationEngine();
