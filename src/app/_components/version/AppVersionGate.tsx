"use client";

import React, { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { CheckCircle2, ArrowUpCircle, Loader2, ShieldCheck } from "lucide-react";
import {
  checkAppVersion,
  LocationBridge,
  type VersionCheckResult,
} from "@/lib/version-checker";
import { AppUpdateRequiredModal } from "./AppUpdateRequiredModal";

const SPLASH_SHOWN_KEY = "vbpl_splash_shown";
const MIN_SPLASH_DURATION_MS = 1800;

export function AppVersionGate({ children }: { children: React.ReactNode }) {
  const [versionState, setVersionState] = useState<VersionCheckResult | null>(null);
  const [nativePreviewInfo, setNativePreviewInfo] = useState<{
    versionName: string;
    versionCode: number;
  } | null>(null);
  const [showSplash, setShowSplash] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const isNative = typeof window !== "undefined" && Capacitor.isNativePlatform();
    const startedAt = Date.now();
    let dismissTimer: ReturnType<typeof setTimeout> | null = null;

    if (isNative) {
      try {
        if (sessionStorage.getItem(SPLASH_SHOWN_KEY) !== "1") {
          setShowSplash(true);
        }
      } catch {}

      void LocationBridge.getAppInfo()
        .then((info) => {
          if (isMounted) {
            setNativePreviewInfo({
              versionName: info.versionName,
              versionCode: Number(info.versionCode),
            });
          }
        })
        .catch(() => null);
    }

    async function runCheck(allowSplashDismiss: boolean) {
      const res = await checkAppVersion();
      if (!isMounted) return;
      setVersionState(res);

      if (allowSplashDismiss && res.isNative && !res.isOutdated) {
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, MIN_SPLASH_DURATION_MS - elapsed);
        dismissTimer = setTimeout(() => {
          if (!isMounted) return;
          try {
            sessionStorage.setItem(SPLASH_SHOWN_KEY, "1");
          } catch {}
          setShowSplash(false);
        }, remaining);
      } else if (allowSplashDismiss && !res.isNative) {
        setShowSplash(false);
      }
    }

    void runCheck(true);

    let lastCheckedAt = Date.now();
    const COOLDOWN_MS = 15 * 60 * 1000;

    // Re-check when app regains visibility after 15-minute cooldown
    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastCheckedAt >= COOLDOWN_MS
      ) {
        lastCheckedAt = Date.now();
        void runCheck(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      isMounted = false;
      if (dismissTimer) clearTimeout(dismissTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  if (versionState?.isOutdated && versionState.policy) {
    return (
      <>
        <AppUpdateRequiredModal
          installedVersionName={versionState.installedVersionName}
          installedVersionCode={versionState.installedVersionCode}
          policy={versionState.policy}
        />
        {/* Render inert backdrop to satisfy DOM structure while completely blocking interaction */}
        <div aria-hidden="true" className="pointer-events-none select-none opacity-0">
          {children}
        </div>
      </>
    );
  }

  const dismissSplash = () => {
    try {
      sessionStorage.setItem(SPLASH_SHOWN_KEY, "1");
    } catch {}
    setShowSplash(false);
  };

  if (showSplash) {
    const installedName =
      versionState?.installedVersionName ?? nativePreviewInfo?.versionName;
    const installedCode =
      versionState?.installedVersionCode ?? nativePreviewInfo?.versionCode;
    const latestName = versionState?.policy.latestVersionName;
    const latestCode = versionState?.policy.latestVersionCode;

    return (
      <div className="fixed inset-0 z-[99999] flex min-h-[100dvh] flex-col items-center justify-between bg-gradient-to-b from-slate-950 via-slate-900 to-blue-950 px-6 py-12 text-white select-none">
        <div />

        {/* Center Brand Identity */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-blue-600 shadow-2xl shadow-blue-500/30 ring-4 ring-blue-400/20">
            <ShieldCheck className="h-11 w-11 text-white" />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-white">VBPL</h1>
          <p className="mt-1.5 text-sm font-medium text-slate-300">
            Field Workforce &amp; Management Portal
          </p>

          {/* Live Version Status Badge */}
          <div className="mt-8 flex flex-col items-center gap-2">
            {!versionState ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-medium text-slate-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-300" />
                <span>Checking for updates...</span>
              </div>
            ) : versionState.isLatest ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-4 py-1.5 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>Latest Version Installed</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/15 px-4 py-1.5 text-xs font-semibold text-amber-300">
                  <ArrowUpCircle className="h-3.5 w-3.5 text-amber-400" />
                  <span>
                    Update Available: v{latestName} (Build {latestCode})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={dismissSplash}
                  className="mt-1 text-[11px] font-medium text-slate-300 underline underline-offset-4 hover:text-white"
                >
                  Continue to app
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Version Telemetry Footer */}
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="font-mono text-xs font-semibold tracking-wide text-slate-200">
            {installedName
              ? `Version v${installedName} (Build ${installedCode})`
              : "Loading app version..."}
          </p>
          {versionState && (
            <p className="text-[11px] text-slate-400">
              Latest Play Store release: v{latestName} (Build {latestCode})
            </p>
          )}
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
