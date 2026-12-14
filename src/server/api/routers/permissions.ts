import { z } from "zod";
import {
  createTRPCRouter,
  adminProcedure,
  publicProcedure,
} from "@/server/api/trpc";
import { TRPCError } from "@trpc/server";
import { rolePermissions } from "@/server/db/schema/rolePermissions";
import { eq, and } from "drizzle-orm";
import { syncDefaultRolePermissions } from "@/server/lib/permissions";
import {
  getCachedRolePermissionsMap,
  invalidateRolePermissionsCache,
} from "@/server/lib/config-cache";

export const permissionsRouter = createTRPCRouter({
  getAll: adminProcedure.query(async ({ ctx }) => {
    await syncDefaultRolePermissions(ctx.db);
    return ctx.db.select().from(rolePermissions);
  }),

  toggle: adminProcedure
    .input(
      z.object({
        role: z.string().min(2).max(64),
        featureKey: z.string(),
        isEnabled: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.role === "Developer" && ctx.dbUser?.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Developer permissions cannot be modified by standard administrators.",
        });
      }

      // Check if entry exists
      const existing = await ctx.db
        .select()
        .from(rolePermissions)
        .where(
          and(
            eq(rolePermissions.role, input.role),
            eq(rolePermissions.featureKey, input.featureKey),
          ),
        );

      if (existing.length > 0) {
        const res = await ctx.db
          .update(rolePermissions)
          .set({ isEnabled: input.isEnabled })
          .where(
            and(
              eq(rolePermissions.role, input.role),
              eq(rolePermissions.featureKey, input.featureKey),
            ),
          );
        await invalidateRolePermissionsCache(input.role);
        return res;
      } else {
        const res = await ctx.db.insert(rolePermissions).values({
          role: input.role,
          featureKey: input.featureKey,
          isEnabled: input.isEnabled,
        });
        await invalidateRolePermissionsCache(input.role);
        return res;
      }
    }),

  getForRole: publicProcedure
    .input(z.object({ role: z.string().min(2).max(64) }))
    .query(async ({ ctx, input }) => {
      const map = await getCachedRolePermissionsMap(ctx.db, input.role);
      return Object.entries(map).map(([featureKey, isEnabled]) => ({
        role: input.role,
        featureKey,
        isEnabled,
      }));
    }),
});
