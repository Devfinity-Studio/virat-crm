import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession, getSessionFromHeaders } from "@/server/lib/auth";
import {
  ACTIVE_FIELD_USERS_KEY,
  ACTIVE_STAGED_USERS_KEY,
  LOCATION_TTL_SECONDS,
  type LiveLocationPayload,
  STAGING_TTL_SECONDS,
  computeGlobalSyncWindow,
  getRedisClient,
  locationStagingKey,
  userLocationKey,
} from "@/lib/redis";

export const dynamic = "force-dynamic";

const stagedPointSchema = z.object({
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  accuracy: z.number().optional().nullable(),
  heading: z.number().optional().nullable(),
  speed: z.number().optional().nullable(),
  isOfflineSynced: z.boolean().optional().default(true),
  recordedAt: z.union([z.string(), z.number(), z.date()]),
});

const stageRequestSchema = z.object({
  locations: z.array(stagedPointSchema).min(1).max(500),
});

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
    const parsed = stageRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid staging payload", details: parsed.error.format() },
        { status: 400 },
      );
    }

    const normalized = parsed.data.locations
      .map((pt) => {
        const latitude = pt.latitude ?? pt.lat;
        const longitude = pt.longitude ?? pt.lng;
        const recordedAtMs = new Date(pt.recordedAt).getTime();
        if (
          typeof latitude !== "number" ||
          typeof longitude !== "number" ||
          Number.isNaN(recordedAtMs)
        ) {
          return null;
        }
        return JSON.stringify({
          latitude,
          longitude,
          accuracy: pt.accuracy ?? null,
          heading: pt.heading ?? null,
          speed: pt.speed ?? null,
          isOfflineSynced: pt.isOfflineSynced ?? true,
          recordedAt: new Date(recordedAtMs).toISOString(),
        });
      })
      .filter((item): item is string => item !== null);

    if (normalized.length === 0) {
      return NextResponse.json(
        { error: "No valid coordinate points in payload" },
        { status: 400 },
      );
    }

    const nowMs = Date.now();
    const syncWindow = computeGlobalSyncWindow(session.userId, nowMs);
    const redis = getRedisClient();

    if (redis) {
      const stagingKey = locationStagingKey(session.userId);
      const locKey = userLocationKey(session.userId);
      const latestParsed = JSON.parse(normalized[normalized.length - 1]!) as {
        latitude: number;
        longitude: number;
        accuracy: number | null;
        heading: number | null;
        speed: number | null;
        recordedAt: string;
      };

      const existing = await redis.get<LiveLocationPayload>(locKey).catch(() => null);

      const pipeline = redis.pipeline();
      pipeline.rpush(stagingKey, ...normalized);
      pipeline.expire(stagingKey, STAGING_TTL_SECONDS);
      pipeline.sadd(ACTIVE_STAGED_USERS_KEY, session.userId);
      pipeline.set(
        locKey,
        {
          userId: session.userId,
          firstName: session.firstName ?? existing?.firstName ?? "Field",
          lastName: session.lastName ?? existing?.lastName ?? "User",
          employeeCode: session.employeeCode ?? existing?.employeeCode ?? null,
          email: session.email ?? existing?.email ?? "",
          profilePhoto: session.profilePhoto ?? existing?.profilePhoto ?? null,
          role: session.role ?? existing?.role ?? "Employee",
          branchId:
            session.branchId !== undefined && session.branchId !== null
              ? String(session.branchId)
              : existing?.branchId ?? null,
          lat: latestParsed.latitude,
          lng: latestParsed.longitude,
          accuracy: latestParsed.accuracy,
          heading: latestParsed.heading,
          speed: latestParsed.speed,
          timestamp: new Date(latestParsed.recordedAt).getTime(),
          gpsPending: false,
          locationPermissionStatus: "ALWAYS",
          isOnline: true,
          isLockedOut: false,
          lockoutReason: null,
          statusBadge: "OFFLINE_BUFFERING",
        } satisfies LiveLocationPayload,
        { ex: LOCATION_TTL_SECONDS },
      );
      pipeline.sadd(ACTIVE_FIELD_USERS_KEY, session.userId);
      await pipeline.exec();
    }

    return NextResponse.json({
      ok: true,
      stagedCount: normalized.length,
      serverTime: syncWindow.serverTime,
      nextSyncAt: syncWindow.nextSyncAt,
    });
  } catch (error) {
    console.error("[Location Stage] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
