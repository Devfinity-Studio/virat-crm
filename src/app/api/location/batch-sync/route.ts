import { NextRequest, NextResponse } from "next/server";
import { getSession, getSessionFromHeaders } from "@/server/lib/auth";
import { db } from "@/server/db";
import {
  employeeLocations,
  employeeTrackingStatus,
  users,
  adminAlerts,
} from "@/server/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { logSystemEvent, extractClientInfo } from "@/server/lib/audit-logger";
import {
  invalidateAdminAlertsCache,
  invalidateUserContextCache,
} from "@/server/lib/config-cache";
import {
  ACTIVE_FIELD_USERS_KEY,
  ACTIVE_STAGED_USERS_KEY,
  computeGlobalSyncWindow,
  getRedisClient,
  locationStagingKey,
  userLocationKey,
} from "@/lib/redis";

export const dynamic = "force-dynamic";

const batchSyncSchema = z.object({
  syncTrigger: z
    .enum(["global_window", "punch_out", "manual_flush"])
    .optional()
    .default("global_window"),
  locations: z
    .array(
      z.object({
        latitude: z.number(),
        longitude: z.number(),
        accuracy: z.number().optional().nullable(),
        heading: z.number().optional().nullable(),
        speed: z.number().optional().nullable(),
        isOfflineSynced: z.boolean().default(true),
        eventType: z.string().optional().default("location"),
        status: z.string().optional(),
        recordedAt: z.coerce.date(),
      }),
    )
    .default([]),
});

// Legitimate 4-hour global batch points + up to 48h staged overflow points
const MAX_BATCH_WINDOW_AGE_MS = 48 * 60 * 60 * 1000;
const SKEW_ALLOWANCE_MS = 30 * 1000;
const INSERT_CHUNK_SIZE = 1000;

interface StagedPointPayload {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  isOfflineSynced?: boolean;
  recordedAt: string | number | Date;
}

interface NormalizedRow {
  employeeId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  isOfflineSynced: boolean;
  recordedAt: Date;
}

