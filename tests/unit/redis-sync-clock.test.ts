import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FOUR_HOURS_MS,
  LOCATION_TTL_SECONDS,
  MAX_SYNC_JITTER_MS,
  STAGING_TTL_SECONDS,
  computeDeterministicJitterMs,
  computeGlobalSyncWindow,
  getRedisClient,
  isRedisConfigured,
} from "@/lib/redis";

describe("Phase 61: Redis Sync Clock & Isolation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("aligns computeGlobalSyncWindow strictly to UTC 4-hour boundaries across skewed times", () => {
    const boundary = Date.UTC(2026, 11, 3, 4, 0, 0, 0); // 04:00:00.000 UTC
    const justBefore = boundary - 1; // 03:59:59.999 UTC
    const midWindow = boundary + 95 * 60 * 1000; // 05:35:00.000 UTC

    const winBefore = computeGlobalSyncWindow("usr-alpha", justBefore);
    const winExact = computeGlobalSyncWindow("usr-alpha", boundary);
    const winMid = computeGlobalSyncWindow("usr-alpha", midWindow);

    expect(winBefore.baseBoundaryAt).toBe(boundary);
    expect(winExact.baseBoundaryAt).toBe(boundary + FOUR_HOURS_MS);
    expect(winMid.baseBoundaryAt).toBe(boundary + FOUR_HOURS_MS);
    expect(winMid.nextSyncAt).toBe(boundary + FOUR_HOURS_MS + winMid.jitterMs);
  });

  it("produces identical baseBoundaryAt and deterministic [0, 45000) ms jitter per userId", () => {
    const now = Date.UTC(2026, 11, 3, 9, 17, 42, 123);
    const userA1 = computeGlobalSyncWindow("user-emp-101", now);
    const userA2 = computeGlobalSyncWindow("user-emp-101", now + 60_000);
    const userB = computeGlobalSyncWindow("user-emp-202", now);

    expect(userA1.baseBoundaryAt).toBe(Date.UTC(2026, 11, 3, 12, 0, 0, 0));
    expect(userB.baseBoundaryAt).toBe(userA1.baseBoundaryAt);

    expect(userA1.jitterMs).toBe(userA2.jitterMs);
    expect(userA1.jitterMs).toBeGreaterThanOrEqual(0);
    expect(userA1.jitterMs).toBeLessThan(MAX_SYNC_JITTER_MS);
    expect(userB.jitterMs).toBeGreaterThanOrEqual(0);
    expect(userB.jitterMs).toBeLessThan(MAX_SYNC_JITTER_MS);
    expect(computeDeterministicJitterMs("user-emp-101")).toBe(userA1.jitterMs);
  });

  it("degrades safely when UPSTASH_REDIS env vars are unset and defines expected TTLs", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

    expect(isRedisConfigured()).toBe(false);
    expect(getRedisClient()).toBeNull();
    expect(LOCATION_TTL_SECONDS).toBe(900);
    expect(STAGING_TTL_SECONDS).toBe(172_800);
  });

  it("contains ZERO Drizzle, Postgres, or Neon DB imports in src/lib/redis.ts", () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/redis.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/drizzle-orm|postgres|@\/server\/db/);
  });
});
