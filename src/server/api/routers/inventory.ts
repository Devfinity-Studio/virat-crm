import { z } from "zod";
import {
  createTRPCRouter,
  featureProtectedProcedure,
  protectedProcedure,
  enforceBranchIsolation,
} from "@/server/api/trpc";
import { TRPCError } from "@trpc/server";
import {
  inventory,
  inventoryTransactions,
  stockTransfers,
  products,
  productComponents,
  branches,
  saleItems,
  sales,
} from "@/server/db/schema";
import { eq, and, sql, desc, gte, lte, ne } from "drizzle-orm";
import { checkAndNotifyLowStock } from "@/server/lib/alerts";
import {
  explodeSaleItemsToPhysicalSkus,
  type BomComponentEntry,
} from "@/server/lib/services/bomService";

export const inventoryRouter = createTRPCRouter({
  getBranches: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.query.branches.findMany();
  }),

  getBranchStock: featureProtectedProcedure("inventory")
    .meta({
      openapi: {
        method: "GET",
        path: "/inventory/stock",
        summary: "Get branch stock levels",
        tags: ["Inventory"],
      },
    })
    .input(z.object({ branchId: z.number().optional() }))
    .output(
      z.array(
        z.object({
          productId: z.number(),
          branchId: z.number(),
          quantity: z.number(),
          product: z.object({
            id: z.number(),
            name: z.string(),
            sku: z.string(),
            price: z.string(),
          }),
        }),
      ),
    )
    .query(async ({ ctx, input }) => {
      const branchId = enforceBranchIsolation(ctx, input.branchId ?? undefined);

      const rows = await ctx.db.query.inventory.findMany({
        where: branchId ? eq(inventory.branchId, branchId) : undefined,
        with: {
          product: true,
        },
      });

      return rows.map((row) => ({
        productId: row.productId,
        branchId: row.branchId,
        quantity: row.quantity,
        product: {
          id: row.product.id,
          name: row.product.name,
          sku: row.product.sku,
          price: row.product.price.toString(),
        },
      }));
    }),

  getProducts: protectedProcedure
    .meta({
      openapi: {
        method: "GET",
        path: "/inventory/products",
        summary: "Get list of all products",
        tags: ["Inventory"],
      },
    })
    .input(z.void())
    .output(
      z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          sku: z.string(),
          price: z.string(),
          discPrice: z.string().nullable().optional(),
          bulkPrice: z.string().nullable().optional(),
          productType: z.string().optional(),
          unitLabel: z.string().nullable().optional(),
          brand: z.string().nullable().optional(),
          category: z.string().nullable().optional(),
          hsnCode: z.string().nullable().optional(),
          minThreshold: z.number().nullable().optional(),
          pointsPerQty: z.string().nullable().optional(),
          components: z
            .array(
              z.object({
                componentProductId: z.number(),
                quantityPerPack: z.number(),
                componentName: z.string().optional(),
                componentSku: z.string().optional(),
              }),
            )
            .optional(),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const [items, compRows] = await Promise.all([
        ctx.db.query.products.findMany({
          orderBy: (products, { desc }) => [desc(products.id)],
        }),
        ctx.db.query.productComponents.findMany(),
      ]);

      const productById = new Map(items.map((p) => [p.id, p]));
      const compMap = new Map<
        number,
        {
          componentProductId: number;
          quantityPerPack: number;
          componentName?: string;
          componentSku?: string;
        }[]
      >();

      for (const c of compRows) {
        const list = compMap.get(c.comboProductId) ?? [];
        const target = productById.get(c.componentProductId);
        list.push({
          componentProductId: c.componentProductId,
          quantityPerPack: c.quantityPerPack,
          componentName: target?.name,
          componentSku: target?.sku,
        });
        compMap.set(c.comboProductId, list);
      }

      return items.map((item) => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        price: item.price.toString(),
        discPrice: item.discPrice?.toString() ?? null,
        bulkPrice: item.bulkPrice?.toString() ?? null,
        productType: item.productType,
        unitLabel: item.unitLabel,
        brand: item.brand,
        category: item.category,
        hsnCode: item.hsnCode,
        minThreshold: item.minThreshold,
        pointsPerQty: item.pointsPerQty?.toString(),
        components: compMap.get(item.id) ?? [],
      }));
    }),

  adjustStock: featureProtectedProcedure("inventory")
    .input(
      z.object({
        productId: z.number(),
        branchId: z.number(),
        quantity: z.number(),
        reason: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      enforceBranchIsolation(ctx, input.branchId);

      return await ctx.db.transaction(async (tx) => {
        // Atomic Upsert: Update quantity or Insert if not exists
        const result = await tx
          .insert(inventory)
          .values({
            productId: input.productId,
            branchId: input.branchId,
            quantity: input.quantity,
          })
          .onConflictDoUpdate({
            target: [inventory.productId, inventory.branchId],
            set: { quantity: sql`${inventory.quantity} + ${input.quantity}` },
          })
          .returning();

        await tx.insert(inventoryTransactions).values({
          productId: input.productId,
          branchId: input.branchId,
          userId: ctx.dbUser.id,
          type: "Adjustment",
          quantity: input.quantity,
          reason: input.reason,
        });

        await checkAndNotifyLowStock(tx, input.branchId, input.productId);

        return { success: true, newQuantity: result[0]?.quantity };
      });
    }),

  requestTransfer: featureProtectedProcedure("inventory")
    .input(
      z.object({
        fromBranchId: z.number(),
        toBranchId: z.number(),
        items: z.array(
          z.object({ productId: z.number(), quantity: z.number() }),
        ),
        notes: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      enforceBranchIsolation(ctx, input.fromBranchId);

      const [transfer] = await ctx.db
        .insert(stockTransfers)
        .values({
          fromBranchId: input.fromBranchId,
          toBranchId: input.toBranchId,
          status: "Pending",
          requestedById: ctx.dbUser.id,
          items: input.items,
          notes: input.notes,
        })
        .returning();

      return transfer;
    }),

  updateTransferStatus: featureProtectedProcedure("inventory")
    .input(
      z.object({
        transferId: z.number(),
        status: z.enum(["Shipped", "Received", "Cancelled"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await ctx.db.transaction(async (tx) => {
        const transfer = await tx.query.stockTransfers.findFirst({
          where: eq(stockTransfers.id, input.transferId),
        });

        if (!transfer) throw new TRPCError({ code: "NOT_FOUND" });

        // Authorization: User must belong to either origin (to ship/cancel) or destination (to receive)
        const isOriginUser = ctx.dbUser.branchId === transfer.fromBranchId;
        const isDestUser = ctx.dbUser.branchId === transfer.toBranchId;
        const isAdmin =
          ctx.dbUser.role === "Admin" || ctx.dbUser.role === "Developer";

        if (!isAdmin && !isOriginUser && !isDestUser) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Not authorized to update this transfer",
          });
        }

        // Logic for Received
        if (input.status === "Received" && transfer.status === "Shipped") {
          if (!isAdmin && !isDestUser)
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Only destination branch can mark as Received",
            });

          const items = transfer.items as {
            productId: number;
            quantity: number;
          }[];

          for (const item of items) {
            // Atomic decrements and increments
            // Decrement from Origin
            const decr = await tx
              .update(inventory)
              .set({ quantity: sql`${inventory.quantity} - ${item.quantity}` })
              .where(
                and(
                  eq(inventory.productId, item.productId),
                  eq(inventory.branchId, transfer.fromBranchId),
                ),
              )
              .returning();

            if (!decr[0] || decr[0].quantity < 0) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: `Stock level fell below zero for product ${item.productId} at origin`,
              });
            }

            // Increment at Destination (Upsert)
            await tx
              .insert(inventory)
              .values({
                productId: item.productId,
                branchId: transfer.toBranchId,
                quantity: item.quantity,
              })
              .onConflictDoUpdate({
                target: [inventory.productId, inventory.branchId],
                set: {
                  quantity: sql`${inventory.quantity} + ${item.quantity}`,
                },
              });

            // Log transactions
            await tx.insert(inventoryTransactions).values([
              {
                productId: item.productId,
                branchId: transfer.fromBranchId,
                userId: ctx.dbUser.id,
                type: "Transfer_Out",
                quantity: -item.quantity,
                referenceId: transfer.id.toString(),
                reason: `Transfer to branch ${transfer.toBranchId}`,
              },
              {
                productId: item.productId,
                branchId: transfer.toBranchId,
                userId: ctx.dbUser.id,
                type: "Transfer_In",
                quantity: item.quantity,
                referenceId: transfer.id.toString(),
                reason: `Transfer from branch ${transfer.fromBranchId}`,
              },
            ]);

            // Trigger Low Stock Alerts
            await checkAndNotifyLowStock(
              tx,
              transfer.fromBranchId,
              item.productId,
            );
            await checkAndNotifyLowStock(
              tx,
              transfer.toBranchId,
              item.productId,
            );
          }
        }

        const updateData: {
          status: "Shipped" | "Received" | "Cancelled";
          approvedById?: string;
          receivedById?: string;
        } = { status: input.status };
        if (input.status === "Shipped") {
          if (!isAdmin && !isOriginUser)
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Only origin branch can ship",
            });
          updateData.approvedById = ctx.dbUser.id;
        }
        if (input.status === "Received")
          updateData.receivedById = ctx.dbUser.id;

        return await tx
          .update(stockTransfers)
          .set(updateData)
          .where(eq(stockTransfers.id, input.transferId))
          .returning();
      });
    }),

  getTransfers: featureProtectedProcedure("inventory").query(
    async ({ ctx }) => {
      const { dbUser } = ctx;
      const isAdmin = dbUser.role === "Admin" || dbUser.role === "Developer";

      return ctx.db.query.stockTransfers.findMany({
        where: isAdmin
          ? undefined
          : sql`${stockTransfers.fromBranchId} = ${dbUser.branchId} OR ${stockTransfers.toBranchId} = ${dbUser.branchId}`,
        with: {
          fromBranch: true,
          toBranch: true,
          requestedBy: true,
        },
        orderBy: [desc(stockTransfers.createdAt)],
      });
    },
  ),

  getLowStockItems: featureProtectedProcedure("inventory").query(
    async ({ ctx }) => {
      const { dbUser } = ctx;
      const isAdmin = dbUser.role === "Admin" || dbUser.role === "Developer";

      const rows = await ctx.db
        .select({
          inventory,
          product: products,
          branch: branches,
        })
        .from(inventory)
        .innerJoin(products, eq(inventory.productId, products.id))
        .innerJoin(branches, eq(inventory.branchId, branches.id))
        .where(
          and(
            isAdmin ? undefined : eq(inventory.branchId, dbUser.branchId ?? 0),
            sql`${inventory.quantity} <= COALESCE(${products.minThreshold}, 10)`,
          ),
        );

      return rows.map((r) => ({
        ...r.inventory,
        product: r.product,
        branch: r.branch,
      }));
    },
  ),

  addProduct: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1, "Product name is required"),
        sku: z.string().optional(),
        price: z.number().min(0, "Price must be positive"),
        discPrice: z.number().min(0).nullable().optional(),
        bulkPrice: z.number().min(0).nullable().optional(),
        productType: z.enum(["plant", "single", "combo"]).default("single"),
        unitLabel: z.string().optional(),
        category: z.string().optional(),
        brand: z.string().optional(),
        hsnCode: z.string().optional(),
        minThreshold: z.number().min(0).optional(),
        pointsPerQty: z.number().min(0).optional(),
        components: z
          .array(
            z.object({
              componentProductId: z.number(),
              quantityPerPack: z.number().int().min(1),
            }),
          )
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const generatedSku =
        input.sku?.trim() ||
        `PRD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

      return ctx.db.transaction(async (tx) => {
        const [newProduct] = await tx
          .insert(products)
          .values({
            name: input.name.trim(),
            sku: generatedSku,
            price: input.price.toString(),
            discPrice:
              input.discPrice !== undefined && input.discPrice !== null
                ? input.discPrice.toString()
                : null,
            bulkPrice:
              input.bulkPrice !== undefined && input.bulkPrice !== null
                ? input.bulkPrice.toString()
                : null,
            productType: input.productType,
            unitLabel: input.unitLabel?.trim() || null,
            category: input.category?.trim() || null,
            brand: input.brand?.trim() || null,
            hsnCode: input.hsnCode?.trim() || null,
            minThreshold: input.minThreshold ?? 10,
            pointsPerQty: input.pointsPerQty
              ? input.pointsPerQty.toString()
              : "0",
          })
          .returning();

        if (!newProduct) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create product",
          });
        }

        if (
          input.productType === "combo" &&
          input.components &&
          input.components.length > 0
        ) {
          const validComponents = input.components.filter(
            (c) => c.componentProductId !== newProduct.id,
          );
          if (validComponents.length > 0) {
            await tx.insert(productComponents).values(
              validComponents.map((c) => ({
                comboProductId: newProduct.id,
                componentProductId: c.componentProductId,
                quantityPerPack: c.quantityPerPack,
              })),
            );
          }
        }

        return newProduct;
      });
    }),

  updateProduct: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).optional(),
        sku: z.string().optional(),
        price: z.number().min(0).optional(),
        discPrice: z.number().min(0).nullable().optional(),
        bulkPrice: z.number().min(0).nullable().optional(),
        productType: z.enum(["plant", "single", "combo"]).optional(),
        unitLabel: z.string().nullable().optional(),
        category: z.string().optional(),
        brand: z.string().optional(),
        hsnCode: z.string().optional(),
        minThreshold: z.number().min(0).optional(),
        pointsPerQty: z.number().min(0).optional(),
        components: z
          .array(
            z.object({
              componentProductId: z.number(),
              quantityPerPack: z.number().int().min(1),
            }),
          )
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { dbUser } = ctx;
      const isAuthorized =
        dbUser.role === "Admin" ||
        dbUser.role === "Developer" ||
        dbUser.role === "Manager";
      if (!isAuthorized) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Managers and Admins can update products",
        });
      }

      const { id, components, ...data } = input;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updateValues: Record<string, any> = {};
      if (data.name !== undefined) updateValues.name = data.name.trim();
      if (data.sku !== undefined) updateValues.sku = data.sku.trim();
      if (data.price !== undefined) updateValues.price = data.price.toString();
      if (data.discPrice !== undefined)
        updateValues.discPrice =
          data.discPrice !== null ? data.discPrice.toString() : null;
      if (data.bulkPrice !== undefined)
        updateValues.bulkPrice =
          data.bulkPrice !== null ? data.bulkPrice.toString() : null;
      if (data.productType !== undefined)
        updateValues.productType = data.productType;
      if (data.unitLabel !== undefined)
        updateValues.unitLabel = data.unitLabel?.trim() || null;
      if (data.category !== undefined) updateValues.category = data.category.trim();
      if (data.brand !== undefined) updateValues.brand = data.brand.trim();
      if (data.hsnCode !== undefined) updateValues.hsnCode = data.hsnCode.trim();
      if (data.minThreshold !== undefined) updateValues.minThreshold = data.minThreshold;
      if (data.pointsPerQty !== undefined) updateValues.pointsPerQty = data.pointsPerQty.toString();

      return ctx.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(products)
          .set(updateValues)
          .where(eq(products.id, id))
          .returning();

        if (!updated) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Product not found",
          });
        }

        if (components !== undefined) {
          await tx
            .delete(productComponents)
            .where(eq(productComponents.comboProductId, id));

          if (updated.productType === "combo" && components.length > 0) {
            const validComponents = components.filter(
              (c) => c.componentProductId !== id,
            );
            if (validComponents.length > 0) {
              await tx.insert(productComponents).values(
                validComponents.map((c) => ({
                  comboProductId: id,
                  componentProductId: c.componentProductId,
                  quantityPerPack: c.quantityPerPack,
                })),
              );
            }
          }
        }

        return updated;
      });
    }),

  getStockReconciliation: featureProtectedProcedure("inventory")
    .input(
      z.object({
        branchId: z.number().optional(),
        month: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const targetBranchId = enforceBranchIsolation(ctx, input.branchId);
      const now = new Date();
      const monthStr =
        input.month ??
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const [yearStr, monStr] = monthStr.split("-");
      const start = new Date(Number(yearStr), Number(monStr) - 1, 1, 0, 0, 0, 0);
      const end = new Date(Number(yearStr), Number(monStr), 0, 23, 59, 59, 999);

      const [allProducts, compRows, stockRows, soldItemsRows] = await Promise.all([
        ctx.db.query.products.findMany({
          orderBy: (p, { asc }) => [asc(p.name)],
        }),
        ctx.db.query.productComponents.findMany(),
        ctx.db
          .select()
          .from(inventory)
          .where(targetBranchId ? eq(inventory.branchId, targetBranchId) : undefined),
        ctx.db
          .select({
            productId: saleItems.productId,
            quantity: saleItems.quantity,
            productType: products.productType,
          })
          .from(saleItems)
          .innerJoin(sales, eq(saleItems.saleId, sales.id))
          .innerJoin(products, eq(saleItems.productId, products.id))
          .where(
            and(
              ne(sales.status, "Rejected"),
              gte(sales.orderDate, start),
              lte(sales.orderDate, end),
              targetBranchId ? eq(sales.branchId, targetBranchId) : undefined,
            ),
          ),
      ]);

      const compMap = new Map<number, BomComponentEntry[]>();
      for (const c of compRows) {
        const list = compMap.get(c.comboProductId) ?? [];
        list.push({
          componentProductId: c.componentProductId,
          quantityPerPack: c.quantityPerPack,
        });
        compMap.set(c.comboProductId, list);
      }

      const explodedSold = explodeSaleItemsToPhysicalSkus(soldItemsRows, compMap);
      const soldBySku = new Map(explodedSold.map((e) => [e.productId, e.quantity]));

      const closingBySku = new Map<number, number>();
      for (const s of stockRows) {
        closingBySku.set(
          s.productId,
          (closingBySku.get(s.productId) ?? 0) + s.quantity,
        );
      }

      return allProducts
        .filter((p) => p.productType !== "combo")
        .map((p) => ({
          productId: p.id,
          name: p.name,
          sku: p.sku,
          productType: p.productType,
          unitLabel: p.unitLabel,
          soldPhysicalQty: soldBySku.get(p.id) ?? 0,
          closingStock: closingBySku.get(p.id) ?? 0,
        }));
    }),
});