export async function POST(request: NextRequest) {
  try {
    let session = await getSession();
    if (!session) {
      session = await getSessionFromHeaders(request.headers);
    }

    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as unknown;
    const parsed = batchSyncSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payload", details: parsed.error.format() },
        { status: 400 },
      );
    }

    const { locations } = parsed.data;
    const now = Date.now();
    const callerUserId = session.userId;
    const { ipAddress, userAgent } = extractClientInfo(request.headers);
    const syncWindow = computeGlobalSyncWindow(callerUserId, now);

    // 1. Handle explicit GPS-disabled tamper event if reported in caller's batch
    const gpsDisabledEvent = locations.find(
      (loc) => loc.eventType === "gps_disabled",
    );

    if (gpsDisabledEvent) {
      const user = await db.query.users.findFirst({
        where: eq(users.id, callerUserId),
      });

      if (user) {
        const alertTitle = "Device GPS Manually Disabled";
        const alertMsg = `Alert: ${user.firstName} ${user.lastName} (${user.employeeCode}) manually turned off device GPS/Location hardware.`;

        await db.insert(adminAlerts).values({
          type: "EMPLOYEE_LOCATION_DISABLED",
          employeeId: user.id,
          title: alertTitle,
          message: alertMsg,
          metadata: JSON.stringify({
            eventType: "gps_disabled",
            recordedAt: gpsDisabledEvent.recordedAt.toISOString(),
          }),
        });

        await invalidateAdminAlertsCache();

        await logSystemEvent({
          eventType: "LOCATION_ALERT",
          action: "Device GPS Disabled by User",
          status: "WARNING",
          userId: user.id,
          userName: `${user.firstName} ${user.lastName}`,
          userEmail: user.email,
          userRole: user.role,
          employeeCode: user.employeeCode,
          details:
            "Native PROVIDERS_CHANGED or heartbeat detected location hardware was disabled",
          ipAddress,
          userAgent,
          metadata: {
            recordedAt: gpsDisabledEvent.recordedAt.toISOString(),
          },
        });

        await db
          .insert(employeeTrackingStatus)
          .values({
            employeeId: user.id,
            lastUpdatedAt: new Date(),
            locationPermissionStatus: "DISABLED",
            isOnline: false,
            isLockedOut: true,
            lockoutReason: "Device GPS hardware turned off by user.",
          })
          .onConflictDoUpdate({
            target: employeeTrackingStatus.employeeId,
            set: {
              lastUpdatedAt: new Date(),
              locationPermissionStatus: "DISABLED",
              isOnline: false,
              isLockedOut: true,
              lockoutReason: "Device GPS hardware turned off by user.",
            },
          });

        await db
          .update(users)
          .set({
            connectivityStatus: "Offline",
            lastActiveAt: new Date(),
          })
          .where(eq(users.id, user.id));

        await invalidateUserContextCache(user.id);

        const redis = getRedisClient();
        if (redis) {
          await redis
            .pipeline()
            .del(userLocationKey(user.id))
            .srem(ACTIVE_FIELD_USERS_KEY, user.id)
            .exec()
            .catch(() => null);
        }

        return NextResponse.json({
          success: true,
          ok: true,
          gpsDisabledLogged: true,
          lockedOut: true,
          serverTime: syncWindow.serverTime,
          nextSyncAt: syncWindow.nextSyncAt,
        });
      }
    }

    // 2. Reject points outside 48h cold-storage / future skew sanity bounds
    const hasOutOfBoundsRecord = locations.some((loc) => {
      const ts = loc.recordedAt.getTime();
      return (
        now - ts > MAX_BATCH_WINDOW_AGE_MS + SKEW_ALLOWANCE_MS ||
        ts - now > SKEW_ALLOWANCE_MS * 10
      );
    });

    if (hasOutOfBoundsRecord) {
      console.warn(
        `[BatchSync] Out-of-bounds records rejected (>48h) for employee ${callerUserId}`,
      );
      return NextResponse.json(
        {
          error: "Batch contains telemetry records outside valid sync window.",
          lockedOut: false,
        },
        { status: 400 },
      );
    }

    // 3. Global Staging Drain: read all staged queues across active:staged_users
    // WITHOUT deleting before Neon transaction commit so transient DB errors never lose data.
    const redis = getRedisClient();
    const stagedMeta: Array<{ userId: string; key: string; readCount: number }> = [];
    const combinedRows: NormalizedRow[] = [];

    if (redis) {
      const stagedUsers = await redis
        .smembers<string[]>(ACTIVE_STAGED_USERS_KEY)
        .catch(() => [] as string[]);

      const uniqueStagedUsers = Array.from(
        new Set([...(stagedUsers ?? []), callerUserId]),
      );

      const stagedLists = await Promise.all(
        uniqueStagedUsers.map(async (stagedUserId) => {
          const key = locationStagingKey(stagedUserId);
          const len = await redis.llen(key).catch(() => 0);
          if (!len || len <= 0) {
            return [] as Array<StagedPointPayload | string>;
          }
          return redis
            .lrange<StagedPointPayload | string>(key, 0, len - 1)
            .catch(() => [] as Array<StagedPointPayload | string>);
        }),
      );

      for (let idx = 0; idx < uniqueStagedUsers.length; idx++) {
        const stagedUserId = uniqueStagedUsers[idx]!;
        const key = locationStagingKey(stagedUserId);
        const rawItems = stagedLists[idx] ?? [];

        stagedMeta.push({
          userId: stagedUserId,
          key,
          readCount: rawItems.length,
        });

        for (const raw of rawItems) {
          try {
            const pt =
              typeof raw === "string"
                ? (JSON.parse(raw) as StagedPointPayload)
                : raw;
            const recordedAt = new Date(pt.recordedAt);
            if (
              typeof pt.latitude === "number" &&
              typeof pt.longitude === "number" &&
              !Number.isNaN(recordedAt.getTime())
            ) {
              combinedRows.push({
                employeeId: stagedUserId,
                latitude: pt.latitude,
                longitude: pt.longitude,
                accuracy: pt.accuracy ?? null,
                heading: pt.heading ?? null,
                speed: pt.speed ?? null,
                isOfflineSynced: pt.isOfflineSynced ?? true,
                recordedAt,
              });
            }
          } catch {
            // Skip malformed staging entry without failing batch
          }
        }
      }
    }

    // Add caller's incoming device SQLite batch (strictly scoped to callerUserId)
    for (const loc of locations) {
      if (loc.eventType === "gps_disabled") continue;
      combinedRows.push({
        employeeId: callerUserId,
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracy: loc.accuracy ?? null,
        heading: loc.heading ?? null,
        speed: loc.speed ?? null,
        isOfflineSynced: loc.isOfflineSynced ?? true,
        recordedAt: loc.recordedAt,
      });
    }

    // 4. Sort ascending and deduplicate identical coordinates per user
    combinedRows.sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());

    const seenKeys = new Set<string>();
    const dedupedRows: NormalizedRow[] = [];
    for (const row of combinedRows) {
      const dedupKey = `${row.employeeId}|${row.recordedAt.toISOString()}|${row.latitude.toFixed(6)}|${row.longitude.toFixed(6)}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      dedupedRows.push(row);
    }

    if (dedupedRows.length === 0) {
      if (redis && stagedMeta.length > 0) {
        const cleanup = redis.pipeline();
        for (const meta of stagedMeta) {
          if (meta.readCount === 0) {
            cleanup.srem(ACTIVE_STAGED_USERS_KEY, meta.userId);
          }
        }
        await cleanup.exec().catch(() => null);
      }

      return NextResponse.json({
        success: true,
        ok: true,
        inserted: 0,
        count: 0,
        stagedUsersDrained: 0,
        stagedDrained: 0,
        serverTime: syncWindow.serverTime,
        nextSyncAt: syncWindow.nextSyncAt,
      });
    }

    // Compute latest coordinate per affected user
    const latestByUser = new Map<string, NormalizedRow>();
    for (const row of dedupedRows) {
      latestByUser.set(row.employeeId, row);
    }

    // Filter out any deleted userIds safely before FK insert
    const candidateUserIds = Array.from(latestByUser.keys());
    const validUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, candidateUserIds));
    const validUserIdSet = new Set(validUsers.map((u) => u.id));
    const validRows = dedupedRows.filter((r) => validUserIdSet.has(r.employeeId));

    // 5. Commit all rows + latest tracking statuses inside ONE Neon transaction
    if (validRows.length > 0) {
      const validLatestEntries = Array.from(latestByUser.entries()).filter(
        ([uid]) => validUserIdSet.has(uid),
      );

      await db.transaction(async (tx) => {
        for (let i = 0; i < validRows.length; i += INSERT_CHUNK_SIZE) {
          const chunk = validRows.slice(i, i + INSERT_CHUNK_SIZE);
          await tx.insert(employeeLocations).values(chunk);
        }

        if (validLatestEntries.length > 0) {
          await tx
            .insert(employeeTrackingStatus)
            .values(
              validLatestEntries.map(([uid, latest]) => ({
                employeeId: uid,
                lastLatitude: latest.latitude,
                lastLongitude: latest.longitude,
                lastAccuracy: latest.accuracy,
                lastHeading: latest.heading,
                lastSpeed: latest.speed,
                lastUpdatedAt: latest.recordedAt,
                isOnline: true,
                locationPermissionStatus: "ALWAYS",
                isLockedOut: false,
                lockoutReason: null,
              })),
            )
            .onConflictDoUpdate({
              target: employeeTrackingStatus.employeeId,
              set: {
                lastLatitude: sql`excluded.last_latitude`,
                lastLongitude: sql`excluded.last_longitude`,
                lastAccuracy: sql`excluded.last_accuracy`,
                lastHeading: sql`excluded.last_heading`,
                lastSpeed: sql`excluded.last_speed`,
                lastUpdatedAt: sql`excluded.last_updated_at`,
                isOnline: true,
                locationPermissionStatus: "ALWAYS",
                isLockedOut: false,
                lockoutReason: null,
              },
            });

          await Promise.all(
            validLatestEntries.map(([uid, latest]) =>
              tx
                .update(users)
                .set({
                  lastActiveAt: latest.recordedAt,
                  lastLat: latest.latitude.toString(),
                  lastLng: latest.longitude.toString(),
                  connectivityStatus: "Online",
                })
                .where(eq(users.id, uid)),
            ),
          );
        }
      });

      await invalidateUserContextCache(validUsers.map((u) => u.id));
    }

    // 6. Safely trim/clean Redis staging lists ONLY after Postgres commit succeeded
    let stagedDrained = 0;
    let stagedUsersDrained = 0;
    if (redis && stagedMeta.length > 0) {
      const cleanup = redis.pipeline();
      for (const meta of stagedMeta) {
        if (meta.readCount > 0) {
          stagedDrained += meta.readCount;
          stagedUsersDrained += 1;
          cleanup.ltrim(meta.key, meta.readCount, -1);
        }
        cleanup.llen(meta.key);
      }
      const results = await cleanup.exec().catch(() => null);

      // Remove from active:staged_users if list is now empty
      if (Array.isArray(results)) {
        const postCleanup = redis.pipeline();
        let resIdx = 0;
        let hasEmptyCleanup = false;
        for (const meta of stagedMeta) {
          if (meta.readCount > 0) resIdx++; // skip ltrim result
          const remainingLen = Number(results[resIdx++] ?? 0);
          if (remainingLen <= 0) {
            postCleanup.del(meta.key);
            postCleanup.srem(ACTIVE_STAGED_USERS_KEY, meta.userId);
            hasEmptyCleanup = true;
          }
        }
        if (hasEmptyCleanup) {
          await postCleanup.exec().catch(() => null);
        }
      }
    }

    return NextResponse.json({
      success: true,
      ok: true,
      inserted: validRows.length,
      count: validRows.length,
      stagedUsersDrained,
      stagedDrained,
      serverTime: syncWindow.serverTime,
      nextSyncAt: syncWindow.nextSyncAt,
    });
  } catch (error) {
    console.error("Batch Sync Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
