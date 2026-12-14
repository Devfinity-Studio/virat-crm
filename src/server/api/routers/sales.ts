import { z } from "zod";
import { env } from "@/env";
import {
  createTRPCRouter,
  featureProtectedProcedure,
  enforceBranchIsolation,
} from "@/server/api/trpc";
import {
  sales,
  saleItems,
  inventory,
  inventoryTransactions,
  saleAssignments,
  userManagers,
  products,
  users,
  branches,
} from "@/server/db/schema";
import { eq, sql, and, desc, exists, or, ilike } from "drizzle-orm";
import { SAFE_USER_RELATION_COLUMNS } from "@/server/lib/user-projections";
import { sendNotificationToUser } from "@/server/lib/push";
import { checkAndNotifyLowStock } from "@/server/lib/alerts";
import { TRPCError } from "@trpc/server";
import {
  generateNextInvoiceId,
  calculateSaleQuantities,
  calculateSaleBalance,
  decrementInventoryStock,
  restoreInventoryStock,
  resolveExplodedStockItems,
  resolveSaleItemInsert,
} from "@/server/lib/services/salesService";

const saleItemInputSchema = z.object({
  productId: z.number(),
  quantity: z.number().min(1),
  isFree: z.boolean().default(false),
  pricingTier: z.enum(["single", "disc", "bulk", "free"]).optional(),
  ptsPerQty: z.string().optional(),
  totalPts: z.string().optional(),
  offerNumber: z.string().optional(),
  rate: z.string().optional(),
  totalAmount: z.string().optional(),
  productName: z.string().optional(),
  brand: z.string().optional(),
  unit: z.string().optional(),
  hsnCode: z.string().optional(),
});

