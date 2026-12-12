"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/trpc/react";
import {
  locationEngine,
  type PermissionState,
  type LocationCoordinates,
} from "@/lib/location-engine";
import {
  isLockedOut,
  getLockoutReason,
  unlockSession,
} from "@/lib/offline-location-queue";
import {
  BackgroundLocationGuard,
  getNativeRequirements,
} from "@/lib/background-location-guard";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { PermissionRequiredModal } from "./PermissionRequiredModal";
import { OfflineWarningBanner } from "./OfflineWarningBanner";
import { LockoutScreen } from "./LockoutScreen";
import { toast } from "sonner";

export function LocationTrackerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { data: user } = api.users.getMe.useQuery(undefined, {
    retry: false,
    staleTime: 60000,
  });

  const [, setPermissionState] =
    useState<PermissionState | null>(null);
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [lockedOut, setLockedOutState] = useState(false);
  const [lockoutMsg, setLockoutMsg] = useState("");

  const lastUpdateRef = useRef<{ lat: number; lng: number; time: number }>({
    lat: 0,
    lng: 0,
    time: 0,
  });

  const handlePositionUpdate = useCallback(
    (pos: LocationCoordinates) => {
      // Only track if user is active and on the field (Employee)
      if (!user?.isActive || user.role !== "Employee") return;

      const now = Date.now();
      const prev = lastUpdateRef.current;
      const elapsed = now - prev.time;

      // Throttle: Send ephemeral Redis heartbeat max once every 5 minutes unless moved > 25m
      const latDiff = Math.abs(pos.latitude - prev.lat);
      const lngDiff = Math.abs(pos.longitude - prev.lng);
      const movedNoticeably = latDiff > 0.00025 || lngDiff > 0.00025;

      if (elapsed < 300_000 && !movedNoticeably && prev.time !== 0) {
        return;
      }

      lastUpdateRef.current = {
        lat: pos.latitude,
        lng: pos.longitude,
        time: now,
      };

      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("virat_auth_token")
          : null;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      void fetch("/api/telemetry/ping", {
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
      })
        .then((res) => {
          if (res.status === 401 && typeof window !== "undefined") {
            localStorage.removeItem("virat_auth_token");
            router.replace("/login?reason=GPS_TIMEOUT_LOGOUT");
          }
        })
        .catch(() => null);
    },
    [user?.isActive, user?.role, router],
  );

  useEffect(() => {
    // Check local lockout state on mount (only applies to field Employee role)
    if (isLockedOut() && user?.role === "Employee") {
      setLockedOutState(true);
      setLockoutMsg(getLockoutReason());
    }
  }, [user?.role]);

  useEffect(() => {
    if (!user || !user.isActive) return;

    // A valid authenticated session clears any stale local lockout flag
    setLockedOutState(false);
    unlockSession();

    // Check if native 20-minute cutoff forced a logout
    if (Capacitor.isNativePlatform()) {
      void (async () => {
        try {
          const res = await BackgroundLocationGuard.checkForceLogout();
          if (res.forceLogout) {
            locationEngine.stopTracking();
            toast.error(res.reason ?? "Offline grace period (20 minutes) expired.");
            localStorage.removeItem("virat_auth_token");
            await fetch("/api/auth/logout", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reason: res.reason ?? "Offline grace period expired (20 min cutoff)" }),
            });
            router.push("/login");
            return;
          }
        } catch { }
      })();
    }

    // Ensure auth token is cached locally and synced to native SharedPreferences
    void (async () => {
      try {
        let token = typeof window !== "undefined" ? localStorage.getItem("virat_auth_token") : null;
        if (!token) {
          const res = await fetch("/api/auth/token");
          if (res.ok) {
            const data = (await res.json()) as { token?: string };
            if (data.token) {
              token = data.token;
              localStorage.setItem("virat_auth_token", token);
            }
          }
        }
        if (token && Capacitor.isNativePlatform()) {
          await BackgroundLocationGuard.updateAuthToken({
            token,
            apiBaseUrl: typeof window !== "undefined" ? window.location.origin : undefined,
          });
        }
      } catch (err) {
        console.warn("Failed to sync background auth token:", err);
      }
    })();

    // Evaluate gatekeeper checks
    const initEngine = async () => {
      if (Capacitor.isNativePlatform() && user.role === "Employee") {
        const reqs = await getNativeRequirements();
        if (!reqs.allPassed) {
          setShowPermissionModal(true);
          return;
        }
      }

      const perm = await locationEngine.checkPermission();
      setPermissionState(perm);

      if (perm !== "GRANTED") {
        if (user.role === "Employee") {
          setShowPermissionModal(true);
        } else {
          const granted = await locationEngine.requestPermission();
          if (granted) {
            await locationEngine.startTracking();
          }
        }
      } else {
        await locationEngine.startTracking();
      }
    };

    locationEngine.setCallbacks({
      onPositionUpdate: handlePositionUpdate,
      onPermissionChange: (state) => {
        setPermissionState(state);
        if (state === "GRANTED") {
          setShowPermissionModal(false);
          void locationEngine.startTracking();
        } else if (user.role === "Employee") {
          setShowPermissionModal(true);
        }
      },
      onOfflineStatusChange: (offline) => {
        setIsOffline(offline);
      },
      onLockout: (reason) => {
        if (user.role === "Employee") {
          setLockedOutState(true);
          setLockoutMsg(reason);
        }
      },
    });

    void initEngine();

    let forceLogoutHandle: { remove: () => Promise<void> } | null = null;
    let appStateHandle: { remove: () => Promise<void> } | null = null;

    if (Capacitor.isNativePlatform()) {
      const performClientForceLogout = (reason?: string) => {
        locationEngine.stopTracking();
        if (typeof window !== "undefined") {
          localStorage.removeItem("virat_auth_token");
        }
        void fetch("/api/auth/logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason:
              reason ??
              "Session expired: Location services were turned off for more than 15 minutes",
          }),
        }).catch(() => null);
        toast.error(
          reason ??
            "Session expired: Location services were turned off for more than 15 minutes",
        );
        router.replace("/login?reason=GPS_TIMEOUT_LOGOUT");
      };

      void BackgroundLocationGuard.addListener("forceLogout", (event) => {
        performClientForceLogout(event?.reason);
      }).then((handle) => {
        forceLogoutHandle = handle;
      });

      void CapacitorApp.addListener("appStateChange", (state) => {
        if (state.isActive) {
          void BackgroundLocationGuard.checkForceLogout().then((status) => {
            if (status?.forceLogout) {
              performClientForceLogout(status.reason);
            }
          });
        }
      }).then((handle) => {
        appStateHandle = handle;
      });
    }

    return () => {
      // Only pause JS/WebView watchers on unmount; keep native LocationService running if app is closed
      locationEngine.pauseForegroundWatchers();
      void forceLogoutHandle?.remove();
      void appStateHandle?.remove();
    };
  }, [user?.id, user?.isActive, user?.role, handlePositionUpdate, router]);

  const handlePermissionGranted = async () => {
    setShowPermissionModal(false);
    setPermissionState("GRANTED");
    await locationEngine.startTracking();
  };

  if (lockedOut && user?.role === "Employee") {
    return <LockoutScreen reason={lockoutMsg} />;
  }

  return (
    <>
      {isOffline && <OfflineWarningBanner />}
      <PermissionRequiredModal
        isOpen={showPermissionModal && user?.role === "Employee"}
        onGranted={handlePermissionGranted}
      />
      {children}
    </>
  );
}
