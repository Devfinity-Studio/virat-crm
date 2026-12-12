import { describe, it, expect, beforeEach, vi } from "vitest";

const { isNativeMock, getAppInfoMock } = vi.hoisted(() => ({
  isNativeMock: vi.fn(() => true),
  getAppInfoMock: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: isNativeMock,
    getPlatform: () => "android",
  },
  registerPlugin: () => ({
    getAppInfo: getAppInfoMock,
  }),
}));

import { checkAppVersion } from "@/lib/version-checker";

describe("App Version Checker & Splash Status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("window", {});
    isNativeMock.mockReturnValue(true);
  });

  it("reports isLatest=true when installed versionCode matches latestVersionCode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          minVersionCode: 10,
          minVersionName: "1.1.6",
          latestVersionCode: 11,
          latestVersionName: "1.1.7",
          forceUpdate: false,
        }),
      }),
    );
    getAppInfoMock.mockResolvedValue({
      name: "VBPL",
      packageId: "com.devfinity.viratcrm",
      versionName: "1.1.7",
      versionCode: 11,
    });

    const result = await checkAppVersion();
    expect(result.isNative).toBe(true);
    expect(result.isLatest).toBe(true);
    expect(result.isOutdated).toBe(false);
    expect(result.installedVersionName).toBe("1.1.7");
    expect(result.installedVersionCode).toBe(11);
  });

  it("reports isLatest=false when installed build is behind latestVersionCode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          minVersionCode: 10,
          minVersionName: "1.1.6",
          latestVersionCode: 11,
          latestVersionName: "1.1.7",
          forceUpdate: false,
        }),
      }),
    );
    getAppInfoMock.mockResolvedValue({
      name: "VBPL",
      packageId: "com.devfinity.viratcrm",
      versionName: "1.1.6",
      versionCode: 10,
    });

    const result = await checkAppVersion();
    expect(result.isLatest).toBe(false);
    expect(result.isOutdated).toBe(false);
    expect(result.policy.latestVersionCode).toBe(11);
    expect(result.policy.latestVersionName).toBe("1.1.7");
  });

  it("sets isOutdated=true only when forceUpdate is enabled below minVersionCode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          minVersionCode: 11,
          minVersionName: "1.1.7",
          latestVersionCode: 11,
          latestVersionName: "1.1.7",
          forceUpdate: true,
        }),
      }),
    );
    getAppInfoMock.mockResolvedValue({
      name: "VBPL",
      packageId: "com.devfinity.viratcrm",
      versionName: "1.1.6",
      versionCode: 10,
    });

    const result = await checkAppVersion();
    expect(result.isLatest).toBe(false);
    expect(result.isOutdated).toBe(true);
  });
});
