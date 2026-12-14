import { Redis } from "@upstash/redis";

/**
 * Ephemeral live GPS TTL (15 minutes) used by Layer B lazy timeout checks.
 */
export const LOCATION_TTL_SECONDS = 900;

/**
 * Staging list TTL (48 hours) so offline/logged-out breadcrumbs survive until global drain.
 */
export const STAGING_TTL_SECONDS = 48 * 60 * 60;

/**
 * Distributed Redis cache TTL (5 minutes) for static systemSettings and rolePermissions.
 */
export const CACHE_TTL_SECONDS = 300;

/**
 * Fixed global UTC 4-hour synchronization interval (00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC).
 */
export const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

/**
 * Maximum deterministic per-user flush jitter (0 .. 44,999 ms) inside the global Neon wake window.
 */
export const MAX_SYNC_JITTER_MS = 45_000;

export const ACTIVE_FIELD_USERS_KEY = "active:field_users";
export const ACTIVE_STAGED_USERS_KEY = "active:staged_users";
export const SYSTEM_SETTINGS_CACHE_KEY = "cache:system_settings:global";
export const ADMIN_ALERTS_CACHE_KEY = "cache:admin_alerts:latest";

export function userLocationKey(userId: string): string {
  return `user:loc:${userId}`;
}

export function locationStagingKey(userId: string): string {
  return `sync:staging:${userId}`;
}

export function rolePermissionsCacheKey(role: string): string {
  return `cache:role_permissions:${role}`;
}

export function userContextCacheKey(userId: string): string {
  return `cache:user_ctx:${userId}`;
}

export function unreadSummaryCacheKey(userId: string): string {
  return `cache:notif_summary:${userId}`;
}

export type LiveStatusBadge =
  | "ONLINE_TRACKING"
  | "OFFLINE_BUFFERING"
  | "LOCATION_DISABLED"
  | "LOCKED_OUT";

export interface LiveLocationPayload {
  userId: string;
  firstName: string;
  lastName: string;
  employeeCode: string | null;
  email: string;
  profilePhoto: string | null;
  role: string;
  branchId: string | null;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  batteryLevel?: number | null;
  timestamp: number;
  gpsPending?: boolean;
  locationPermissionStatus?: string;
  isOnline?: boolean;
  isLockedOut?: boolean;
  lockoutReason?: string | null;
  statusBadge?: LiveStatusBadge;
}

export interface LiveTeamViewItem {
  id: string;
  firstName: string;
  lastName: string;
  employeeCode: string | null;
  email: string;
  profilePhoto: string | null;
  role: string;
  branchId: string | null;
  tracking: {
    lastLatitude: number | null;
    lastLongitude: number | null;
    lastAccuracy: number | null;
    lastHeading: number | null;
    lastSpeed: number | null;
    lastUpdatedAt: string | null;
    locationPermissionStatus: string;
    isOnline: boolean;
    isLockedOut: boolean;
    lockoutReason: string | null;
    statusBadge: LiveStatusBadge;
  };
}

export interface GlobalSyncWindow {
  serverTime: number;
  baseBoundaryAt: number;
  jitterMs: number;
  nextSyncAt: number;
}

/**
 * Computes a deterministic jitter offset in `[0, MAX_SYNC_JITTER_MS)` from `userId`
 * using unsigned 32-bit FNV-1a hashing so each device spreads load inside the same
 * global 45-second Neon wake window without random drift.
 */
export function computeDeterministicJitterMs(userId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % MAX_SYNC_JITTER_MS;
}

/**
 * Computes the next fixed UTC 4-hour server boundary strictly ahead of `nowMs`
 * plus deterministic per-user jitter.
 */
export function computeGlobalSyncWindow(
  userId: string,
  nowMs = Date.now(),
): GlobalSyncWindow {
  const baseBoundaryAt =
    Math.floor(nowMs / FOUR_HOURS_MS) * FOUR_HOURS_MS + FOUR_HOURS_MS;
  const jitterMs = computeDeterministicJitterMs(userId);
  return {
    serverTime: nowMs,
    baseBoundaryAt,
    jitterMs,
    nextSyncAt: baseBoundaryAt + jitterMs,
  };
}

