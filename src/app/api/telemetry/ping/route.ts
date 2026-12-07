import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession, getSessionFromHeaders } from "@/server/lib/auth";
import {
  ACTIVE_FIELD_USERS_KEY,
  LOCATION_TTL_SECONDS,
  type LiveLocationPayload,
  computeGlobalSyncWindow,
  getRedisClient,
  userLocationKey,
} from "@/lib/redis";

export const dynamic = "force-dynamic";

const pingSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().optional().nullable(),
  heading: z.number().optional().nullable(),
  speed: z.number().optional().nullable(),
  batteryLevel: z.number().min(0).max(100).optional().nullable(),
  timestamp: z.number().optional(),
  statusBadge: z
    .enum([
      "ONLINE_TRACKING",
      "OFFLINE_BUFFERING",
      "LOCATION_DISABLED",
      "LOCKED_OUT",
    ])
    .optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  employeeCode: z.string().optional().nullable(),
  branchId: z.union([z.number(), z.string()]).optional().nullable(),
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
    const parsed = pingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid telemetry ping payload", details: parsed.error.format() },
        { status: 400 },
      );
    }

    const nowMs = Date.now();
    const syncWindow = computeGlobalSyncWindow(session.userId, nowMs);
    const redis = getRedisClient();

    if (redis) {
      const key = userLocationKey(session.userId);
      const existing = await redis.get<LiveLocationPayload>(key).catch(() => null);
      const data = parsed.data;

      const payload: LiveLocationPayload = {
        userId: session.userId,
        firstName: data.firstName ?? session.firstName ?? existing?.firstName ?? "Field",
        lastName: data.lastName ?? session.lastName ?? existing?.lastName ?? "User",
        employeeCode:
          data.employeeCode ?? session.employeeCode ?? existing?.employeeCode ?? null,
        email: session.email ?? existing?.email ?? "",
        profilePhoto: session.profilePhoto ?? existing?.profilePhoto ?? null,
        role: session.role ?? existing?.role ?? "Employee",
        branchId:
          data.branchId !== undefined
            ? data.branchId !== null
              ? String(data.branchId)
              : null
            : session.branchId !== undefined && session.branchId !== null
              ? String(session.branchId)
              : existing?.branchId ?? null,
        lat: data.lat,
        lng: data.lng,
        accuracy: data.accuracy ?? null,
        heading: data.heading ?? null,
        speed: data.speed ?? null,
        batteryLevel: data.batteryLevel ?? null,
        timestamp: data.timestamp ?? nowMs,
        gpsPending: false,
        locationPermissionStatus: "ALWAYS",
        isOnline: true,
        isLockedOut: false,
        lockoutReason: null,
        statusBadge: data.statusBadge ?? "ONLINE_TRACKING",
      };

      const pipeline = redis.pipeline();
      pipeline.set(key, payload, { ex: LOCATION_TTL_SECONDS });
      pipeline.sadd(ACTIVE_FIELD_USERS_KEY, session.userId);
      await pipeline.exec();
    }

    return NextResponse.json({
      ok: true,
      serverTime: syncWindow.serverTime,
      nextSyncAt: syncWindow.nextSyncAt,
    });
  } catch (error) {
    console.error("[Telemetry Ping] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
