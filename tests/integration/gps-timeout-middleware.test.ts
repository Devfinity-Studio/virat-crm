import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encrypt } from "@/server/lib/auth";
import {
  getCachedRolePermission,
  getCachedSystemSettings,
  invalidateRolePermissionsCache,
  invalidateSystemSettingsCache,
} from "@/server/lib/config-cache";

const redisKv = new Map<string, unknown>();
let mockExistsResult: number | Error = 1;

const mockRedisTimeoutClient = {
  async exists(_key: string): Promise<number> {
    if (mockExistsResult instanceof Error) {
      throw mockExistsResult;
    }
    return mockExistsResult;
  },
  async get<T>(key: string): Promise<T | null> {
    return (redisKv.get(key) as T | undefined) ?? null;
  },
  async set(key: string, val: unknown): Promise<string> {
    redisKv.set(key, val);
    return "OK";
  },
  async del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const k of keys) {
      if (redisKv.delete(k)) removed++;
    }
    return removed;
  },
};

vi.mock("@/lib/redis", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/redis")>();
  return {
    ...actual,
    isRedisConfigured: () => true,
    getRedisClientWithTimeout: () => mockRedisTimeoutClient,
    existsWithTimeout: async (key: string) => {
      try {
        const res = await mockRedisTimeoutClient.exists(key);
        return res === 1;
      } catch {
        return null;
      }
    },
    verifyFieldGpsSession: async (userId: string, role?: string | null) => {
      if (role !== "Employee") {
        return { ok: true, reason: "exempt_or_unconfigured" };
      }
      try {
        const exists = await mockRedisTimeoutClient.exists(`user:loc:${userId}`);
        return { ok: exists === 1, reason: exists === 1 ? "active" : "expired" };
      } catch {
        return { ok: true, reason: "fail_open" };
      }
    },
  };
});

describe("Phase 61: Layer B Middleware Fail-Open & Distributed Redis Config Cache", () => {
  beforeEach(() => {
    redisKv.clear();
    mockExistsResult = 1;
  });

  it("returns 401 GPS_TIMEOUT_LOGOUT on protected API calls for expired Employee", async () => {
    mockExistsResult = 0;
    const token = await encrypt({
      userId: "emp-1",
      role: "Employee",
      expires: Date.now() + 60_000,
    });

    const { middleware } = await import("@/middleware");
    const req = new NextRequest("http://localhost/api/trpc/users.getMe", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const res = await middleware(req);
    const json = (await res.json()) as { code: string };

    expect(res.status).toBe(401);
    expect(json.code).toBe("GPS_TIMEOUT_LOGOUT");
  });

  it("exempts /api/telemetry/*, /api/auth/*, and Admin/Developer roles from GPS_TIMEOUT_LOGOUT", async () => {
    mockExistsResult = 0;
    const empToken = await encrypt({
      userId: "emp-1",
      role: "Employee",
      expires: Date.now() + 60_000,
    });
    const adminToken = await encrypt({
      userId: "adm-1",
      role: "Admin",
      expires: Date.now() + 60_000,
    });

    const { middleware } = await import("@/middleware");

    const telemetryRes = await middleware(
      new NextRequest("http://localhost/api/telemetry/ping", {
        method: "POST",
        headers: { Authorization: `Bearer ${empToken}` },
      }),
    );
    expect(telemetryRes.status).toBe(200);

    const authRes = await middleware(
      new NextRequest("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${empToken}` },
      }),
    );
    expect(authRes.status).toBe(200);

    const adminRes = await middleware(
      new NextRequest("http://localhost/api/trpc/sales.getAll", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(adminRes.status).toBe(200);
  });

  it("fails open cleanly (NextResponse.next()) when Upstash times out (>1500ms AbortError)", async () => {
    mockExistsResult = new DOMException("The operation timed out.", "TimeoutError");
    const empToken = await encrypt({
      userId: "emp-1",
      role: "Employee",
      expires: Date.now() + 60_000,
    });

    const { middleware } = await import("@/middleware");
    const res = await middleware(
      new NextRequest("http://localhost/api/trpc/users.getMe", {
        headers: { Authorization: `Bearer ${empToken}` },
      }),
    );

    expect(res.status).toBe(200);
  });

  it("caches systemSettings & rolePermissions in Redis (ex: 300) and invalidates via redis.del", async () => {
    let settingsDbReads = 0;
    let permDbReads = 0;
    let isLocked = false;
    let permEnabled = true;

    const fakeDb = {
      query: {
        systemSettings: {
          findFirst: async () => {
            settingsDbReads++;
            return {
              id: "global",
              maxUsers: 50,
              isSystemLocked: isLocked,
              isReadOnly: false,
              disabledFeaturesGlobal: [],
              forceUpdateEnabled: false,
              minAppVersionCode: 1,
              latestAppVersionCode: 5,
              minAppVersionName: "1.1.0",
              latestAppVersionName: "1.1.1",
              updatedAt: new Date(),
            };
          },
        },
        rolePermissions: {
          findFirst: async () => ({ isEnabled: permEnabled }),
        },
      },
      select: () => ({
        from: () => ({
          where: async () => {
            permDbReads++;
            return [{ featureKey: "daily-reports", isEnabled: permEnabled }];
          },
        }),
      }),
    };

    // Cold reads hit DB once and populate Redis
    const s1 = await getCachedSystemSettings(fakeDb as never);
    const s2 = await getCachedSystemSettings(fakeDb as never);
    expect(s1.isSystemLocked).toBe(false);
    expect(s2.isSystemLocked).toBe(false);
    expect(settingsDbReads).toBe(1);

    const p1 = await getCachedRolePermission(fakeDb as never, "Manager", "daily-reports");
    const p2 = await getCachedRolePermission(fakeDb as never, "Manager", "daily-reports");
    expect(p1).toBe(true);
    expect(p2).toBe(true);
    expect(permDbReads).toBe(1);

    // Mutate DB + invalidate Redis cache -> forces fresh read across instances
    isLocked = true;
    permEnabled = false;
    await invalidateSystemSettingsCache();
    await invalidateRolePermissionsCache("Manager");

    const s3 = await getCachedSystemSettings(fakeDb as never);
    const p3 = await getCachedRolePermission(fakeDb as never, "Manager", "daily-reports");
    expect(s3.isSystemLocked).toBe(true);
    expect(p3).toBe(false);
    expect(settingsDbReads).toBe(2);
    expect(permDbReads).toBe(2);
  });
});
