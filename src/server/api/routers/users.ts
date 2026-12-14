import { z } from "zod";
import {
  createTRPCRouter,
  protectedProcedure,
  featureProtectedProcedure,
  publicProcedure,
} from "@/server/api/trpc";
import { TRPCError } from "@trpc/server";
import { users, userManagers, signupRequests } from "@/server/db/schema";
import { roles } from "@/server/db/schema/roles";
import { branches } from "@/server/db/schema/branches";
import { eq, or, sql, desc, like, and, ne, inArray } from "drizzle-orm";
import {
  getCachedRolePermission,
  invalidateUserContextCache,
} from "@/server/lib/config-cache";
import bcrypt from "bcryptjs";
import {
  calculateNextEmployeeCode,
  provisionEmployeeUser,
  syncUserManagers,
} from "@/server/lib/services/userService";
import { logSystemEvent } from "@/server/lib/audit-logger";
import { notifyAdmins } from "@/server/lib/monitoring";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2Client, BUCKET_NAME } from "@/server/lib/r2";
import { parseSrEmployeesFromWorkbook } from "@/server/lib/services/srEmployeeParser";
import { SAFE_USER_RELATION_COLUMNS } from "@/server/lib/user-projections";

const REQUIRED_SIGNUP_DOCS = [
  "10th marksheet",
  "12th marksheet",
  "character certificate",
  "stamp papers",
  "requirement form",
] as const;

