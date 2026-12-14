import { z } from "zod";
import {
  createTRPCRouter,
  featureProtectedProcedure,
  featureManagerProcedure,
  enforceBranchIsolation,
} from "@/server/api/trpc";
import { customers, sales } from "@/server/db/schema";
import { eq, and, sql, desc, or, type SQL } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { SAFE_USER_COMPACT_COLUMNS } from "@/server/lib/user-projections";

export const crmRouter = createTRPCRouter({
  getBranchCustomers: featureProtectedProcedure("crm")
    .meta({
      openapi: {
        method: "GET",
        path: "/crm/customers",
        summary: "Get branch customers",
        tags: ["CRM"],
      },
    })
    .input(
      z
        .object({
          search: z.string().optional(),
        })
        .optional(),
    )
    .output(
      z.array(
        z
          .object({
            id: z.string().uuid(),
            name: z.string(),
            fatherName: z.string().nullable().optional(),
            landlineNo: z.string().nullable().optional(),
            marriageDate: z.any().nullable().optional(),
            mobile: z.string(),
            village: z.string(),
            district: z.string(),
            state: z.string(),
            status: z.enum(["Draft", "Approved"]),
            totalPending: z.number(),
            dob: z.any(),
            pincode: z.string(),
            address: z.string(),
            branchId: z.number(),
            createdBy: z.string().uuid(),
            createdAt: z.any(),
            updatedAt: z.any(),
            creator: z
              .object({
                firstName: z.string().nullable().optional(),
                lastName: z.string().nullable().optional(),
              })
              .passthrough()
              .optional()
              .nullable(),
          })
          .passthrough(),
      ),
    )
    .query(async ({ ctx, input }) => {
      const { db, dbUser } = ctx;

      const filters: SQL[] = [];

      // Branch isolation: Employees and Managers only see their branch
      if (dbUser.role !== "Admin" && dbUser.role !== "Developer") {
        const assignedBranchId = enforceBranchIsolation(ctx);
        filters.push(eq(customers.branchId, assignedBranchId!));
      }

      if (input?.search) {
        filters.push(
          or(
            sql`LOWER(${customers.name}) LIKE ${`%${input.search.toLowerCase()}%`}`,
            sql`${customers.mobile} LIKE ${`%${input.search}%`}`,
          )!,
        );
      }

      const results = await db.query.customers.findMany({
        where: filters.length > 0 ? and(...filters) : undefined,
        with: {
          creator: {
            columns: {
              firstName: true,
              lastName: true,
            },
          },
        },
        orderBy: [desc(customers.createdAt)],
        limit: 500,
      });

      // Calculate Total Pending for all customers in ONE SQL GROUP BY query (eliminates N+1)
      if (results.length === 0) {
        return [];
      }

      const customerIds = results.map((c) => c.id);
      const balanceRows = await db
        .select({
          customerId: sales.customerId,
          totalPending: sql<string>`COALESCE(SUM(${sales.balanceAmount}), 0)`,
        })
        .from(sales)
        .where(
          sql`${sales.customerId} IN (${sql.join(
            customerIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        )
        .groupBy(sales.customerId);

      const balanceMap = new Map<string, number>();
      for (const row of balanceRows) {
        if (row.customerId) {
          balanceMap.set(row.customerId, Number(row.totalPending ?? 0));
        }
      }

      return results.map((customer) => ({
        ...customer,
        totalPending: balanceMap.get(customer.id) ?? 0,
      }));
    }),

  getCustomerById: featureProtectedProcedure("crm")
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const { db } = ctx;

      const customer = await db.query.customers.findFirst({
        where: eq(customers.id, input.id),
        with: {
          branch: true,
          creator: { columns: SAFE_USER_COMPACT_COLUMNS },
        },
      });

      if (!customer) throw new TRPCError({ code: "NOT_FOUND" });

      // Enforce branch isolation
      enforceBranchIsolation(ctx, customer.branchId);

      // Get Order History Summary
      const orders = await db.query.sales.findMany({
        where: eq(sales.customerId, customer.id),
        orderBy: [desc(sales.createdAt)],
        limit: 200,
      });

      const totalPending = orders.reduce(
        (acc, curr) => acc + Number(curr.balanceAmount),
        0,
      );

      return {
        ...customer,
        orders,
        totalPending,
      };
    }),

  createCustomer: featureManagerProcedure("crm")
    .meta({
      openapi: {
        method: "POST",
        path: "/crm/customers",
        summary: "Create approved customer (Manager Only)",
        tags: ["CRM"],
      },
    })
    .input(
      z.object({
        name: z.string().optional(),
        firstName: z.string().optional(),
        middleName: z.string().optional(),
        lastName: z.string().optional(),
        fatherName: z.string().optional(),
        mobile: z.string().min(10),
        landlineNo: z.string().optional(),
        dob: z.date().optional(),
        marriageDate: z.date().optional(),
        pincode: z.string().length(6),
        village: z.string(),
        district: z.string(),
        state: z.string(),
        address: z.string(),
        branchId: z.number().optional(),
      }),
    )
    .output(z.any())
    .mutation(async ({ ctx, input }) => {
      const { db, dbUser } = ctx;
      if (!dbUser) throw new TRPCError({ code: "UNAUTHORIZED" });

      const targetBranchId = enforceBranchIsolation(
        ctx,
        input.branchId ?? undefined,
      );
      if (targetBranchId === undefined) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Branch selection is required for this action.",
        });
      }

      const { branchId: _branchId, name, firstName, middleName, lastName, fatherName, ...rest } = input;
      const fullName = name || [firstName, middleName, lastName].filter(Boolean).join(" ") || "Unknown";

      return await db
        .insert(customers)
        .values({
          ...rest,
          name: fullName,
          firstName,
          middleName,
          lastName,
          fatherName,
          branchId: targetBranchId,
          status: "Approved", // Managers/Admins create approved customers
          createdBy: dbUser.id,
        })
        .returning();
    }),

  proposeCustomer: featureProtectedProcedure("crm")
    .meta({
      openapi: {
        method: "POST",
        path: "/crm/propose",
        summary: "Propose draft customer",
        tags: ["CRM"],
      },
    })
    .input(
      z.object({
        name: z.string().optional(),
        firstName: z.string().optional(),
        middleName: z.string().optional(),
        lastName: z.string().optional(),
        fatherName: z.string().optional(),
        mobile: z.string().min(10),
        landlineNo: z.string().optional(),
        dob: z.date().optional(),
        marriageDate: z.date().optional(),
        pincode: z.string().length(6),
        village: z.string(),
        district: z.string(),
        state: z.string(),
        address: z.string(),
        branchId: z.number().optional(),
      }),
    )
    .output(z.any())
    .mutation(async ({ ctx, input }) => {
      const { db, dbUser } = ctx;
      if (!dbUser) throw new TRPCError({ code: "UNAUTHORIZED" });

      const targetBranchId = enforceBranchIsolation(
        ctx,
        input.branchId ?? undefined,
      );
      if (targetBranchId === undefined) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Branch selection is required for this action.",
        });
      }

      const { branchId: _branchId, name, firstName, middleName, lastName, fatherName, ...rest } = input;
      const fullName = name || [firstName, middleName, lastName].filter(Boolean).join(" ") || "Unknown";

      return await db
        .insert(customers)
        .values({
          ...rest,
          name: fullName,
          firstName,
          middleName,
          lastName,
          fatherName,
          branchId: targetBranchId,
          status: "Draft", // Employees create draft customers
          createdBy: dbUser.id,
        })
        .returning();
    }),

  approveCustomer: featureManagerProcedure("crm")
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const { db } = ctx;
      const targetCustomer = await db.query.customers.findFirst({
        where: eq(customers.id, input.id),
      });
      if (!targetCustomer)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found",
        });

      enforceBranchIsolation(ctx, targetCustomer.branchId);

      return await db
        .update(customers)
        .set({ status: "Approved" })
        .where(eq(customers.id, input.id))
        .returning();
    }),

  updateCustomer: featureManagerProcedure("crm")
    .input(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(2).optional(),
        mobile: z.string().min(10).optional(),
        landlineNo: z.string().optional(),
        dob: z.date().optional(),
        marriageDate: z.date().optional(),
        pincode: z.string().length(6).optional(),
        village: z.string().optional(),
        district: z.string().optional(),
        state: z.string().optional(),
        address: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db } = ctx;
      const { id, ...data } = input;

      const targetCustomer = await db.query.customers.findFirst({
        where: eq(customers.id, id),
      });
      if (!targetCustomer)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found",
        });

      enforceBranchIsolation(ctx, targetCustomer.branchId);

      return await db
        .update(customers)
        .set(data)
        .where(eq(customers.id, id))
        .returning();
    }),
});