function getRedisCredentials(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

export function isRedisConfigured(): boolean {
  return getRedisCredentials() !== null;
}

let cachedRedisClient: Redis | null = null;
let cachedRedisKey: string | null = null;

/**
 * Returns a shared Upstash HTTP Redis client, or `null` when env vars are unset.
 */
export function getRedisClient(): Redis | null {
  const creds = getRedisCredentials();
  if (!creds) return null;

  const key = `${creds.url}|${creds.token}`;
  if (cachedRedisClient && cachedRedisKey === key) {
    return cachedRedisClient;
  }

  cachedRedisClient = new Redis({
    url: creds.url,
    token: creds.token,
  });
  cachedRedisKey = key;
  return cachedRedisClient;
}

/**
 * Returns a zero-retry Upstash Redis client whose HTTP requests abort strictly
 * at `timeoutMs` so Edge middleware and cache reads never stall on Upstash blips.
 */
export function getRedisClientWithTimeout(timeoutMs = 1500): Redis | null {
  const creds = getRedisCredentials();
  if (!creds) return null;

  return new Redis({
    url: creds.url,
    token: creds.token,
    retry: false,
    signal: () => AbortSignal.timeout(timeoutMs),
  });
}

/**
 * Checks key existence with a strict timeout; returns `null` when Redis is
 * unconfigured or transiently errors/times out so callers can fail open.
 */
export async function existsWithTimeout(
  key: string,
  timeoutMs = 1500,
): Promise<boolean | null> {
  const client = getRedisClientWithTimeout(timeoutMs);
  if (!client) return null;

  try {
    const exists = await client.exists(key);
    return exists === 1;
  } catch (err) {
    console.warn("[Redis] existsWithTimeout failed open:", err);
    return null;
  }
}

export interface GpsSessionCheckResult {
  ok: boolean;
  reason: "exempt_or_unconfigured" | "active" | "expired" | "fail_open";
}

/**
 * Layer B lazy GPS presence verification for field `Employee` users.
 * Exempts non-field roles and fails open on transient Upstash timeouts.
 */
export async function verifyFieldGpsSession(
  userId: string,
  role?: string | null,
  timeoutMs = 1500,
): Promise<GpsSessionCheckResult> {
  if (role !== "Employee" || !isRedisConfigured()) {
    return { ok: true, reason: "exempt_or_unconfigured" };
  }

  const exists = await existsWithTimeout(userLocationKey(userId), timeoutMs);
  if (exists === null) {
    return { ok: true, reason: "fail_open" };
  }
  return {
    ok: exists,
    reason: exists ? "active" : "expired",
  };
}

/**
 * Reads active live field-user telemetry strictly from Upstash Redis (zero Neon calls)
 * and lazily prunes expired member IDs from `active:field_users`.
 */
export async function readLiveTelemetryFromRedis(): Promise<{
  team: LiveTeamViewItem[];
  serverTime: number;
}> {
  const serverTime = Date.now();
  const client = getRedisClient();
  if (!client) {
    return { team: [], serverTime };
  }

  try {
    const memberIds = await client.smembers<string[]>(ACTIVE_FIELD_USERS_KEY);
    if (!memberIds || memberIds.length === 0) {
      return { team: [], serverTime };
    }

    const keys = memberIds.map((id) => userLocationKey(id));
    const payloads = await client.mget<(LiveLocationPayload | null)[]>(...keys);

    const expiredIds: string[] = [];
    const team: LiveTeamViewItem[] = [];

    for (let i = 0; i < memberIds.length; i++) {
      const memberId = memberIds[i]!;
      const raw = payloads[i];
      if (!raw) {
        expiredIds.push(memberId);
        continue;
      }

      const updatedAtIso = raw.timestamp
        ? new Date(raw.timestamp).toISOString()
        : null;

      team.push({
        id: raw.userId || memberId,
        firstName: raw.firstName || "Field",
        lastName: raw.lastName || "User",
        employeeCode: raw.employeeCode ?? null,
        email: raw.email || "",
        profilePhoto: raw.profilePhoto ?? null,
        role: raw.role || "Employee",
        branchId: raw.branchId ?? null,
        tracking: {
          lastLatitude: raw.lat ?? null,
          lastLongitude: raw.lng ?? null,
          lastAccuracy: raw.accuracy ?? null,
          lastHeading: raw.heading ?? null,
          lastSpeed: raw.speed ?? null,
          lastUpdatedAt: updatedAtIso,
          locationPermissionStatus:
            raw.locationPermissionStatus ?? (raw.gpsPending ? "pending" : "granted"),
          isOnline: raw.isOnline ?? !raw.gpsPending,
          isLockedOut: raw.isLockedOut ?? false,
          lockoutReason: raw.lockoutReason ?? null,
          statusBadge:
            raw.statusBadge ??
            (raw.isLockedOut
              ? "LOCKED_OUT"
              : raw.gpsPending
                ? "OFFLINE_BUFFERING"
                : "ONLINE_TRACKING"),
        },
      });
    }

    if (expiredIds.length > 0) {
      await client.srem(ACTIVE_FIELD_USERS_KEY, ...expiredIds).catch((err) => {
        console.warn("[Redis] Lazy SREM cleanup warning:", err);
      });
    }

    return { team, serverTime };
  } catch (err) {
    console.error("[Redis] readLiveTelemetryFromRedis failed:", err);
    return { team: [], serverTime };
  }
}