export const usersRouter = createTRPCRouter({
  getPublicSignupOptions: publicProcedure.query(async ({ ctx }) => {
    const [activeBranches, allRoles, activeManagers] = await Promise.all([
      ctx.db.query.branches.findMany({
        where: eq(branches.isActive, true),
        columns: { id: true, name: true },
        orderBy: (b, { asc }) => [asc(b.name)],
      }),
      ctx.db.query.roles.findMany({
        where: ne(roles.name, "Developer"),
        columns: { name: true, codeSeries: true },
      }),
      ctx.db.query.users.findMany({
        where: and(
          eq(users.isActive, true),
          ne(users.role, "Developer"),
          inArray(users.role, ["Admin", "Manager", "Branch Manager"]),
        ),
        columns: {
          id: true,
          firstName: true,
          lastName: true,
          branchId: true,
        },
      }),
    ]);

    return {
      branches: activeBranches,
      roles: allRoles,
      managers: activeManagers,
    };
  }),

  checkSignupEmployeeCodeAvailable: publicProcedure
    .input(z.object({ employeeCode: z.string().min(2) }))
    .query(async ({ ctx, input }) => {
      const code = input.employeeCode.trim();
      const [existingUser, existingPending] = await Promise.all([
        ctx.db.query.users.findFirst({
          where: sql`lower(${users.employeeCode}) = lower(${code})`,
          columns: { id: true },
        }),
        ctx.db.query.signupRequests.findFirst({
          where: and(
            eq(signupRequests.status, "Pending"),
            sql`lower(${signupRequests.requestedEmployeeCode}) = lower(${code})`,
          ),
          columns: { id: true },
        }),
      ]);

      return {
        available: !existingUser && !existingPending,
        reason: existingUser
          ? "Employee Code is already assigned to an existing user."
          : existingPending
            ? "Employee Code is already reserved by a pending signup request."
            : undefined,
      };
    }),

  signup: publicProcedure
    .input(
      z.object({
        firstName: z.string().min(2),
        lastName: z.string().min(2),
        fatherName: z.string().optional(),
        email: z.string().email(),
        phone: z.string().min(6).max(32).optional(),
        employeeCode: z.string().min(2).optional(),
        password: z.string().min(6),
        joiningDate: z.coerce.date().optional(),
        dob: z.coerce.date().optional(),
        bloodGroup: z.string().min(1),
        role: z.string().min(2).max(64).default("Employee"),
        joiningRole: z.string().optional(),
        branchId: z.number(),
        managerIds: z.array(z.string().uuid()).optional().default([]),
        profilePhoto: z.string().optional(),
        documents: z
          .array(
            z.object({
              name: z.string(),
              url: z.string(),
              key: z.string(),
              mimeType: z.string().optional(),
              size: z.number().optional(),
            }),
          )
          .default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.role === "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Developer accounts cannot be created via public signup.",
        });
      }

      const providedDocs = input.documents.map((d) =>
        d.name.toLowerCase().trim(),
      );
      const hasAllDocs = REQUIRED_SIGNUP_DOCS.every((reqDoc) =>
        providedDocs.includes(reqDoc),
      );
      if (!hasAllDocs) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Please upload all 5 required onboarding documents.",
        });
      }

      const normalizedEmail = input.email.trim();
      const trimmedCode = input.employeeCode?.trim() || null;

      // Check duplicates against BOTH active users and existing Pending signup requests
      const existingUser = await ctx.db.query.users.findFirst({
        where: trimmedCode
          ? or(
              sql`lower(${users.email}) = lower(${normalizedEmail})`,
              sql`lower(${users.employeeCode}) = lower(${trimmedCode})`,
            )
          : sql`lower(${users.email}) = lower(${normalizedEmail})`,
        columns: { id: true },
      });

      if (existingUser) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "User with this email or employee code already exists",
        });
      }

      const existingPending = await ctx.db.query.signupRequests.findFirst({
        where: and(
          eq(signupRequests.status, "Pending"),
          trimmedCode
            ? or(
                sql`lower(${signupRequests.email}) = lower(${normalizedEmail})`,
                sql`lower(${signupRequests.requestedEmployeeCode}) = lower(${trimmedCode})`,
              )
            : sql`lower(${signupRequests.email}) = lower(${normalizedEmail})`,
        ),
        columns: { id: true },
      });

      if (existingPending) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "A signup request with this email or employee code is already pending Admin approval.",
        });
      }

      const passwordHash = await bcrypt.hash(input.password, 10);

      const [createdRequest] = await ctx.db
        .insert(signupRequests)
        .values({
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          fatherName: input.fatherName?.trim() || null,
          email: normalizedEmail,
          phone: input.phone?.trim() || null,
          passwordHash,
          requestedRole: input.role,
          joiningRole: input.joiningRole ?? input.role,
          joiningDate: input.joiningDate ?? new Date(),
          ...(input.dob
            ? { dob: input.dob.toISOString().split("T")[0] }
            : {}),
          bloodGroup: input.bloodGroup,
          branchId: input.branchId,
          managerIds: input.managerIds ?? [],
          requestedEmployeeCode: trimmedCode,
          profilePhoto: input.profilePhoto || null,
          documents: input.documents,
          status: "Pending",
        })
        .returning({ id: signupRequests.id });

      await notifyAdmins(
        "New Employee Signup Request",
        `${input.firstName} ${input.lastName} (${normalizedEmail}) submitted a signup request for approval.`,
      ).catch(() => null);

      await logSystemEvent({
        eventType: "SIGNUP_REQUEST",
        action: "Employee Signup Submitted for Approval",
        status: "INFO",
        userName: `${input.firstName} ${input.lastName}`,
        userEmail: normalizedEmail,
        userRole: input.role,
        employeeCode: trimmedCode ?? undefined,
        details: "Pending Admin approval in User Management",
      }).catch(() => null);

      return {
        success: true,
        pendingApproval: true,
        requestId: createdRequest?.id,
      };
    }),

  
  getUserById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const user = await ctx.db.query.users.findFirst({
        where: eq(users.id, input.id),
        columns: SAFE_USER_RELATION_COLUMNS,
        with: {
          branch: true,
          managers: {
            with: { manager: { columns: SAFE_USER_RELATION_COLUMNS } },
          },
          teamMembers: {
            with: { user: { columns: SAFE_USER_RELATION_COLUMNS } },
          },
        },
      });
      if (!user) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }
      if (user.role === "Developer") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Developer profiles cannot be managed here" });
      }
      
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { userDocuments } = require("@/server/db/schema/userDocuments");
      const docs = await ctx.db.select().from(userDocuments).where(eq(userDocuments.userId, user.id));

      return { ...user, documents: docs, activeSessions: [] };
    }),

  updateUserPassword: protectedProcedure
    .input(z.object({ userId: z.string(), newPassword: z.string().min(6) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can change user passwords" });
      }
      const hashedPassword = await bcrypt.hash(input.newPassword, 10);
      await ctx.db.update(users).set({ password: hashedPassword }).where(eq(users.id, input.userId));
      await invalidateUserContextCache(input.userId);
      return { success: true };
    }),

  
  updateUserProfilePhoto: protectedProcedure
    .input(z.object({ userId: z.string(), profilePhoto: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(users).set({ profilePhoto: input.profilePhoto }).where(eq(users.id, input.userId));
      await invalidateUserContextCache(input.userId);
      return { success: true };
    }),

  addUserDocument: protectedProcedure
    .input(z.object({
      userId: z.string(),
      name: z.string(),
      url: z.string(),
      key: z.string(),
      mimeType: z.string().optional(),
      size: z.number().optional()
    }))
    .mutation(async ({ ctx, input }) => {
      const { userDocuments } = require("@/server/db/schema/userDocuments");
      await ctx.db.insert(userDocuments).values(input);
      return { success: true };
    }),

  renameUserDocument: protectedProcedure
    .input(z.object({ id: z.number(), name: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { userDocuments } = require("@/server/db/schema/userDocuments");
      await ctx.db.update(userDocuments).set({ name: input.name }).where(eq(userDocuments.id, input.id));
      return { success: true };
    }),

  deleteUserDocument: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const { userDocuments } = require("@/server/db/schema/userDocuments");
      await ctx.db.delete(userDocuments).where(eq(userDocuments.id, input.id));
      return { success: true };
    }),

  getPublicBranches: publicProcedure.query(async ({ ctx }) => {
    return ctx.db.query.branches.findMany();
  }),

  getUsersForDropdown: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.query.users.findMany({
      columns: {
        id: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        role: true,
      },
      where: and(eq(users.isActive, true), ne(users.role, "Developer")),
    });
  }),

  getMe: protectedProcedure.query(async ({ ctx }) => {
    // ctx.dbUser is already fetched in context without password; only fetch manager links
    const managerLinks = await ctx.db.query.userManagers.findMany({
      where: eq(userManagers.userId, ctx.dbUser.id),
      with: {
        manager: {
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            employeeCode: true,
            role: true,
          },
        },
      },
    });

    return {
      ...ctx.dbUser,
      managers: managerLinks,
      permissions: {
        isManager:
          ctx.dbUser.role === "Manager" ||
          ctx.dbUser.role === "Admin" ||
          ctx.dbUser.role === "Developer",
        isAdmin:
          ctx.dbUser.role === "Admin" || ctx.dbUser.role === "Developer",
      },
      disabledFeaturesGlobal: ctx.settings.disabledFeaturesGlobal ?? [],
    };
  }),

  updatePassword: protectedProcedure
    .input(
      z.object({
        currentPassword: z.string(),
        newPassword: z.string().min(6),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = await ctx.db.query.users.findFirst({
        where: eq(users.id, ctx.dbUser.id),
      });

      if (!user?.password) {
        throw new Error("User not found or password not set");
      }

      const isValid = await bcrypt.compare(
        input.currentPassword,
        user.password,
      );
      if (!isValid) {
        throw new Error("Invalid current password");
      }

      const hashedPassword = await bcrypt.hash(input.newPassword, 10);
      await ctx.db
        .update(users)
        .set({ password: hashedPassword })
        .where(eq(users.id, ctx.dbUser.id));

      await invalidateUserContextCache(ctx.dbUser.id);

      return { success: true };
    }),


  getNextEmployeeCode: protectedProcedure
    .input(z.object({ role: z.string() }))
    .query(async ({ ctx, input }) => {
      const roleData = await ctx.db.query.roles.findFirst({
        where: eq(roles.name, input.role),
      });
      const series = roleData?.codeSeries?.trim();
      if (!series) return "EMP-0001 (Auto Generated)";

      const latestUsers = await ctx.db.query.users.findMany({
        columns: { employeeCode: true },
        limit: 200,
      });

      return calculateNextEmployeeCode(
        series,
        latestUsers.map((u) => u.employeeCode).filter(Boolean) as string[],
      );
    }),

  previewNextEmployeeCode: protectedProcedure
    .input(z.object({ series: z.string() }))
    .query(async ({ ctx, input }) => {
      const series = input.series.trim();
      if (!series) return "";

      const latestUsers = await ctx.db.query.users.findMany({
        columns: { employeeCode: true },
        limit: 200,
      });

      return calculateNextEmployeeCode(
        series,
        latestUsers.map((u) => u.employeeCode).filter(Boolean) as string[],
      );
    }),

  checkEmployeeCodeAvailable: protectedProcedure
    .input(z.object({ employeeCode: z.string() }))
    .query(async ({ ctx, input }) => {
      const trimmed = input.employeeCode.trim();
      if (!trimmed) {
        return { available: false, message: "Employee code cannot be empty" };
      }
      if (trimmed.length < 2) {
        return { available: false, message: "Employee code must be at least 2 characters" };
      }

      const existing = await ctx.db.query.users.findFirst({
        where: sql`lower(${users.employeeCode}) = lower(${trimmed})`,
        columns: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          role: true,
        },
      });

      if (existing) {
        return {
          available: false,
          conflictWith: `${existing.firstName} ${existing.lastName} (${existing.role})`,
          message: `E-Code "${existing.employeeCode}" is already in use by ${existing.firstName} ${existing.lastName} (${existing.role})`,
        };
      }

      return {
        available: true,
        message: `E-Code "${trimmed}" is available`,
      };
    }),

  createUser: protectedProcedure
    .input(
      z.object({
        firstName: z.string(),
        lastName: z.string(),
        email: z.string().email(),
        phone: z.string().min(6).max(32).optional(),
        employeeCode: z.string().optional(),
        fatherName: z.string().optional(),
        joiningDate: z.date().optional(),
        dob: z.date().optional(),
        bloodGroup: z.string().optional().default("O+"),
        joiningRole: z.string().optional(),
                password: z.string().min(6),
        profilePhoto: z.string().optional(),
        documents: z
          .array(
            z.object({
              name: z.string(),
              url: z.string(),
              key: z.string(),
              mimeType: z.string().optional(),
              size: z.number().optional(),
            }),
          )
          .optional()
          .default([]),
        promotionDate: z.date().optional(),
        role: z.string().min(2).max(64),
        branchId: z.number(),
        managerIds: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can create users",
        });
      }

      if (input.role === "Developer" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only developers can assign the Developer role",
        });
      }

      // Check if user's role has permission to add employee without documents (Redis cached)
      const canBypassDocs =
        ctx.dbUser.role === "Developer" ||
        ctx.dbUser.role === "Admin" ||
        (await getCachedRolePermission(
          ctx.db,
          ctx.dbUser.role,
          "add-employee-without-docs",
        ));

      if (!canBypassDocs) {
        const required = [
          "10th marksheet",
          "12th marksheet",
          "character certificate",
          "stamp papers",
          "requirement form",
        ];
        const provided = (input.documents ?? []).map((d) =>
          d.name.toLowerCase().trim(),
        );
        const hasAllDocs = required.every((r) => provided.includes(r));
        if (!hasAllDocs) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "All 5 required documents must be uploaded. To add an employee without documents, enable 'Add Employee Without Documents' in Feature Access management.",
          });
        }
      }

      const hashedPassword = await bcrypt.hash(input.password, 10);

      const { newUser, finalEmployeeCode } = await provisionEmployeeUser(ctx.db, {
        firstName: input.firstName,
        lastName: input.lastName,
        fatherName: input.fatherName,
        email: input.email,
        passwordHash: hashedPassword,
        role: input.role,
        joiningRole: input.joiningRole,
        joiningDate: input.joiningDate,
        dob: input.dob,
        bloodGroup: input.bloodGroup,
        branchId: input.branchId,
        managerIds: input.managerIds,
        employeeCode: input.employeeCode,
        phone: input.phone,
        profilePhoto: input.profilePhoto,
        documents: input.documents,
        maxUsers: ctx.settings.maxUsers,
      });

      // Dispatch onboarding Email & SMS
      const {
        sendEmailAlert,
        sendSMSAlert,
        buildOnboardingSmsMessage,
      } = await import("@/server/lib/communication");
      const appStoreLink = "https://apps.apple.com/app/virat-crm";
      const playStoreLink = "https://play.google.com/store/apps/details?id=com.virat.crm";
      const webPortalLink = "https://crm.viratbioplaantec.com";
      
      const emailContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
          <h2 style="color: #2563eb;">Welcome to Virat CRM!</h2>
          <p>Hi ${input.firstName},</p>
          <p>Your account has been successfully created. Here are your details:</p>
          <div style="background: #f3f4f6; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 4px 0;"><strong>Employee Code (E-Code):</strong> ${finalEmployeeCode}</p>
            <p style="margin: 4px 0;"><strong>Temporary Password:</strong> ${input.password}</p>
          </div>
          <p>Please log in using the links below:</p>
          <ul style="line-height: 1.6;">
            <li><a href="${webPortalLink}">Web Portal</a></li>
            <li><a href="${appStoreLink}">Download for iOS</a></li>
            <li><a href="${playStoreLink}">Download for Android</a></li>
          </ul>
          <p style="margin-top: 24px; font-size: 12px; color: #666;">This is an automated message. Please do not reply.</p>
        </div>
      `;

      try {
        await sendEmailAlert({
          to: input.email,
          subject: "Welcome to Virat CRM - Your Login Credentials",
          html: emailContent
        });

        if (input.phone?.trim()) {
          const smsBody = buildOnboardingSmsMessage({
            firstName: input.firstName,
            employeeCode: finalEmployeeCode,
            role: input.role,
            playStoreUrl: playStoreLink,
            webPortalUrl: webPortalLink,
          });
          await sendSMSAlert({
            to: input.phone.trim(),
            body: smsBody,
          });
        }
      } catch (err) {
        console.error("Failed to send onboarding notifications", err);
      }

      return newUser;
    }),

  getPendingSignups: protectedProcedure
    .input(
      z
        .object({
          status: z.enum(["Pending", "Approved", "Rejected", "All"]).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const targetStatus = input?.status ?? "Pending";
      const rows = await ctx.db.query.signupRequests.findMany({
        where:
          targetStatus === "All"
            ? undefined
            : eq(signupRequests.status, targetStatus),
        with: { branch: true },
        orderBy: [desc(signupRequests.createdAt)],
      });

      const allManagerIds = Array.from(
        new Set(rows.flatMap((r) => r.managerIds ?? [])),
      );
      const managerRows =
        allManagerIds.length > 0
          ? await ctx.db.query.users.findMany({
              where: inArray(users.id, allManagerIds),
              columns: { id: true, firstName: true, lastName: true },
            })
          : [];
      const managerNameMap = new Map(
        managerRows.map((m) => [m.id, `${m.firstName} ${m.lastName}`]),
      );

      return Promise.all(
        rows.map(async (r) => {
          const signedDocs = await Promise.all(
            (r.documents ?? []).map(async (doc) => {
              if (!doc.key) return doc;
              try {
                const signedUrl = await getSignedUrl(
                  r2Client,
                  new GetObjectCommand({ Bucket: BUCKET_NAME, Key: doc.key }),
                  { expiresIn: 3600 },
                );
                return { ...doc, url: signedUrl };
              } catch {
                return doc;
              }
            }),
          );

          return {
            id: r.id,
            firstName: r.firstName,
            lastName: r.lastName,
            fatherName: r.fatherName,
            email: r.email,
            requestedRole: r.requestedRole,
            joiningRole: r.joiningRole,
            joiningDate: r.joiningDate,
            dob: r.dob,
            bloodGroup: r.bloodGroup,
            branchId: r.branchId,
            branchName: r.branch?.name ?? "Unknown",
            managerIds: r.managerIds ?? [],
            managerNames: (r.managerIds ?? []).map(
              (id) => managerNameMap.get(id) ?? id,
            ),
            requestedEmployeeCode: r.requestedEmployeeCode,
            profilePhoto: r.profilePhoto,
            documents: signedDocs,
            status: r.status,
            rejectionReason: r.rejectionReason,
            createdAt: r.createdAt,
            reviewedAt: r.reviewedAt,
          };
        }),
      );
    }),

  approveSignupRequest: protectedProcedure
    .input(
      z.object({
        requestId: z.string().uuid(),
        role: z.string().min(2).max(64).optional(),
        branchId: z.number().optional(),
        managerIds: z.array(z.string().uuid()).optional(),
        employeeCode: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can approve signup requests.",
        });
      }

      const targetRole = input.role;
      if (targetRole === "Developer" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only developers can assign the Developer role.",
        });
      }

      const result = await ctx.db.transaction(async (tx) => {
        const [lockedReq] = await tx
          .update(signupRequests)
          .set({
            status: "Approved",
            reviewedById: ctx.dbUser.id,
            reviewedAt: new Date(),
          })
          .where(
            and(
              eq(signupRequests.id, input.requestId),
              eq(signupRequests.status, "Pending"),
            ),
          )
          .returning();

        if (!lockedReq) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Signup request not found or already processed.",
          });
        }

        const effectiveRole = targetRole ?? lockedReq.requestedRole;
        if (effectiveRole === "Developer" && ctx.dbUser.role !== "Developer") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only developers can assign the Developer role.",
          });
        }

        const { newUser, finalEmployeeCode } = await provisionEmployeeUser(tx, {
          firstName: lockedReq.firstName,
          lastName: lockedReq.lastName,
          fatherName: lockedReq.fatherName,
          email: lockedReq.email,
          passwordHash: lockedReq.passwordHash,
          role: effectiveRole,
          joiningRole: lockedReq.joiningRole ?? effectiveRole,
          joiningDate: lockedReq.joiningDate,
          dob: lockedReq.dob,
          bloodGroup: lockedReq.bloodGroup,
          branchId: input.branchId ?? lockedReq.branchId,
          managerIds: input.managerIds ?? lockedReq.managerIds ?? [],
          employeeCode: input.employeeCode ?? lockedReq.requestedEmployeeCode,
          phone: lockedReq.phone,
          profilePhoto: lockedReq.profilePhoto,
          documents: lockedReq.documents ?? [],
          maxUsers: ctx.settings.maxUsers,
        });

        await tx
          .update(signupRequests)
          .set({ createdUserId: newUser.id })
          .where(eq(signupRequests.id, lockedReq.id));

        return { lockedReq, newUser, finalEmployeeCode };
      });

      await logSystemEvent({
        eventType: "USER_MANAGEMENT",
        action: "Employee Signup Approved",
        status: "SUCCESS",
        userId: ctx.dbUser.id,
        userName: `${ctx.dbUser.firstName} ${ctx.dbUser.lastName}`,
        userEmail: ctx.dbUser.email,
        userRole: ctx.dbUser.role,
        employeeCode: result.finalEmployeeCode,
        details: `Approved signup for ${result.newUser.firstName} ${result.newUser.lastName} (${result.newUser.email})`,
        metadata: {
          requestId: result.lockedReq.id,
          createdUserId: result.newUser.id,
        },
      }).catch(() => null);

      const {
        sendEmailAlert,
        sendSMSAlert,
        buildOnboardingSmsMessage,
      } = await import("@/server/lib/communication");
      await sendEmailAlert({
        to: result.newUser.email,
        subject: "Virat CRM - Your Account Has Been Approved",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
            <h2 style="color: #16a34a;">Account Approved!</h2>
            <p>Hi ${result.newUser.firstName},</p>
            <p>Your registration request has been approved by an administrator.</p>
            <div style="background: #f3f4f6; padding: 16px; border-radius: 8px; margin: 16px 0;">
              <p style="margin: 4px 0;"><strong>Employee Code (E-Code):</strong> ${result.finalEmployeeCode}</p>
              <p style="margin: 4px 0;"><strong>Password:</strong> Use the password you created during signup.</p>
            </div>
            <p><a href="https://crm.viratbioplaantec.com/login">Sign in to Virat CRM</a></p>
          </div>
        `,
      }).catch(() => null);
      if (result.lockedReq.phone?.trim()) {
        await sendSMSAlert({
          to: result.lockedReq.phone.trim(),
          body: buildOnboardingSmsMessage({
            firstName: result.newUser.firstName,
            employeeCode: result.finalEmployeeCode,
            role: result.newUser.role,
          }),
        }).catch(() => null);
      }

      return {
        success: true,
        user: result.newUser,
        employeeCode: result.finalEmployeeCode,
      };
    }),

  rejectSignupRequest: protectedProcedure
    .input(
      z.object({
        requestId: z.string().uuid(),
        reason: z.string().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can reject signup requests.",
        });
      }

      const [updated] = await ctx.db
        .update(signupRequests)
        .set({
          status: "Rejected",
          rejectionReason: input.reason?.trim() || "Rejected by administrator",
          reviewedById: ctx.dbUser.id,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(signupRequests.id, input.requestId),
            eq(signupRequests.status, "Pending"),
          ),
        )
        .returning();

      if (!updated) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Signup request not found or already processed.",
        });
      }

      await logSystemEvent({
        eventType: "USER_MANAGEMENT",
        action: "Employee Signup Rejected",
        status: "INFO",
        userId: ctx.dbUser.id,
        userName: `${ctx.dbUser.firstName} ${ctx.dbUser.lastName}`,
        userEmail: ctx.dbUser.email,
        userRole: ctx.dbUser.role,
        details: `Rejected signup for ${updated.firstName} ${updated.lastName} (${updated.email})`,
        metadata: { requestId: updated.id, reason: updated.rejectionReason },
      }).catch(() => null);

      return { success: true };
    }),

  getAllUsers: protectedProcedure.query(async ({ ctx }) => {
    if (
      ctx.dbUser.role !== "Admin" &&
      ctx.dbUser.role !== "Manager" &&
      ctx.dbUser.role !== "Developer"
    ) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    return ctx.db.query.users.findMany({
      where: ne(users.role, "Developer"),
      columns: {
        ...SAFE_USER_RELATION_COLUMNS,
        failedLoginAttempts: true,
        accountLockedUntil: true,
        lockoutReason: true,
      },
      with: {
        branch: true,
        managers: {
          with: { manager: { columns: SAFE_USER_RELATION_COLUMNS } },
        },
      },
    });
  }),

  toggleActiveStatus: protectedProcedure
    .input(
      z.object({
        userId: z.string(),
        isActive: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can change active status",
        });
      }

      const targetUser = await ctx.db.query.users.findFirst({
        where: eq(users.id, input.userId),
      });

      if (!targetUser) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }

      if (targetUser.role === "Developer" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Developer accounts cannot be deactivated by other roles.",
        });
      }

      // Check max users cap if activating an inactive user
      if (input.isActive && !targetUser.isActive) {
        const activeUserCountResult = await ctx.db
          .select({ count: sql<number>`count(*)` })
          .from(users)
          .where(eq(users.isActive, true));
        const activeUserCount = activeUserCountResult[0]?.count ?? 0;
        if (activeUserCount >= ctx.settings.maxUsers) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Maximum active user limit (${ctx.settings.maxUsers}) has been reached. Contact System Developer to upgrade your license.`,
          });
        }
      }

      await ctx.db
        .update(users)
        .set({ isActive: input.isActive })
        .where(eq(users.id, input.userId));

      await invalidateUserContextCache(input.userId);

      return { success: true };
    }),

  resetUserPassword: protectedProcedure
    .input(
      z.object({
        userId: z.string(),
        newPassword: z.string().min(6),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can reset employee passwords",
        });
      }

      const targetUser = await ctx.db.query.users.findFirst({
        where: eq(users.id, input.userId),
      });

      if (!targetUser) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }

      if (targetUser.role === "Developer" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Developer passwords cannot be reset by other roles.",
        });
      }

      const hashedPassword = await bcrypt.hash(input.newPassword, 10);
      await ctx.db
        .update(users)
        .set({
          password: hashedPassword,
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          lockoutReason: null,
        })
        .where(eq(users.id, input.userId));

      await invalidateUserContextCache(input.userId);

      return { success: true };
    }),

  unlockAccount: protectedProcedure
    .input(z.object({ userId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can unlock accounts",
        });
      }

      const targetUser = await ctx.db.query.users.findFirst({
        where: eq(users.id, input.userId),
      });

      if (!targetUser) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }

      await ctx.db
        .update(users)
        .set({
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          lockoutReason: null,
        })
        .where(eq(users.id, input.userId));

      await invalidateUserContextCache(input.userId);

      await logSystemEvent({
        eventType: "DEVELOPER_ACTION",
        action: "User Account Unlocked",
        status: "INFO",
        userId: ctx.dbUser.id,
        userName: `${ctx.dbUser.firstName} ${ctx.dbUser.lastName}`,
        userEmail: ctx.dbUser.email,
        userRole: ctx.dbUser.role,
        details: `Account unlocked for ${targetUser.firstName} ${targetUser.lastName} (${targetUser.employeeCode}). Failed attempts counter reset.`,
        metadata: {
          targetUserId: targetUser.id,
          targetEmployeeCode: targetUser.employeeCode,
        },
      });

      return { success: true };
    }),

  updateUser: protectedProcedure
    .input(
      z.object({
        userId: z.string(),
        firstName: z.string().min(2),
        lastName: z.string().min(2),
        email: z.string().email(),
        employeeCode: z.string().min(3).optional(),
        fatherName: z.string().optional(),
        joiningDate: z.date().optional(),
        dob: z.date().optional(),
        bloodGroup: z.string().optional().default("O+"),
        joiningRole: z.string().optional(),
        promotionDate: z.date().optional(),
        role: z.string().min(2).max(64),
        branchId: z.number().nullable().optional(),
        managerIds: z.array(z.string()).optional(),
        profilePhoto: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only admins or developers can edit user details",
        });
      }

      const targetUser = await ctx.db.query.users.findFirst({
        where: eq(users.id, input.userId),
      });

      if (targetUser?.role === "Developer") throw new TRPCError({ code: "FORBIDDEN", message: "Cannot modify Developer profiles" });

      if (!targetUser) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }

      if (targetUser.role === "Developer" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Developer details can only be modified by the Developer.",
        });
      }

      if (input.role === "Developer" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only developers can assign the Developer role",
        });
      }

      if (input.managerIds && input.managerIds.includes(input.userId)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An employee cannot be their own manager",
        });
      }

      // Check if another user already uses this email or employee code
      const existingUser = await ctx.db.query.users.findFirst({
        where: or(
          eq(users.email, input.email),
          eq(users.employeeCode, input.employeeCode || ""),
        ),
      });

      if (existingUser && existingUser.id !== input.userId) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Another employee with this email or employee code already exists",
        });
      }

      const { userId, managerIds, ...updateData } = input;


      const updateDataFormatted = {
        ...updateData,
        ...(updateData.dob ? { dob: updateData.dob.toISOString().split('T')[0] } : {}),
        joiningDate: updateData.joiningDate ? updateData.joiningDate : undefined,
        promotionDate: updateData.promotionDate ? updateData.promotionDate : undefined,
      };
      const [updatedUser] = await ctx.db
        .update(users)
        .set(updateDataFormatted as any)
        .where(eq(users.id, userId))
        .returning();

      if (managerIds !== undefined) {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { userManagers } = require("@/server/db/schema/users");

        // Remove existing managers
        await ctx.db
          .delete(userManagers)
          .where(eq(userManagers.userId, userId));

        // Add new managers
        if (managerIds.length > 0) {
          await ctx.db.insert(userManagers).values(
            managerIds.map((managerId) => ({
              userId,
              managerId,
            })),
          );
        }
      }

      await invalidateUserContextCache(userId);

      return updatedUser;
    }),


  promoteEmployee: protectedProcedure
    .input(
      z.object({
        userId: z.string(),
        newRole: z.string(),
        promotionDate: z.date(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can promote employees" });
      }

      const targetUser = await ctx.db.query.users.findFirst({
        where: eq(users.id, input.userId),
      });

      if (!targetUser) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });

      const roleData = await ctx.db.query.roles.findFirst({
        where: eq(roles.name, input.newRole)
      });
      
      let finalEmployeeCode = targetUser.employeeCode;
      const series = roleData?.codeSeries;
      if (series) {
        const latestUsers = await ctx.db.query.users.findMany({
          where: like(users.employeeCode, `${series}%`),
          orderBy: [desc(users.employeeCode)],
          limit: 100
        });
        
        let maxNum = 0;
        for (const u of latestUsers) {
          const numPart = u.employeeCode.replace(series, '');
          const parsed = parseInt(numPart, 10);
          if (!isNaN(parsed) && parsed > maxNum) {
            maxNum = parsed;
          }
        }
        finalEmployeeCode = `${series}${(maxNum + 1).toString().padStart(4, '0')}`;
      }

      const res = await ctx.db.update(users)
        .set({
          role: input.newRole,
          employeeCode: finalEmployeeCode,
          promotionDate: input.promotionDate
        })
        .where(eq(users.id, input.userId));

      await invalidateUserContextCache(input.userId);
      return res;
    }),

  getOrgTree: featureProtectedProcedure("org-chart").query(async ({ ctx }) => {
    // Fetch all active users with their managers (strict non-secret columns only)
    const allUsers = await ctx.db.query.users.findMany({
      where: eq(users.isActive, true),
      columns: {
        id: true,
        firstName: true,
        lastName: true,
        role: true,
        employeeCode: true,
      },
      with: {
        managers: {
          columns: {
            managerId: true,
          },
        },
      },
    });

    const isAdmin = ctx.dbUser.role === "Admin";
    const isManager = ctx.dbUser.role === "Manager";

    // Map by ID for easy access
    interface OrgNode {
      id: string;
      firstName: string | null;
      lastName: string | null;
      name: string;
      role: string | null;
      employeeCode: string | null;
      managerIds: string[];
      children: OrgNode[];
    }

    const userMap = new Map<string, OrgNode>();
    allUsers.forEach((u) => {
      userMap.set(u.id, {
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        name: `${u.firstName} ${u.lastName}`,
        role: u.role,
        employeeCode: u.employeeCode,
        managerIds: u.managers.map((m: any) => m.managerId),
        children: [],
      });
    });

    const roots: OrgNode[] = [];

    // Build the tree (a user can be pushed to multiple managers' children)
    allUsers.forEach((u) => {
      const node = userMap.get(u.id);
      if (!node) return;

      const mIds = node.managerIds;
      if (mIds.length > 0) {
        let hasValidManager = false;
        mIds.forEach((mId) => {
          if (userMap.has(mId)) {
            userMap.get(mId)?.children.push(node);
            hasValidManager = true;
          }
        });
        if (!hasValidManager) {
          roots.push(node);
        }
      } else {
        roots.push(node);
      }
    });

    if (isAdmin) return roots;

    // If Manager, find the node for current user and return its subtree
    if (isManager) {
      const myNode = userMap.get(ctx.dbUser.id);
      return myNode ? [myNode] : [];
    }

    return [];
  }),

  bulkImportSrEmployees: protectedProcedure
    .input(
      z.object({
        fileBase64: z.string().min(10),
        branchId: z.number(),
        defaultPassword: z.string().min(4).default("EMP001"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (
        ctx.dbUser.role !== "Admin" &&
        ctx.dbUser.role !== "Developer"
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins or Developers can bulk import employees.",
        });
      }

      const buffer = Buffer.from(input.fileBase64, "base64");
      const { employees, skippedBlankECodeCount } =
        await parseSrEmployeesFromWorkbook(buffer);

      if (employees.length === 0) {
        return {
          parsed: 0,
          skippedBlankECodeCount,
          created: 0,
          skippedExisting: 0,
          managersLinked: 0,
        };
      }

      const passwordHash = await bcrypt.hash(input.defaultPassword, 10);

      return ctx.db.transaction(async (tx) => {
        const [existingUsers, existingManagerLinks] = await Promise.all([
          tx.query.users.findMany({
            columns: { id: true, employeeCode: true },
          }),
          tx.query.userManagers.findMany({
            columns: { userId: true, managerId: true },
          }),
        ]);
        const idByCode = new Map<string, string>();
        for (const u of existingUsers) {
          if (u.employeeCode) {
            idByCode.set(u.employeeCode.trim().toLowerCase(), u.id);
          }
        }

        const toInsert: Array<{
          firstName: string;
          lastName: string;
          email: string;
          employeeCode: string;
          password: string;
          role: string;
          joiningRole: string | null;
          joiningDate: Date | null;
          branchId: number;
          isActive: boolean;
        }> = [];
        let skippedExisting = 0;

        for (const emp of employees) {
          const key = emp.employeeCode.trim().toLowerCase();
          if (idByCode.has(key)) {
            skippedExisting++;
            continue;
          }
          // Reserve code in map to guard against duplicate codes within the same file
          idByCode.set(key, "");
          toInsert.push({
            firstName: emp.firstName,
            lastName: emp.lastName,
            email: `emp-${emp.employeeCode.toLowerCase()}@viratbio.local`,
            employeeCode: emp.employeeCode,
            password: passwordHash,
            role: emp.role,
            joiningRole: emp.joiningRole,
            joiningDate: emp.joiningDate,
            branchId: input.branchId,
            isActive: true,
          });
        }

        let created = 0;
        if (toInsert.length > 0) {
          const insertedUsers = await tx
            .insert(users)
            .values(toInsert)
            .onConflictDoNothing()
            .returning({ id: users.id, employeeCode: users.employeeCode });
          created = insertedUsers.length;
          skippedExisting += toInsert.length - insertedUsers.length;
          for (const inserted of insertedUsers) {
            if (inserted.employeeCode) {
              idByCode.set(inserted.employeeCode.trim().toLowerCase(), inserted.id);
            }
          }
        }

        const existingLinkSet = new Set(
          existingManagerLinks.map((l) => `${l.userId}|${l.managerId}`),
        );
        const managerLinksToInsert: Array<{ userId: string; managerId: string }> = [];

        for (const emp of employees) {
          if (!emp.managerEmployeeCode) continue;
          const userId = idByCode.get(emp.employeeCode.trim().toLowerCase());
          const managerId = idByCode.get(
            emp.managerEmployeeCode.trim().toLowerCase(),
          );
          if (!userId || !managerId || userId === managerId) continue;
          const linkKey = `${userId}|${managerId}`;
          if (!existingLinkSet.has(linkKey)) {
            existingLinkSet.add(linkKey);
            managerLinksToInsert.push({ userId, managerId });
          }
        }

        if (managerLinksToInsert.length > 0) {
          await tx
            .insert(userManagers)
            .values(managerLinksToInsert)
            .onConflictDoNothing();
        }

        return {
          parsed: employees.length,
          skippedBlankECodeCount,
          created,
          skippedExisting,
          managersLinked: managerLinksToInsert.length,
        };
      });
    }),
});
