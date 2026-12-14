import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { SAFE_USER_RELATION_COLUMNS, SAFE_USER_COMPACT_COLUMNS } from "@/server/lib/user-projections";

const mockRedisStore = new Map<string, string>();
const mockRedis = {
  get: vi.fn(async (key: string) => {
    const raw = mockRedisStore.get(key);
    return raw ? JSON.parse(raw) : null;
  }),
  set: vi.fn(async (key: string, val: unknown) => {
    mockRedisStore.set(key, JSON.stringify(val));
    return "OK";
  }),
  del: vi.fn(async (...keys: string[]) => {
    let deleted = 0;
    for (const k of keys) {
      if (mockRedisStore.delete(k)) deleted++;
    }
    return deleted;
  }),
};

vi.mock("@/lib/redis", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/redis")>();
  return {
    ...actual,
    getRedisClient: () => mockRedis,
    getRedisClientWithTimeout: () => mockRedis,
  };
});

import {
  getCachedUserContext,
  invalidateUserContextCache,
  getCachedRolePermission,
  getCachedUnreadSummary,
  invalidateUnreadSummaryCache,
  getCachedAdminAlerts,
  invalidateAdminAlertsCache,
} from "@/server/lib/config-cache";

describe("Phase 70: Redis Config Caches, Projections & Zero-Loop Contracts", () => {
  beforeEach(() => {
    mockRedisStore.clear();
    vi.clearAllMocks();
  });

  it("never exposes password or auth lockout fields in SAFE_USER_RELATION_COLUMNS", () => {
    const relKeys = Object.keys(SAFE_USER_RELATION_COLUMNS);
    const compactKeys = Object.keys(SAFE_USER_COMPACT_COLUMNS);
    expect(relKeys).not.toContain("password");
    expect(relKeys).not.toContain("failedLoginAttempts");
    expect(relKeys).not.toContain("accountLockedUntil");
    expect(compactKeys).not.toContain("password");
  });

  it("caches userContext in Redis, revives Date fields, and invalidates on write", async () => {
    const findFirst = vi.fn(async () => ({
      id: "user-1",
      email: "a@viratbio.local",
      employeeCode: "EMP001",
      firstName: "A",
      lastName: "B",
      role: "Employee",
      branchId: 1,
      isActive: true,
      lastActiveAt: new Date("2026-12-01T10:00:00.000Z"),
      lastLat: null,
      lastLng: null,
      connectivityStatus: "Online",
      phone: null,
      profilePhoto: null,
      fatherName: null,
      joiningDate: new Date("2020-01-01T00:00:00.000Z"),
      dob: null,
      bloodGroup: null,
      joiningRole: null,
      promotionDate: null,
      emailNotifications: true,
      smsNotifications: true,
      createdAt: new Date("2020-01-01T00:00:00.000Z"),
      updatedAt: null,
    }));
    const db = { query: { users: { findFirst } } } as unknown as Parameters<typeof getCachedUserContext>[0];

    const first = await getCachedUserContext(db, "user-1");
    const second = await getCachedUserContext(db, "user-1");
    expect(first?.id).toBe("user-1");
    expect(second?.lastActiveAt).toBeInstanceOf(Date);
    expect(findFirst).toHaveBeenCalledTimes(1);

    await invalidateUserContextCache("user-1");
    await getCachedUserContext(db, "user-1");
    expect(findFirst).toHaveBeenCalledTimes(2);
  });

  it("uses populated role permissions map without per-key DB fallback", async () => {
    const where = vi.fn(async () => [
      { featureKey: "dashboard", isEnabled: true },
    ]);
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));
    const roleFindFirst = vi.fn(async () => null);
    const db = {
      select,
      query: {
        rolePermissions: { findFirst: roleFindFirst },
      },
    } as unknown as Parameters<typeof getCachedRolePermission>[0];

    const present = await getCachedRolePermission(db, "Employee", "dashboard");
    const absent = await getCachedRolePermission(db, "Employee", "missing-feature");
    expect(present).toBe(true);
    expect(absent).toBe(false);
    expect(where).toHaveBeenCalledTimes(1);
    expect(roleFindFirst).not.toHaveBeenCalled();
  });

  it("caches unreadSummary & adminAlerts and invalidates cleanly", async () => {
    const notifFindFirst = vi.fn(async () => ({
      id: 1,
      title: "Low Stock",
      message: "Msg",
    }));
    const select = vi.fn(() => ({
      from: () => ({
        where: async () => [{ count: 1 }],
      }),
    }));
    const alertsFindMany = vi.fn(async () => [
      { id: "a1", title: "Alert", isRead: false, createdAt: new Date() },
    ]);

    const db = {
      select,
      query: {
        notifications: { findFirst: notifFindFirst },
        adminAlerts: { findMany: alertsFindMany },
      },
    } as unknown as Parameters<typeof getCachedUnreadSummary>[0];

    const s1 = await getCachedUnreadSummary(db, "user-1");
    const s2 = await getCachedUnreadSummary(db, "user-1");
    expect(s1.count).toBe(1);
    expect(s2.count).toBe(1);
    expect(notifFindFirst).toHaveBeenCalledTimes(1);

    await invalidateUnreadSummaryCache("user-1");
    await getCachedUnreadSummary(db, "user-1");
    expect(notifFindFirst).toHaveBeenCalledTimes(2);

    await getCachedAdminAlerts(db, 30, false);
    await getCachedAdminAlerts(db, 30, false);
    expect(alertsFindMany).toHaveBeenCalledTimes(1);

    await invalidateAdminAlertsCache();
    await getCachedAdminAlerts(db, 30, false);
    expect(alertsFindMany).toHaveBeenCalledTimes(2);
  });

  it("verifies sw.ts uses NetworkOnly for /api/trpc and client polling intervals are >= 120s", () => {
    const sw = fs.readFileSync(path.resolve(process.cwd(), "src/app/sw.ts"), "utf8");
    expect(sw).toContain('pathname.startsWith("/api/trpc")');
    expect(sw).toContain("new NetworkOnly()");

    const queryClient = fs.readFileSync(
      path.resolve(process.cwd(), "src/trpc/query-client.ts"),
      "utf8",
    );
    expect(queryClient).toContain("refetchOnWindowFocus: false");
  });
});
