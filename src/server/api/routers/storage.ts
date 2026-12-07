import { z } from "zod";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "@/server/api/trpc";
import { PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2Client, BUCKET_NAME } from "@/server/lib/r2";
import { getRedisClientWithTimeout } from "@/lib/redis";
import {
  files,
  sales,
  replacements,
  users,
  userManagers,
} from "@/server/db/schema";
import { eq, and } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

export const storageRouter = createTRPCRouter({
  getUploadUrl: protectedProcedure
    .input(
      z.object({
        fileName: z.string(),
        fileType: z.string(),
      }),
    )
    .mutation(async ({ input }) => {
      const key = `uploads/${Date.now()}-${input.fileName}`;
      const command = new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
        ContentType: input.fileType,
      });

      const url = await getSignedUrl(r2Client, command, { expiresIn: 300 }); // 5 minutes

      return {
        url,
        key,
      };
    }),

  getPublicSignupUploadUrl: publicProcedure
    .input(
      z.object({
        fileName: z.string().min(1).max(150),
        fileType: z.enum([
          "image/jpeg",
          "image/png",
          "image/webp",
          "application/pdf",
        ]),
        fileSize: z.number().int().positive().max(10 * 1024 * 1024).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Rate limit public uploads per IP via Upstash Redis (fail-open if Redis unavailable)
      const redis = getRedisClientWithTimeout(1500);
      if (redis) {
        try {
          const forwardedFor = ctx.headers.get("x-forwarded-for");
          const ip = forwardedFor?.split(",")[0]?.trim() || "unknown";
          const rlKey = `rl:signup_upload:${ip}`;
          const count = await redis.incr(rlKey);
          if (count === 1) {
            await redis.expire(rlKey, 600);
          }
          if (count > 15) {
            throw new TRPCError({
              code: "TOO_MANY_REQUESTS",
              message: "Too many file uploads. Please wait a few minutes and try again.",
            });
          }
        } catch (err) {
          if (err instanceof TRPCError) throw err;
          console.warn("[PublicSignupUpload] Rate limit check failed open:", err);
        }
      }

      const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const key = `signup-pending/${Date.now()}-${safeName}`;
      const command = new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
        ContentType: input.fileType,
      });

      const url = await getSignedUrl(r2Client, command, { expiresIn: 300 });
      return { url, key };
    }),

  getPendingSignupDocUrl: protectedProcedure
    .input(z.object({ key: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      if (!input.key.startsWith("signup-pending/")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid pending document key" });
      }
      const command = new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: input.key,
      });
      const url = await getSignedUrl(r2Client, command, { expiresIn: 3600 });
      return { url };
    }),

  saveFileMetadata: protectedProcedure
    .input(
      z.object({
        entityType: z.enum(["sale", "replacement"]),
        entityId: z.number(),
        key: z.string(),
        originalName: z.string(),
        mimeType: z.string(),
        size: z.number(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const MAX_SIZE = 5 * 1024 * 1024; // 5MB
      if (input.size > MAX_SIZE) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "File size exceeds the 5MB limit",
        });
      }

      const [newFile] = await ctx.db
        .insert(files)
        .values({
          entityType: input.entityType,
          entityId: input.entityId,
          key: input.key,
          originalName: input.originalName,
          mimeType: input.mimeType,
          size: input.size,
          uploadedBy: ctx.dbUser.id,
        })
        .returning();

      return newFile;
    }),

  getFileUrl: protectedProcedure
    .input(z.object({ fileId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const file = await ctx.db.query.files.findFirst({
        where: eq(files.id, input.fileId),
      });

      if (!file) {
        throw new TRPCError({ code: "NOT_FOUND", message: "File not found" });
      }

      // RBAC Check (reuse ctx.dbUser already fetched in context)
      const user = ctx.dbUser;
      let hasAccess = user.role === "Admin";

      if (!hasAccess) {
        if (file.entityType === "sale") {
          // Check if user owns or manages the sale
          const sale = await ctx.db.query.sales.findFirst({
            where: eq(sales.id, file.entityId),
          });

          if (sale) {
            if (sale.userId === ctx.dbUser.id) {
              hasAccess = true;
            } else {
              // Manager check (simplified for now: check if sale's user has this user as manager)
              const managerCheck = await ctx.db.query.userManagers.findFirst({
                where: and(
                  eq(userManagers.userId, sale.userId),
                  eq(userManagers.managerId, ctx.dbUser.id),
                ),
              });
              if (managerCheck) {
                hasAccess = true;
              }
            }
          }
        } else if (file.entityType === "replacement") {
          const replacement = await ctx.db.query.replacements.findFirst({
            where: eq(replacements.id, file.entityId),
          });
          if (replacement?.userId === ctx.dbUser.id) {
            hasAccess = true;
          }
          // Note: Add manager check for replacements if needed
        }
      }

      if (!hasAccess) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You do not have permission to view this file",
        });
      }

      const command = new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: file.key,
      });

      const url = await getSignedUrl(r2Client, command, { expiresIn: 900 }); // 15 minutes

      return {
        url,
        fileName: file.originalName,
      };
    }),

  getEntityFiles: protectedProcedure
    .input(
      z.object({
        entityType: z.enum(["sale", "replacement"]),
        entityId: z.number(),
      }),
    )
    .query(async ({ ctx, input }) => {
      return ctx.db.query.files.findMany({
        where: and(
          eq(files.entityType, input.entityType),
          eq(files.entityId, input.entityId),
        ),
        orderBy: (files, { desc }) => [desc(files.createdAt)],
      });
    }),
});
