import { eq, and } from "drizzle-orm";
import type { db as dbClient } from "@/server/db";
import { systemSettings } from "@/server/db/schema/systemSettings";
import { rolePermissions } from "@/server/db/schema/rolePermissions";
import {
  CACHE_TTL_SECONDS,
  SYSTEM_SETTINGS_CACHE_KEY,
  getRedisClientWithTimeout,
  rolePermissionsCacheKey,
} from "@/lib/redis";

export type SystemSettingsRecord = {
  id: string;
  maxUsers: number;
  isSystemLocked: boolean;
  isReadOnly: boolean;
  disabledFeaturesGlobal: string[];
  forceUpdateEnabled: boolean;
  minAppVersionCode: number;
  latestAppVersionCode: number;
  minAppVersionName: string;
  latestAppVersionName: string;
  updatedAt: Date | string | null;
};

const DEFAULT_SYSTEM_SETTINGS: SystemSettingsRecord = {
  id: "global",
  maxUsers: 50,
  isSystemLocked: false,
  isReadOnly: false,
  disabledFeaturesGlobal: [],
  forceUpdateEnabled: false,
  minAppVersionCode: 1,
  latestAppVersionCode: 5,
  minAppVersionName: "1.1.0",
  latestAppVersionName: "1.1.1",
  updatedAt: new Date(),
};

const KNOWN_ROLES = [
  "Developer",
  "Admin",
  "Manager",
  "Branch Manager",
  "Employee",
];

/**
 * Fetches global `systemSettings` from Upstash Redis (`ex: 300`) across all Vercel
 * instances, falling back cleanly to Neon Postgres on cache miss or transient Redis timeout.
 */
export async function getCachedSystemSettings(
  db: typeof dbClient,
): Promise<SystemSettingsRecord> {
  const redis = getRedisClientWithTimeout(1500);
  if (redis) {
    try {
      const cached = await redis.get<SystemSettingsRecord>(SYSTEM_SETTINGS_CACHE_KEY);
      if (cached) {
        return {
          ...cached,
          updatedAt: cached.updatedAt ? new Date(cached.updatedAt) : null,
        };
      }
    } catch (err) {
      console.warn("[ConfigCache] Redis read failed for systemSettings, using DB:", err);
    }
  }

  const row = await db.query.systemSettings.findFirst({
    where: eq(systemSettings.id, "global"),
  });
  const resolved: SystemSettingsRecord = row
    ? {
        ...row,
        disabledFeaturesGlobal: row.disabledFeaturesGlobal ?? [],
      }
    : DEFAULT_SYSTEM_SETTINGS;

  if (redis) {
    await redis
      .set(SYSTEM_SETTINGS_CACHE_KEY, resolved, { ex: CACHE_TTL_SECONDS })
      .catch(() => null);
  }

  return resolved;
}

export async function invalidateSystemSettingsCache(): Promise<void> {
  const redis = getRedisClientWithTimeout(1500);
  if (!redis) return;
  await redis.del(SYSTEM_SETTINGS_CACHE_KEY).catch((err) => {
    console.warn("[ConfigCache] Failed to invalidate systemSettings:", err);
  });
}

/**
 * Loads all permission flags for `role` as a cached JSON map (`ex: 300`) in Upstash Redis.
 */
export async function getCachedRolePermissionsMap(
  db: typeof dbClient,
  role: string,
): Promise<Record<string, boolean>> {
  const redis = getRedisClientWithTimeout(1500);
  const key = rolePermissionsCacheKey(role);

  if (redis) {
    try {
      const cached = await redis.get<Record<string, boolean>>(key);
      if (cached) return cached;
    } catch (err) {
      console.warn("[ConfigCache] Redis read failed for rolePermissions, using DB:", err);
    }
  }

  const rows = await db
    .select({
      featureKey: rolePermissions.featureKey,
      isEnabled: rolePermissions.isEnabled,
    })
    .from(rolePermissions)
    .where(eq(rolePermissions.role, role));

  const map: Record<string, boolean> = {};
  for (const row of rows) {
    map[row.featureKey] = row.isEnabled;
  }

  if (redis) {
    await redis.set(key, map, { ex: CACHE_TTL_SECONDS }).catch(() => null);
  }

  return map;
}

export async function getCachedRolePermission(
  db: typeof dbClient,
  role: string,
  featureKey: string,
): Promise<boolean> {
  const map = await getCachedRolePermissionsMap(db, role);
  if (featureKey in map) {
    return Boolean(map[featureKey]);
  }
  const row = await db.query.rolePermissions.findFirst({
    where: and(
      eq(rolePermissions.role, role),
      eq(rolePermissions.featureKey, featureKey),
    ),
  });
  return Boolean(row?.isEnabled);
}

export async function invalidateRolePermissionsCache(role?: string): Promise<void> {
  const redis = getRedisClientWithTimeout(1500);
  if (!redis) return;

  const keys = role
    ? [rolePermissionsCacheKey(role)]
    : KNOWN_ROLES.map((r) => rolePermissionsCacheKey(r));

  await redis.del(...keys).catch((err) => {
    console.warn("[ConfigCache] Failed to invalidate rolePermissions:", err);
  });
}