export const salesRouter = createTRPCRouter({
  getNextInvoiceId: featureProtectedProcedure("sales").query(
    async ({ ctx }) => {
      // Find latest sale with INV- format first, else any transactionNumber
      const lastInvSale = await ctx.db.query.sales.findFirst({
        where: sql`LOWER(${sales.transactionNumber}) LIKE 'inv-%'`,
        orderBy: [desc(sales.id)],
      });

      if (lastInvSale?.transactionNumber) {
        return generateNextInvoiceId(lastInvSale.transactionNumber);
      }

      const lastSale = await ctx.db.query.sales.findFirst({
        where: sql`${sales.transactionNumber} IS NOT NULL`,
        orderBy: [desc(sales.id)],
      });

      return generateNextInvoiceId(lastSale?.transactionNumber);
    },
  ),

  checkInvoiceNumber: featureProtectedProcedure("sales")
    .input(
      z.object({
        invoiceNumber: z.string(),
        excludeSaleId: z.number().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const trimmed = input.invoiceNumber.trim();
      if (!trimmed) {
        return { exists: false };
      }

      const existing = await ctx.db.query.sales.findFirst({
        where: input.excludeSaleId
          ? and(
              sql`LOWER(${sales.transactionNumber}) = LOWER(${trimmed})`,
              sql`${sales.id} != ${input.excludeSaleId}`,
            )
          : sql`LOWER(${sales.transactionNumber}) = LOWER(${trimmed})`,
        columns: { id: true, orderNumber: true, customerName: true },
      });

      return {
        exists: !!existing,
        saleId: existing?.id,
        orderNumber: existing?.orderNumber,
        customerName: existing?.customerName,
      };
    }),

  checkOrderNumber: featureProtectedProcedure("sales")
    .input(z.object({ orderNumber: z.string() }))
    .query(async ({ ctx, input }) => {
      const existing = await ctx.db.query.sales.findFirst({
        where: eq(sales.orderNumber, input.orderNumber),
        columns: { id: true },
      });
      return { exists: !!existing };
    }),

  getSaleByOrderNumber: featureProtectedProcedure("sales")
    .input(z.object({ orderNumber: z.string() }))
    .query(async ({ ctx, input }) => {
      const sale = await ctx.db.query.sales.findFirst({
        where: eq(sales.orderNumber, input.orderNumber),
        with: {
          items: {
            with: { product: true },
          },
          assignments: true,
          customer: true,
        },
      });
      return sale;
    }),

  getSaleById: featureProtectedProcedure("sales")
    .input(z.object({ saleId: z.number() }))
    .query(async ({ ctx, input }) => {
      const sale = await ctx.db.query.sales.findFirst({
        where: eq(sales.id, input.saleId),
        with: {
          items: {
            with: { product: true },
          },
          assignments: true,
          customer: true,
        },
      });
      return sale;
    }),

  createSale: featureProtectedProcedure("sales")
    .meta({
      openapi: {
        method: "POST",
        path: "/sales/create",
        summary: "Create a new sale",
        tags: ["Sales"],
      },
    })
    .input(
      z.object({
        orderNumber: z.string().min(1, "Order Number is required"),
        transactionNumber: z.string().optional(),
        cmrId: z.string().optional(),
        tmNo: z.string().optional(),
        saleType: z.string().optional(),
        oldAdvanceOrderNumber: z.string().optional(),
        registerType: z.enum(["Sale", "Advance"]).default("Sale"),
        branchId: z.number().optional(),
        pincode: z
          .string()
          .regex(/^[1-9][0-9]{5}$/, "Invalid Pincode")
          .optional(),
        addressLine1: z.string().optional(),
        landmark: z.string().optional(),
        area: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        customerName: z.string().optional(),
        customerAddress: z.string().optional(),
        customerId: z.string().optional(),
        userIds: z.array(z.string()).optional(),
        managerIds: z.array(z.string()).optional(),
        invoiceAmount: z.string().optional(),
        advancePaymentAmount: z.string().optional(),
        receivedAmount: z.string().optional(),
        tradeDiscount: z.string().optional(),
        basicInvoiceValue: z.string().optional(),
        cgst: z.string().optional(),
        sgst: z.string().optional(),
        igst: z.string().optional(),
        items: z.array(saleItemInputSchema),
      }),
    )
    .output(
      z.object({
        id: z.number(),
        orderNumber: z.string(),
        transactionNumber: z.string().nullable(),
        branchId: z.number(),
        userId: z.string(),
        mainQty: z.number(),
        freeQty: z.number(),
        totalQty: z.number(),
        invoiceAmount: z.string(),
        advancePaymentAmount: z.string().nullable().optional(),
        receivedAmount: z.string().nullable().optional(),
        balanceAmount: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.oldAdvanceOrderNumber) {
        const oldAdvance = await ctx.db.query.sales.findFirst({
          where: (sales, { eq, and }) =>
            and(
              eq(sales.orderNumber, input.oldAdvanceOrderNumber!),
              eq(sales.registerType, "Advance")
            ),
        });
        if (!oldAdvance) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid old advance order number.",
          });
        }
      }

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

      return await ctx.db.transaction(async (tx) => {
        // 1. Stock Check & Decrement (BOM-exploded for Combi Packs)
        const explodedCreateItems = await decrementInventoryStock(
          tx,
          targetBranchId,
          input.items,
        );

        // 2. Fetch Pincode Details
        let deliveryAddress = "";
        if (input.pincode) {
          try {
            const res = await fetch(
              `${env.NEXT_PUBLIC_PINCODE_API_URL}/${input.pincode}`,
              { signal: AbortSignal.timeout(3000) },
            );
            const data = (await res.json()) as {
              Status: string;
              PostOffice: { Name: string; District: string; State: string }[];
            }[];
            if (Array.isArray(data) && data[0]?.Status === "Success") {
              const postOffice = data[0].PostOffice?.[0];
              if (postOffice) {
                deliveryAddress = `${postOffice.Name}, ${postOffice.District}, ${postOffice.State}`;
              }
            }
          } catch (e) {
            console.error("Failed to fetch pincode details", e);
          }
        }

        const { mainQty, freeQty, totalQty } = calculateSaleQuantities(input.items);
        const balanceAmt = calculateSaleBalance({
          invoiceAmount: input.invoiceAmount,
          advancePaymentAmount: input.advancePaymentAmount,
          receivedAmount: input.receivedAmount,
        });

        const orderNumber = input.orderNumber;
        const transactionNumber = input.transactionNumber || null;

        const finalUserIds =
          input.userIds?.length
            ? input.userIds
            : [ctx.dbUser.id];
        const userManagersList = await tx.query.userManagers.findMany({
          where: eq(userManagers.userId, ctx.dbUser.id),
        });
        const finalManagerIds =
          input.managerIds?.length
            ? input.managerIds
            : userManagersList.map((m) => m.managerId);
        const finalStatus =
          ctx.dbUser.role === "Admin" ? "Approved" : "Pending";

        const primaryUserId = finalUserIds[0] ?? ctx.dbUser.id;
        const primaryManagerId = finalManagerIds[0] ?? null;

        // 3. Insert Sale
        let newSale;
        try {
          const [insertedSale] = await tx
            .insert(sales)
            .values({
              branchId: targetBranchId,
              userId: primaryUserId,
              managerId: primaryManagerId,
              status: finalStatus as any,
              orderNumber,
              transactionNumber,
              cmrId: input.cmrId,
              tmNo: input.tmNo,
              saleType: input.saleType,
              oldAdvanceOrderNumber: input.oldAdvanceOrderNumber,
              registerType: input.registerType,
              pincode: input.pincode,
              addressLine1: input.addressLine1,
              landmark: input.landmark,
              area: input.area,
              city: input.city,
              state: input.state,
              deliveryAddress: deliveryAddress || undefined,
              customerName: input.customerName,
              customerAddress: input.customerAddress,
              customerId: input.customerId,
              mainQty,
              freeQty,
              totalQty,
              invoiceAmount: input.invoiceAmount || "0",
              advancePaymentAmount: input.advancePaymentAmount || "0",
              receivedAmount: input.receivedAmount || "0",
              balanceAmount: balanceAmt,
              tradeDiscount: input.tradeDiscount || "0",
              basicInvoiceValue: input.basicInvoiceValue || "0",
              cgst: input.cgst || "0",
              sgst: input.sgst || "0",
              igst: input.igst || "0",
            })
            .returning();
          newSale = insertedSale;
        } catch (error: any) {
          if (
            error.code === "23505" ||
            error.message?.includes("23505") ||
            error.message?.includes("unique constraint")
          ) {
            const isInvoice = error.message?.includes("transaction_number") || error.message?.includes("transactionNumber") || error.message?.includes("invoice");
            throw new TRPCError({
              code: "CONFLICT",
              message: isInvoice ? "Invoice ID already exists. Please use a unique Invoice ID." : "Order ID already exists. Please use a unique Order ID.",
            });
          }
          throw error;
        }

        if (!newSale)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create sale",
          });

        // Insert into saleAssignments
        const assignments = [];
        for (const uid of finalUserIds) {
          assignments.push({
            saleId: newSale.id,
            userId: uid,
            role: "Employee",
          });
        }
        for (const mid of finalManagerIds) {
          assignments.push({
            saleId: newSale.id,
            userId: mid,
            role: "Manager",
          });
        }
        if (assignments.length > 0) {
          const uniqueAssignments = Array.from(
            new Map(
              assignments.map((a) => [`${a.userId}-${a.role}`, a]),
            ).values(),
          );
          await tx.insert(saleAssignments).values(uniqueAssignments);
        }

        // 4. Insert Sale Items & Transactions
        if (input.items.length > 0) {
          const productIds = input.items.map(i => i.productId);
          const productsList = await tx.query.products.findMany({
            where: (products, { inArray }) => inArray(products.id, productIds),
          });
          const productMap = new Map(productsList.map(p => [p.id, p]));

          await tx.insert(saleItems).values(
            input.items.map((item) =>
              resolveSaleItemInsert(
                newSale.id,
                item,
                productMap.get(item.productId),
              ),
            ),
          );

          await tx.insert(inventoryTransactions).values(
            explodedCreateItems.map((item) => ({
              productId: item.productId,
              branchId: targetBranchId,
              userId: ctx.dbUser.id,
              type: "Sale",
              quantity: -item.quantity,
              referenceId: newSale.id.toString(),
              reason: `Sale ${newSale.orderNumber}`,
            })),
          );
        }

        return {
          id: newSale.id,
          orderNumber: newSale.orderNumber,
          transactionNumber: newSale.transactionNumber,
          branchId: newSale.branchId,
          userId: newSale.userId,
          mainQty: newSale.mainQty,
          freeQty: newSale.freeQty,
          totalQty: newSale.totalQty,
          invoiceAmount: newSale.invoiceAmount,
          advancePaymentAmount: newSale.advancePaymentAmount,
          receivedAmount: newSale.receivedAmount,
          balanceAmount: newSale.balanceAmount,
        };
      });
    }),

  updateSale: featureProtectedProcedure("sales")
    .meta({
      openapi: {
        method: "PUT",
        path: "/sales/{id}",
        summary: "Update an existing sale (Admin only)",
        tags: ["Sales"],
      },
    })
    .input(
      z.object({
        id: z.number(),
        branchId: z.number().optional(),
        orderNumber: z.string().optional(),
        transactionNumber: z.string().nullable().optional(),
        invoiceDate: z.date().optional(),
        cmrId: z.string().optional(),
        tmNo: z.string().optional(),
        saleType: z.string().optional(),
        oldAdvanceOrderNumber: z.string().optional(),
        registerType: z.enum(["Sale", "Advance"]).optional(),
        pincode: z
          .string()
          .regex(/^[1-9][0-9]{5}$/, "Invalid Pincode")
          .optional(),
        addressLine1: z.string().optional(),
        landmark: z.string().optional(),
        area: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        customerName: z.string().optional(),
        customerAddress: z.string().optional(),
        customerId: z.string().optional(),
        userIds: z.array(z.string()).optional(),
        managerIds: z.array(z.string()).optional(),
        invoiceAmount: z.string().optional(),
        advancePaymentAmount: z.string().optional(),
        receivedAmount: z.string().optional(),
        tradeDiscount: z.string().optional(),
        basicInvoiceValue: z.string().optional(),
        cgst: z.string().optional(),
        sgst: z.string().optional(),
        igst: z.string().optional(),
        items: z.array(saleItemInputSchema),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins can edit sales",
        });
      }

      if (input.oldAdvanceOrderNumber) {
        const oldAdvance = await ctx.db.query.sales.findFirst({
          where: (sales, { eq, and }) =>
            and(
              eq(sales.orderNumber, input.oldAdvanceOrderNumber!),
              eq(sales.registerType, "Advance")
            ),
        });
        if (!oldAdvance) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid old advance order number.",
          });
        }
      }

      return await ctx.db.transaction(async (tx) => {
        const existingSale = await tx.query.sales.findFirst({
          where: eq(sales.id, input.id),
          with: { items: true },
        });

        if (!existingSale)
          throw new TRPCError({ code: "NOT_FOUND", message: "Sale not found" });

        const targetBranchId = input.branchId ?? existingSale.branchId;
        const targetOrderNumber =
          input.orderNumber?.trim() || existingSale.orderNumber;

        // If the sale was not rejected, we must revert the old items' inventory
        if (existingSale.status !== "Rejected") {
          const revertedSkus = await restoreInventoryStock(
            tx,
            existingSale.branchId,
            existingSale.items,
          );
          if (revertedSkus.length > 0) {
            await tx.insert(inventoryTransactions).values(
              revertedSkus.map((oldItem) => ({
                productId: oldItem.productId,
                branchId: existingSale.branchId,
                userId: ctx.dbUser.id,
                type: "Adjustment",
                quantity: oldItem.quantity,
                reason: `Edit Sale ${existingSale.orderNumber} - Revert Old Item`,
                referenceId: existingSale.id.toString(),
              })),
            );
          }
        }

        // Delete old items
        await tx.delete(saleItems).where(eq(saleItems.saleId, existingSale.id));

        // Decrement new items inventory (BOM-exploded)
        if (existingSale.status !== "Rejected") {
          const appliedSkus = await resolveExplodedStockItems(tx, input.items);
          if (appliedSkus.length > 0) {
            await Promise.all(
              appliedSkus.map((item) =>
                tx
                  .insert(inventory)
                  .values({
                    productId: item.productId,
                    branchId: targetBranchId,
                    quantity: -item.quantity,
                  })
                  .onConflictDoUpdate({
                    target: [inventory.productId, inventory.branchId],
                    set: {
                      quantity: sql`${inventory.quantity} - ${item.quantity}`,
                    },
                  }),
              ),
            );

            await tx.insert(inventoryTransactions).values(
              appliedSkus.map((item) => ({
                productId: item.productId,
                branchId: targetBranchId,
                userId: ctx.dbUser.id,
                type: "Sale",
                quantity: -item.quantity,
                reason: `Edit Sale ${targetOrderNumber} - Apply New Item`,
                referenceId: existingSale.id.toString(),
              })),
            );
          }
        }

        // Calculate new quantities and amounts
        const { mainQty, freeQty, totalQty } = calculateSaleQuantities(
          input.items,
        );

        const resolvedInvoiceAmt =
          input.invoiceAmount !== undefined && input.invoiceAmount !== ""
            ? input.invoiceAmount
            : existingSale.invoiceAmount;
        const resolvedAdvanceAmt =
          input.advancePaymentAmount !== undefined &&
          input.advancePaymentAmount !== ""
            ? input.advancePaymentAmount
            : existingSale.advancePaymentAmount;
        const resolvedReceivedAmt =
          input.receivedAmount !== undefined && input.receivedAmount !== ""
            ? input.receivedAmount
            : existingSale.receivedAmount;
        const balanceAmtStr = calculateSaleBalance({
          invoiceAmount: resolvedInvoiceAmt,
          advancePaymentAmount: resolvedAdvanceAmt,
          receivedAmount: resolvedReceivedAmt,
        });

        // Fetch pincode delivery address if pincode changed
        let deliveryAddress = existingSale.deliveryAddress;
        if (input.pincode && input.pincode !== existingSale.pincode) {
          try {
            const res = await fetch(
              `${env.NEXT_PUBLIC_PINCODE_API_URL}/${input.pincode}`,
              { signal: AbortSignal.timeout(3000) },
            );
            const data = (await res.json()) as {
              Status: string;
              PostOffice: { Name: string; District: string; State: string }[];
            }[];
            if (Array.isArray(data) && data[0]?.Status === "Success") {
              const postOffice = data[0].PostOffice?.[0];
              if (postOffice)
                deliveryAddress = `${postOffice.Name}, ${postOffice.District}, ${postOffice.State}`;
            }
          } catch {}
        }

        let updatedSale;
        try {
          const [row] = await tx
            .update(sales)
            .set({
              branchId: targetBranchId,
              orderNumber: targetOrderNumber,
              transactionNumber:
                input.transactionNumber !== undefined
                  ? input.transactionNumber
                  : existingSale.transactionNumber,
              invoiceDate: input.invoiceDate ?? existingSale.invoiceDate,
              userId: input.userIds?.[0] ?? existingSale.userId,
              managerId: input.managerIds?.[0] ?? existingSale.managerId,
              pincode: input.pincode ?? existingSale.pincode,
              cmrId: input.cmrId,
              tmNo: input.tmNo,
              saleType: input.saleType,
              oldAdvanceOrderNumber: input.oldAdvanceOrderNumber,
              registerType: input.registerType ?? existingSale.registerType,
              addressLine1: input.addressLine1,
              landmark: input.landmark,
              area: input.area,
              city: input.city,
              state: input.state,
              deliveryAddress: deliveryAddress ?? undefined,
              customerName: input.customerName ?? existingSale.customerName,
              customerAddress: input.customerAddress,
              customerId: input.customerId,
              mainQty,
              freeQty,
              totalQty,
              invoiceAmount: (parseFloat(resolvedInvoiceAmt ?? "0") || 0).toString(),
              advancePaymentAmount: (
                parseFloat(resolvedAdvanceAmt ?? "0") || 0
              ).toString(),
              receivedAmount: (
                parseFloat(resolvedReceivedAmt ?? "0") || 0
              ).toString(),
              balanceAmount: balanceAmtStr,
              tradeDiscount:
                input.tradeDiscount ?? existingSale.tradeDiscount ?? "0",
              basicInvoiceValue:
                input.basicInvoiceValue ??
                existingSale.basicInvoiceValue ??
                "0",
              cgst: input.cgst ?? existingSale.cgst ?? "0",
              sgst: input.sgst ?? existingSale.sgst ?? "0",
              igst: input.igst ?? existingSale.igst ?? "0",
            })
            .where(eq(sales.id, input.id))
            .returning();
          updatedSale = row;
        } catch (error: any) {
          if (
            error.code === "23505" ||
            error.message?.includes("23505") ||
            error.message?.includes("unique constraint")
          ) {
            const isInvoice =
              error.message?.includes("transaction_number") ||
              error.message?.includes("transactionNumber") ||
              error.message?.includes("invoice");
            throw new TRPCError({
              code: "CONFLICT",
              message: isInvoice
                ? "Invoice ID already exists. Please use a unique Invoice ID."
                : "Order ID already exists. Please use a unique Order ID.",
            });
          }
          throw error;
        }

        if (!updatedSale) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to update sale",
          });
        }

        // Update user assignments
        await tx.delete(saleAssignments).where(eq(saleAssignments.saleId, updatedSale.id));
        
        const assignments = [];
        if (input.userIds) {
          assignments.push(...input.userIds.map(uid => ({ saleId: updatedSale.id, userId: uid, role: "Employee" as const })));
        }
        if (input.managerIds) {
          assignments.push(...input.managerIds.map(uid => ({ saleId: updatedSale.id, userId: uid, role: "Manager" as const })));
        }
        
        if (assignments.length > 0) {
          const uniqueAssignments = Array.from(
            new Map(assignments.map(a => [`${a.saleId}-${a.userId}-${a.role}`, a])).values()
          );
          await tx.insert(saleAssignments).values(uniqueAssignments);
        }

        // Insert new items
        if (input.items.length > 0) {
          const productIds = input.items.map(i => i.productId);
          const productsList = await tx.query.products.findMany({
            where: (products, { inArray }) => inArray(products.id, productIds),
          });
          const productMap = new Map(productsList.map(p => [p.id, p]));

          await tx.insert(saleItems).values(
            input.items.map((item) =>
              resolveSaleItemInsert(
                updatedSale.id,
                item,
                productMap.get(item.productId),
              ),
            ),
          );
        }

        return updatedSale;
      });
    }),

  getSales: featureProtectedProcedure("sales")
    .input(
      z
        .object({
          limit: z.number().min(1).max(100).nullish(),
          cursor: z.number().nullish(), // Use sale id as cursor for keyset pagination
          search: z.string().optional(),
          registerType: z.enum(["Sale", "Advance"]).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const currentUser = ctx.dbUser;
      const limit = input?.limit ?? 20;
      const cursor = input?.cursor;
      const search = input?.search?.trim();
      const pattern = search ? `%${search}%` : "";

      let items;

      const searchCondition = search
        ? or(
            ilike(sales.transactionNumber, pattern),
            ilike(sales.customerName, pattern),
            ilike(sales.orderNumber, pattern),
            ilike(sales.cmrId, pattern),
            ilike(sales.tmNo, pattern),
            ilike(sales.oldAdvanceOrderNumber, pattern),
            ilike(sales.city, pattern),
            ilike(sales.area, pattern),
            exists(
              ctx.db
                .select({ id: saleItems.id })
                .from(saleItems)
                .innerJoin(products, eq(saleItems.productId, products.id))
                .where(
                  and(
                    eq(saleItems.saleId, sales.id),
                    or(
                      ilike(products.name, pattern),
                      ilike(products.sku, pattern),
                      ilike(saleItems.productName, pattern),
                      ilike(saleItems.brand, pattern),
                    ),
                  ),
                ),
            ),
            exists(
              ctx.db
                .select({ id: users.id })
                .from(users)
                .where(
                  and(
                    or(
                      eq(users.id, sales.userId),
                      eq(users.id, sales.managerId),
                    ),
                    or(
                      ilike(
                        sql`${users.firstName} || ' ' || ${users.lastName}`,
                        pattern,
                      ),
                      ilike(users.firstName, pattern),
                      ilike(users.lastName, pattern),
                      ilike(users.employeeCode, pattern),
                    ),
                  ),
                ),
            ),
            exists(
              ctx.db
                .select({ saleId: saleAssignments.saleId })
                .from(saleAssignments)
                .innerJoin(users, eq(saleAssignments.userId, users.id))
                .where(
                  and(
                    eq(saleAssignments.saleId, sales.id),
                    or(
                      ilike(
                        sql`${users.firstName} || ' ' || ${users.lastName}`,
                        pattern,
                      ),
                      ilike(users.employeeCode, pattern),
                    ),
                  ),
                ),
            ),
            exists(
              ctx.db
                .select({ id: branches.id })
                .from(branches)
                .where(
                  and(
                    eq(branches.id, sales.branchId),
                    ilike(branches.name, pattern),
                  ),
                ),
            ),
          )
        : undefined;

      if (currentUser.role === "Admin" || currentUser.role === "Developer") {
        items = await ctx.db.query.sales.findMany({
          where: and(
            input?.registerType ? eq(sales.registerType, input.registerType) : undefined,
            cursor ? sql`${sales.id} < ${cursor}` : undefined,
            searchCondition
          ),
          limit: limit + 1,
          with: {
            user: { columns: SAFE_USER_RELATION_COLUMNS },
            manager: { columns: SAFE_USER_RELATION_COLUMNS },
            branch: true,
            items: { with: { product: true } },
            assignments: {
              with: { user: { columns: SAFE_USER_RELATION_COLUMNS } },
            },
            files: {
              where: (files, { eq }) => eq(files.entityType, "sale"),
            },
          },
          orderBy: (sales, { desc }) => [desc(sales.id)],
        });
      } else {
        const assignedBranchId = enforceBranchIsolation(ctx);

        const conditions =
          currentUser.role === "Employee"
            ? and(
                eq(sales.branchId, assignedBranchId!),
                input?.registerType ? eq(sales.registerType, input.registerType) : undefined,
                exists(
                  ctx.db
                    .select()
                    .from(saleAssignments)
                    .where(
                      and(
                        eq(saleAssignments.saleId, sales.id),
                        eq(saleAssignments.userId, currentUser.id),
                      ),
                    ),
                ),
                cursor ? sql`${sales.id} < ${cursor}` : undefined,
                searchCondition
              )
            : and(
                eq(sales.branchId, assignedBranchId!),
                input?.registerType ? eq(sales.registerType, input.registerType) : undefined,
                cursor ? sql`${sales.id} < ${cursor}` : undefined,
                searchCondition
              );

        items = await ctx.db.query.sales.findMany({
          where: conditions,
          limit: limit + 1,
          with: {
            user: { columns: SAFE_USER_RELATION_COLUMNS },
            manager: { columns: SAFE_USER_RELATION_COLUMNS },
            branch: true,
            items: { with: { product: true } },
            assignments: {
              with: { user: { columns: SAFE_USER_RELATION_COLUMNS } },
            },
            files: {
              where: (files, { eq }) => eq(files.entityType, "sale"),
            },
          },
          orderBy: (sales, { desc }) => [desc(sales.id)],
        });
      }

      let nextCursor: typeof cursor | undefined = undefined;
      if (items.length > limit) {
        const nextItem = items.pop();
        nextCursor = nextItem!.id;
      }

      return {
        items,
        nextCursor,
      };
    }),

  getSale: featureProtectedProcedure("sales")
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const sale = await ctx.db.query.sales.findFirst({
        where: eq(sales.id, input.id),
        with: {
          items: { with: { product: true } },
          user: { columns: SAFE_USER_RELATION_COLUMNS },
          assignments: {
            with: { user: { columns: SAFE_USER_RELATION_COLUMNS } },
          },
          customer: true,
        },
      });

      if (!sale) throw new TRPCError({ code: "NOT_FOUND" });

      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        const assignedBranchId = enforceBranchIsolation(ctx);
        if (sale.branchId !== assignedBranchId)
          throw new TRPCError({ code: "FORBIDDEN" });
        if (ctx.dbUser.role === "Employee" && sale.userId !== ctx.dbUser.id)
          throw new TRPCError({ code: "FORBIDDEN" });
      }

      return sale;
    }),

  updateSaleStatus: featureProtectedProcedure("sales")
    .input(
      z.object({
        saleId: z.number(),
        status: z.enum(["Pending", "Approved", "Rejected"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const currentUser = ctx.dbUser;

      return await ctx.db.transaction(async (tx) => {
        const targetSale = await tx.query.sales.findFirst({
          where: eq(sales.id, input.saleId),
          with: { items: true },
        });

        if (!targetSale)
          throw new TRPCError({ code: "NOT_FOUND", message: "Sale not found" });

        // Enforce branch isolation for target sale
        enforceBranchIsolation(ctx, targetSale.branchId);

        // RBAC Check for Managers/Admins
        if (currentUser.role !== "Admin") {
          if (currentUser.role !== "Manager") {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Unauthorized to update status",
            });
          }

          // Check if sale belongs to manager's team (Simplified recursive check)
          const isOwnTeam = targetSale.managerId === currentUser.id;
          if (!isOwnTeam) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Unauthorized: Sale does not belong to your team",
            });
          }
        }

        // Logic for "Rejected": Replenish inventory
        if (input.status === "Rejected" && targetSale.status !== "Rejected") {
          const reclaimedSkus = await restoreInventoryStock(
            tx,
            targetSale.branchId,
            targetSale.items,
          );
          if (reclaimedSkus.length > 0) {
            await tx.insert(inventoryTransactions).values(
              reclaimedSkus.map((item) => ({
                productId: item.productId,
                branchId: targetSale.branchId,
                userId: ctx.dbUser.id,
                type: "Adjustment",
                quantity: item.quantity,
                reason: `Sale ${targetSale.orderNumber} Rejected - Stock Reclaimed`,
                referenceId: targetSale.id.toString(),
              })),
            );
          }
        }

        // Logic for moving AWAY from Rejected back to Pending/Approved: Deduct inventory again
        if (
          targetSale.status === "Rejected" &&
          (input.status === "Pending" || input.status === "Approved")
        ) {
          const reactivatedSkus = await decrementInventoryStock(
            tx,
            targetSale.branchId,
            targetSale.items,
          );
          if (reactivatedSkus.length > 0) {
            await tx.insert(inventoryTransactions).values(
              reactivatedSkus.map((item) => ({
                productId: item.productId,
                branchId: targetSale.branchId,
                userId: ctx.dbUser.id,
                type: "Sale",
                quantity: -item.quantity,
                reason: `Sale ${targetSale.orderNumber} Re-activated - Stock Deducted`,
                referenceId: targetSale.id.toString(),
              })),
            );
          }
        }

        const [updated] = await tx
          .update(sales)
          .set({ status: input.status })
          .where(eq(sales.id, input.saleId))
          .returning();

        if (updated) {
          void sendNotificationToUser(updated.userId, {
            title: `Sale ${input.status}`,
            body: `Your order ${updated.orderNumber} has been ${input.status.toLowerCase()}.`,
            url: "/sales",
          });
        }

        return updated;
      });
    }),

  deleteSale: featureProtectedProcedure("sales")
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin" && ctx.dbUser.role !== "Developer") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins can delete sales.",
        });
      }

      return await ctx.db.transaction(async (tx) => {
        const targetSale = await tx.query.sales.findFirst({
          where: eq(sales.id, input.id),
          with: { items: true },
        });

        if (!targetSale) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Sale not found" });
        }

        if (targetSale.status !== "Rejected") {
          const reclaimedSkus = await restoreInventoryStock(
            tx,
            targetSale.branchId,
            targetSale.items,
          );
          if (reclaimedSkus.length > 0) {
            await tx.insert(inventoryTransactions).values(
              reclaimedSkus.map((item) => ({
                productId: item.productId,
                branchId: targetSale.branchId,
                userId: ctx.dbUser.id,
                type: "Adjustment",
                quantity: item.quantity,
                reason: `Sale ${targetSale.orderNumber} Deleted - Stock Reclaimed`,
                referenceId: targetSale.id.toString(),
              })),
            );
          }
        }

        await tx.delete(sales).where(eq(sales.id, input.id));
        return { success: true };
      });
    }),
});
