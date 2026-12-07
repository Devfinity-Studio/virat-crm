import { z } from "zod";
import { createTRPCRouter, featureProtectedProcedure } from "@/server/api/trpc";
import {
  ACTIVE_FIELD_USERS_KEY,
  LOCATION_TTL_SECONDS,
  type LiveLocationPayload,
  getRedisClient,
  userLocationKey,
} from "@/lib/redis";

/**
 * Heartbeat router updated to refresh Upstash Redis TTL (zero Neon hot writes).
 */
export const heartbeatRouter = createTRPCRouter({
  pulse: featureProtectedProcedure("workforce")
    .meta({
      openapi: {
        method: "POST",
        path: "/heartbeat/pulse",
        summary: "Record user heartbeat",
        tags: ["Monitoring"],
      },
    })
    .input(
      z.object({
        lat: z.string().optional(),
        lng: z.string().optional(),
        status: z
          .enum(["Online", "Offline", "Low Battery", "No GPS"])
          .default("Online"),
      }),
    )
    .output(
      z.object({
        success: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { dbUser } = ctx;
      const redis = getRedisClient();

      if (redis) {
        const key = userLocationKey(dbUser.id);
        const existing = await redis.get<LiveLocationPayload>(key).catch(() => null);
        const parsedLat = input.lat ? parseFloat(input.lat) : null;
        const parsedLng = input.lng ? parseFloat(input.lng) : null;

        if (input.status === "No GPS" || input.status === "Offline") {
          await redis
            .pipeline()
            .del(key)
            .srem(ACTIVE_FIELD_USERS_KEY, dbUser.id)
            .exec()
            .catch(() => null);
        } else {
          const payload: LiveLocationPayload = {
            userId: dbUser.id,
            firstName: dbUser.firstName,
            lastName: dbUser.lastName,
            employeeCode: dbUser.employeeCode ?? null,
            email: dbUser.email,
            profilePhoto: dbUser.profilePhoto ?? null,
            role: dbUser.role,
            branchId:
              dbUser.branchId !== null && dbUser.branchId !== undefined
                ? String(dbUser.branchId)
                : null,
            lat: parsedLat !== null && !Number.isNaN(parsedLat) ? parsedLat : existing?.lat ?? null,
            lng: parsedLng !== null && !Number.isNaN(parsedLng) ? parsedLng : existing?.lng ?? null,
            accuracy: existing?.accuracy ?? 10,
            heading: existing?.heading ?? null,
            speed: existing?.speed ?? null,
            timestamp: Date.now(),
            gpsPending: false,
            locationPermissionStatus: "ALWAYS",
            isOnline: true,
            isLockedOut: false,
            lockoutReason: null,
            statusBadge: "ONLINE_TRACKING",
          };

          await redis
            .pipeline()
            .set(key, payload, { ex: LOCATION_TTL_SECONDS })
            .sadd(ACTIVE_FIELD_USERS_KEY, dbUser.id)
            .exec()
            .catch(() => null);
        }
      }

      return { success: true };
    }),
});
