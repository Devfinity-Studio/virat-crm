import { eq, and, sql, desc } from "drizzle-orm";
import type { db as dbClient } from "@/server/db";
import { systemSettings } from "@/server/db/schema/systemSettings";
import { rolePermissions } from "@/server/db/schema/rolePermissions";
import { users } from "@/server/db/schema/users";
import { notifications } from "@/server/db/schema/notifications";
import { adminAlerts } from "@/server/db/schema/adminAlerts";
import {
  ADMIN_ALERTS_CACHE_KEY,
  CACHE_TTL_SECONDS,
  SYSTEM_SETTINGS_CACHE_KEY,
  getRedisClientWithTimeout,
  rolePermissionsCacheKey,
  unreadSummaryCacheKey,
  userContextCacheKey,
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

async function safeRedisDel(keys: string[], label: string): Promise<void> {
  if (keys.length === 0) return;
  const redis = getRedisClientWithTimeout(1500);
  if (!redis || typeof redis.del !== "function") return;
  try {
    await redis.del(...keys);
  } catch (err) {
    console.warn(`[ConfigCache] Failed to invalidate ${label}:`, err);
  }
}

export async function invalidateSystemSettingsCache(): Promise<void> {
  await safeRedisDel([SYSTEM_SETTINGS_CACHE_KEY], "systemSettings");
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
  // If the full role map already loaded cleanly, unseeded keys default to false without hammering Neon.
  if (Object.keys(map).length > 0) {
    return false;
  }
  const row = await db.query.rolePermissions.findFirst({
    where: and(
      eq(rolePermissions.role, role),
      eq(rolePermissions.featureKey, featureKey),
    ),
  });
  return Boolean(row?.isEnabled);
}

const USER_CTX_TTL_SECONDS = 60;

export const NON_SECRET_USER_COLUMNS = {
  id: true,
  email: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  fatherName: true,
  profilePhoto: true,
  joiningDate: true,
  dob: true,
  bloodGroup: true,
  joiningRole: true,
  promotionDate: true,
  role: true,
  branchId: true,
  isActive: true,
  lastActiveAt: true,
  lastLat: true,
  lastLng: true,
  connectivityStatus: true,
  phone: true,
  failedLoginAttempts: true,
  accountLockedUntil: true,
  lockoutReason: true,
  emailNotifications: true,
  smsNotifications: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CachedUserContext = NonNullable<
  Awaited<ReturnType<typeof queryUserContextFromDb>>
>;

async function queryUserContextFromDb(db: typeof dbClient, userId: string) {
  return db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: NON_SECRET_USER_COLUMNS,
  });
}

function reviveDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  return v instanceof Date ? v : new Date(v);
}

/**
 * Fetches non-secret user context with a short 60s Upstash Redis cache.
 * Synchronously invalidated on lockouts, status changes, role updates, or profile writes.
 */
export async function getCachedUserContext(
  db: typeof dbClient,
  userId: string,
) {
  const redis = getRedisClientWithTimeout(1500);
  const key = userContextCacheKey(userId);
  if (redis) {
    try {
      const cached = await redis.get<CachedUserContext>(key);
      if (cached) {
        return {
          ...cached,
          joiningDate: reviveDate(cached.joiningDate),
          dob: reviveDate(cached.dob),
          promotionDate: reviveDate(cached.promotionDate),
          lastActiveAt: reviveDate(cached.lastActiveAt),
          accountLockedUntil: reviveDate(cached.accountLockedUntil),
          createdAt: reviveDate(cached.createdAt) ?? new Date(),
          updatedAt: reviveDate(cached.updatedAt),
        };
      }
    } catch (err) {
      console.warn("[ConfigCache] Redis read failed for user_ctx, using DB:", err);
    }
  }

  const row = await queryUserContextFromDb(db, userId);
  if (row && redis) {
    await redis.set(key, row, { ex: USER_CTX_TTL_SECONDS }).catch(() => null);
  }
  return row ?? null;
}

export async function invalidateUserContextCache(
  userIds: string | string[],
): Promise<void> {
  const list = Array.isArray(userIds) ? userIds : [userIds];
  await safeRedisDel(list.map(userContextCacheKey), "user_ctx");
}

export interface UnreadNotificationSummary {
  count: number;
  unreadLowStockAlert: { id: number; title: string; message: string } | null;
}

export async function getCachedUnreadSummary(
  db: typeof dbClient,
  userId: string,
): Promise<UnreadNotificationSummary> {
  const redis = getRedisClientWithTimeout(1500);
  const key = unreadSummaryCacheKey(userId);
  if (redis) {
    try {
      const cached = await redis.get<UnreadNotificationSummary>(key);
      if (cached && typeof cached.count === "number") return cached;
    } catch {}
  }

  const [countRows, lowStockRow] = await Promise.all([
    db
      .select({ count: sql<number>`cast(count(*) as integer)` })
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), eq(notifications.isRead, false)),
      ),
    db.query.notifications.findFirst({
      where: and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false),
        sql`${notifications.title} ILIKE '%Low Stock%'`,
      ),
      columns: { id: true, title: true, message: true },
      orderBy: (n, { desc }) => [desc(n.createdAt)],
    }),
  ]);

  const resolved: UnreadNotificationSummary = {
    count: countRows[0]?.count ?? 0,
    unreadLowStockAlert: lowStockRow ?? null,
  };

  if (redis) {
    await redis.set(key, resolved, { ex: CACHE_TTL_SECONDS }).catch(() => null);
  }
  return resolved;
}

export async function invalidateUnreadSummaryCache(
  userIds: string | string[],
): Promise<void> {
  const list = Array.isArray(userIds) ? userIds : [userIds];
  await safeRedisDel(list.map(unreadSummaryCacheKey), "unread_summary");
}

export async function getCachedAdminAlerts(
  db: typeof dbClient,
  limit: number,
  unreadOnly: boolean,
) {
  const canUseCache = !unreadOnly && limit <= 50;
  const redis = canUseCache ? getRedisClientWithTimeout(1500) : null;
  if (redis) {
    try {
      const cached = await redis.get<Awaited<ReturnType<typeof queryAdminAlerts>>>(
        ADMIN_ALERTS_CACHE_KEY,
      );
      if (Array.isArray(cached)) {
        return cached
          .slice(0, limit)
          .map((a) => ({ ...a, createdAt: new Date(a.createdAt) }));
      }
    } catch {}
  }

  const rows = await queryAdminAlerts(db, canUseCache ? 50 : limit, unreadOnly);
  if (redis) {
    await redis
      .set(ADMIN_ALERTS_CACHE_KEY, rows, { ex: CACHE_TTL_SECONDS })
      .catch(() => null);
  }
  return canUseCache ? rows.slice(0, limit) : rows;
}

async function queryAdminAlerts(
  db: typeof dbClient,
  limit: number,
  unreadOnly: boolean,
) {
  return db.query.adminAlerts.findMany({
    where: unreadOnly ? eq(adminAlerts.isRead, false) : undefined,
    orderBy: [desc(adminAlerts.createdAt)],
    limit,
    with: {
      employee: {
        columns: {
          id: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
        },
      },
    },
  });
}

export async function invalidateAdminAlertsCache(): Promise<void> {
  await safeRedisDel([ADMIN_ALERTS_CACHE_KEY], "admin_alerts");
}

export async function invalidateRolePermissionsCache(role?: string): Promise<void> {
  const keys = role
    ? [rolePermissionsCacheKey(role)]
    : KNOWN_ROLES.map((r) => rolePermissionsCacheKey(r));
  await safeRedisDel(keys, "rolePermissions");
}
