import { z } from "zod";
import { createTRPCRouter, featureProtectedProcedure } from "@/server/api/trpc";
import { TRPCError } from "@trpc/server";
import {
  sales,
  saleItems,
  branches,
  employeeLocations,
  employeeTrackingStatus,
  users,
  dailyMileage,
  saleAssignments,
  userManagers,
  replacements,
  replacementItems,
  products,
  productComponents,
  dailyReports,
  customerVisits,
  customers,
  inventory,
} from "@/server/db/schema";
import { and, gte, lte, eq, sql, inArray, gt, desc, or } from "drizzle-orm";
import { getDateRange } from "@/server/lib/date";
import { resolveReportTargetUsers } from "@/server/lib/reports";
import { computeBpsMatrix } from "@/server/lib/services/bpsService";
import { explodeSaleItemsToPhysicalSkus } from "@/server/lib/services/bomService";
import { formatIstSlab, reverseGeocode } from "@/lib/geocoding";

export const reportsRouter = createTRPCRouter({
  // Fetch users for selection (Admins & Devs see everyone, Managers see their team subtree, Employees see none)
  getSelectableUsers: featureProtectedProcedure("reports").query(
    async ({ ctx }) => {
      const currentUser = ctx.dbUser;

      if (currentUser.role === "Admin" || currentUser.role === "Developer") {
        return ctx.db.query.users.findMany({
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            employeeCode: true,
            branchId: true,
          },
        });
      }

      if (currentUser.role === "Employee") {
        // REP-01: Employees can only view themselves; no selectable users
        return [];
      }

      // REP-02: Manager case: recursive subordinate hierarchy tree via user_managers
      const descendantsQuery = sql`
        WITH RECURSIVE subordinates AS (
          SELECT user_id as id FROM "virat-crm_user_managers" WHERE manager_id = ${currentUser.id}
          UNION
          SELECT um.user_id as id FROM "virat-crm_user_managers" um
          INNER JOIN subordinates s ON s.id = um.manager_id
        )
        SELECT id FROM subordinates;
      `;
      const rows = (await ctx.db.execute(descendantsQuery)) as unknown as {
        id: string;
      }[];
      const teamIds = rows.map((r) => String(r.id));
      if (teamIds.length === 0) {
        if (currentUser.branchId) {
          return ctx.db.query.users.findMany({
            where: eq(users.branchId, currentUser.branchId),
            columns: {
              id: true,
              firstName: true,
              lastName: true,
              role: true,
              employeeCode: true,
              branchId: true,
            },
          });
        }
        return [];
      }

      return ctx.db.query.users.findMany({
        where: inArray(users.id, teamIds),
        columns: {
          id: true,
          firstName: true,
          lastName: true,
          role: true,
          employeeCode: true,
          branchId: true,
        },
      });
    },
  ),

  getReportData: featureProtectedProcedure("reports")
    .input(
      z.object({
        preset: z.enum(["today", "7d", "30d", "quarter", "year", "all", "month", "range"]),
        scope: z.enum(["individual", "team", "management", "branch"]),
        targetId: z.string().uuid().optional(),
        branchId: z.number().nullable().optional(),
        month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      let start: Date;
      let end: Date;
      if (input.preset === "range" && input.startDate && input.endDate) {
        start = new Date(`${input.startDate}T00:00:00.000Z`);
        end = new Date(`${input.endDate}T23:59:59.999Z`);
      } else if (input.preset === "month") {
        const now = new Date();
        const mStr =
          input.month ??
          `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
        const [yStr, monStr] = mStr.split("-");
        const y = Number(yStr);
        const m = Number(monStr);
        start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
        end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
      } else {
        ({ start, end } = getDateRange(input.preset === "range" ? "30d" : input.preset));
      }

      // 1. Identify Target Users based on Scope (enforcing REP-01, REP-02, REP-03)
      const targetUserIds = await resolveReportTargetUsers(ctx, input);

      if (targetUserIds.length === 0) {
        return {
          sales: [],
          attendance: [] as Array<{
            id: string;
            userName: string;
            date: string;
            timeIst: string;
            slab: string;
            latitude: string;
            longitude: string;
            locationName: string;
            recordedAt: Date;
          }>,
          yearlyStats: [],
          summary: {
            revenue: 0,
            collected: 0,
            advances: 0,
            balance: 0,
            orders: 0,
            replacements: 0,
            visits: 0,
            pmd: 0,
          },
        };
      }

      // 2. Fetch Sales Data (matching direct userId OR Employee saleAssignments, deduplicated by sale id)
      const rawSalesData = await ctx.db
        .select({
          id: sales.id,
          orderNumber: sales.orderNumber,
          customerName: sales.customerName,
          registerType: sales.registerType,
          invoiceAmount: sales.invoiceAmount,
          advancePaymentAmount: sales.advancePaymentAmount,
          receivedAmount: sales.receivedAmount,
          balanceAmount: sales.balanceAmount,
          status: sales.status,
          date: sales.orderDate,
          branchName: branches.name,
          userName: sql<string>`COALESCE(${users.firstName} || ' ' || ${users.lastName}, 'Staff')`,
        })
        .from(sales)
        .innerJoin(branches, eq(sales.branchId, branches.id))
        .leftJoin(
          saleAssignments,
          and(
            eq(sales.id, saleAssignments.saleId),
            eq(saleAssignments.role, "Employee"),
          ),
        )
        .innerJoin(users, eq(sales.userId, users.id))
        .where(
          and(
            or(
              inArray(sales.userId, targetUserIds),
              inArray(saleAssignments.userId, targetUserIds),
            ),
            gte(sales.orderDate, start),
            lte(sales.orderDate, end),
          ),
        )
        .orderBy(desc(sales.orderDate));

      const salesMap = new Map<number, (typeof rawSalesData)[number]>();
      for (const row of rawSalesData) {
        if (!salesMap.has(row.id)) {
          salesMap.set(row.id, row);
        }
      }
      const salesData = Array.from(salesMap.values()).map((r) => ({
        ...r,
        date: new Date(r.date as string | Date),
      }));

      // 2b. Fetch Replacements & PMD Daily Reports
      const [replacementsData, pmdData] = await Promise.all([
        ctx.db
          .select({
            id: replacements.id,
            status: replacements.status,
            createdAt: replacements.createdAt,
          })
          .from(replacements)
          .where(
            and(
              inArray(replacements.userId, targetUserIds),
              gte(replacements.createdAt, start),
              lte(replacements.createdAt, end),
            ),
          ),
        ctx.db
          .select({
            id: dailyReports.id,
            reportDate: dailyReports.reportDate,
          })
          .from(dailyReports)
          .where(
            and(
              inArray(dailyReports.userId, targetUserIds),
              gte(dailyReports.reportDate, start),
              lte(dailyReports.reportDate, end),
            ),
          ),
      ]);

      const activeReplacements = replacementsData.filter(
        (r) => r.status !== "Rejected",
      );

      // 3. Fetch Attendance/Location Logs from Neon with real IST slabs & written address
      const rawLocationLogs = await ctx.db
        .select({
          id: employeeLocations.id,
          userName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
          latitude: employeeLocations.latitude,
          longitude: employeeLocations.longitude,
          recordedAt: employeeLocations.recordedAt,
        })
        .from(employeeLocations)
        .innerJoin(users, eq(employeeLocations.employeeId, users.id))
        .where(
          and(
            inArray(employeeLocations.employeeId, targetUserIds),
            gte(employeeLocations.recordedAt, start),
            lte(employeeLocations.recordedAt, end),
          ),
        )
        .orderBy(employeeLocations.recordedAt);

      const coordAddressMap = new Map<string, string>();
      for (const row of rawLocationLogs) {
        const coordKey = `${Number(row.latitude).toFixed(4)},${Number(row.longitude).toFixed(4)}`;
        if (!coordAddressMap.has(coordKey)) {
          const addr = await reverseGeocode(
            Number(row.latitude),
            Number(row.longitude),
          );
          coordAddressMap.set(coordKey, addr);
        }
      }

      const attendanceData = rawLocationLogs.map((row) => {
        const { dateIst, timeIst, slab } = formatIstSlab(row.recordedAt);
        const latNum = Number(row.latitude);
        const lngNum = Number(row.longitude);
        const coordKey = `${latNum.toFixed(4)},${lngNum.toFixed(4)}`;
        return {
          id: row.id,
          userName: row.userName,
          date: dateIst,
          timeIst,
          slab,
          latitude: latNum.toFixed(5),
          longitude: lngNum.toFixed(5),
          locationName:
            coordAddressMap.get(coordKey) ??
            `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`,
          recordedAt: row.recordedAt,
        };
      });

      // 4. Yearly Aggregation (for Lifetime reports)
      let yearlyStats: {
        year: number;
        revenue: number;
        collected: number;
        balance: number;
        orders: number;
        replacements: number;
        visits: number;
        growthPct: number | null;
      }[] = [];
      if (input.preset === "all") {
        const years = new Set<number>();
        salesData.forEach((s) => years.add(new Date(s.date).getFullYear()));
        attendanceData.forEach((a) =>
          years.add(new Date(a.recordedAt).getFullYear()),
        );
        pmdData.forEach((p) =>
          years.add(new Date(p.reportDate).getFullYear()),
        );

        const ascYears = Array.from(years).sort((a, b) => a - b);
        const byYearAsc = ascYears.map((year, idx) => {
          const yearSales = salesData.filter(
            (s) => new Date(s.date).getFullYear() === year,
          );
          const yearAttendance = attendanceData.filter(
            (a) => new Date(a.recordedAt).getFullYear() === year,
          );
          const yearReps = activeReplacements.filter(
            (r) => new Date(r.createdAt).getFullYear() === year,
          );
          const revenue = yearSales.reduce(
            (acc, s) => acc + parseFloat(s.invoiceAmount),
            0,
          );
          const collected = yearSales.reduce(
            (acc, s) =>
              acc +
              parseFloat(s.receivedAmount) +
              parseFloat(s.advancePaymentAmount),
            0,
          );
          const prevRevenue =
            idx > 0
              ? salesData
                  .filter(
                    (s) =>
                      new Date(s.date).getFullYear() === ascYears[idx - 1],
                  )
                  .reduce((acc, s) => acc + parseFloat(s.invoiceAmount), 0)
              : 0;
          const growthPct =
            idx > 0 && prevRevenue > 0
              ? ((revenue - prevRevenue) / prevRevenue) * 100
              : null;

          return {
            year,
            revenue,
            collected,
            balance: yearSales.reduce(
              (acc, s) => acc + parseFloat(s.balanceAmount),
              0,
            ),
            orders: yearSales.length,
            replacements: yearReps.length,
            visits: yearAttendance.length,
            growthPct,
          };
        });
        yearlyStats = byYearAsc.reverse();
      }

      // 5. Summarize
      const activeSales = salesData.filter((s) => s.status !== "Rejected");
      const summary = {
        revenue: activeSales.reduce(
          (acc, s) => acc + parseFloat(s.invoiceAmount),
          0,
        ),
        collected: activeSales.reduce(
          (acc, s) =>
            acc +
            parseFloat(s.receivedAmount) +
            parseFloat(s.advancePaymentAmount),
          0,
        ),
        advances: activeSales.reduce(
          (acc, s) => acc + parseFloat(s.advancePaymentAmount),
          0,
        ),
        balance: activeSales.reduce(
          (acc, s) => acc + parseFloat(s.balanceAmount),
          0,
        ),
        orders: activeSales.length,
        replacements: activeReplacements.length,
        visits: attendanceData.length,
        pmd: pmdData.length,
      };

      // 6. Individual Report (Crystal Reports EMPLOYEE INDIVIDUAL PERFORMANCE REPORT format)
      let individualBps = null;
      let bpsCatalog = null;
      let individualReport: {
        profile: {
          id: string;
          name: string;
          fatherName: string | null;
          employeeCode: string | null;
          designation: string;
          company: string;
          branchName: string;
          profilePhoto: string | null;
          joiningDate: Date | null;
          dob: string | Date | null;
          promotionDate: Date | null;
        };
        dateRange: { start: string; end: string };
        months: {
          month: string;
          personalPmd: number;
          personalPoints: number;
          personalCust: number;
          groups: number;
          groupPmd: number;
          groupPoints: number;
          revenue: number;
          avgSellingPricePP: number;
          avgPmdPG: number;
          pointsPG: number;
          plantsPG: number;
          growminPG: number;
          othersPG: number;
          dc: number;
          pc: number;
          prodDemos: number;
          prodPoints: number;
          prodCust: number;
          prodRevenue: number;
        }[];
        grandTotal: {
          personalPmd: number;
          personalPoints: number;
          personalCust: number;
          groups: number;
          groupPmd: number;
          groupPoints: number;
          revenue: number;
          avgSellingPricePP: number;
          avgPmdPG: number;
          pointsPG: number;
          plantsPG: number;
          growminPG: number;
          othersPG: number;
          dc: number;
          pc: number;
          prodDemos: number;
          prodPoints: number;
          prodCust: number;
          prodRevenue: number;
        };
        grandAvg: {
          personalPmd: number;
          personalPoints: number;
          personalCust: number;
          groups: number;
          groupPmd: number;
          groupPoints: number;
          revenue: number;
          avgSellingPricePP: number;
          avgPmdPG: number;
          pointsPG: number;
          plantsPG: number;
          growminPG: number;
          othersPG: number;
          dc: number;
          pc: number;
          prodDemos: number;
          prodPoints: number;
          prodCust: number;
          prodRevenue: number;
        };
        isMultiMonth: boolean;
      } | null = null;

      if (input.scope === "individual" && targetUserIds.length === 1) {
        const indUserId = targetUserIds[0]!;
        const startStr = start.toISOString().slice(0, 10);
        const endStr = end.toISOString().slice(0, 10);

        const [
          indUser,
          indManagerLinks,
          allProducts,
          componentRows,
          indSales,
          indReports,
          indVisits,
          indReplacements,
        ] = await Promise.all([
          ctx.db.query.users.findFirst({
            where: eq(users.id, indUserId),
            columns: {
              id: true,
              firstName: true,
              lastName: true,
              fatherName: true,
              role: true,
              joiningRole: true,
              employeeCode: true,
              profilePhoto: true,
              joiningDate: true,
              dob: true,
              promotionDate: true,
              isActive: true,
              branchId: true,
            },
          }),
          ctx.db.query.userManagers.findMany({
            where: eq(userManagers.userId, indUserId),
          }),
          ctx.db.query.products.findMany({
            orderBy: (p, { asc }) => [asc(p.id)],
          }),
          ctx.db.query.productComponents.findMany(),
          ctx.db.query.sales.findMany({
            where: and(
              eq(sales.userId, indUserId),
              gte(sales.orderDate, start),
              lte(sales.orderDate, end),
            ),
            columns: {
              id: true,
              userId: true,
              managerId: true,
              customerId: true,
              customerName: true,
              status: true,
              cmrId: true,
              registerType: true,
              orderDate: true,
              invoiceAmount: true,
              advancePaymentAmount: true,
              receivedAmount: true,
              balanceAmount: true,
            },
          }),
          ctx.db.query.dailyReports.findMany({
            where: and(
              eq(dailyReports.userId, indUserId),
              gte(dailyReports.reportDate, start),
              lte(dailyReports.reportDate, end),
            ),
            columns: { userId: true, reportDate: true },
          }),
          ctx.db.query.customerVisits.findMany({
            where: and(
              eq(customerVisits.userId, indUserId),
              gte(customerVisits.date, startStr),
              lte(customerVisits.date, endStr),
            ),
            columns: { userId: true, date: true },
          }),
          ctx.db.query.replacements.findMany({
            where: and(
              eq(replacements.userId, indUserId),
              gte(replacements.createdAt, start),
              lte(replacements.createdAt, end),
            ),
            columns: { id: true, userId: true, status: true },
          }),
        ]);

        if (indUser) {
          const glId =
            indManagerLinks[0]?.managerId ??
            (indUser.role === "Manager" ? indUser.id : null);

          const [branchRow, glTeamLinks] = await Promise.all([
            indUser.branchId
              ? ctx.db.query.branches.findFirst({
                  where: eq(branches.id, indUser.branchId),
                  columns: { name: true },
                })
              : Promise.resolve(null),
            glId
              ? ctx.db.query.userManagers.findMany({
                  where: eq(userManagers.managerId, glId),
                  columns: { userId: true },
                })
              : Promise.resolve([]),
          ]);

          const groupMemberIds = Array.from(
            new Set([
              indUserId,
              ...(glId ? [glId] : []),
              ...glTeamLinks.map((l) => l.userId),
            ]),
          );

          const [groupReports, groupSales, groupVisits, mgrUsers] =
            await Promise.all([
              groupMemberIds.length > 0
                ? ctx.db.query.dailyReports.findMany({
                    where: and(
                      inArray(dailyReports.userId, groupMemberIds),
                      gte(dailyReports.reportDate, start),
                      lte(dailyReports.reportDate, end),
                    ),
                    columns: { userId: true, reportDate: true },
                  })
                : Promise.resolve([]),
              groupMemberIds.length > 0
                ? ctx.db.query.sales.findMany({
                    where: and(
                      inArray(sales.userId, groupMemberIds),
                      gte(sales.orderDate, start),
                      lte(sales.orderDate, end),
                    ),
                    columns: {
                      id: true,
                      userId: true,
                      managerId: true,
                      customerId: true,
                      customerName: true,
                      status: true,
                      cmrId: true,
                      registerType: true,
                      orderDate: true,
                      invoiceAmount: true,
                      advancePaymentAmount: true,
                      receivedAmount: true,
                      balanceAmount: true,
                    },
                  })
                : Promise.resolve([]),
              groupMemberIds.length > 0
                ? ctx.db.query.customerVisits.findMany({
                    where: and(
                      inArray(customerVisits.userId, groupMemberIds),
                      gte(customerVisits.date, startStr),
                      lte(customerVisits.date, endStr),
                    ),
                    columns: { userId: true, date: true },
                  })
                : Promise.resolve([]),
              indManagerLinks.length > 0
                ? ctx.db.query.users.findMany({
                    where: inArray(
                      users.id,
                      indManagerLinks.map((m) => m.managerId),
                    ),
                    columns: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      role: true,
                      employeeCode: true,
                      isActive: true,
                    },
                  })
                : Promise.resolve([]),
            ]);

          const indSaleIds = indSales.map((s) => s.id);
          const groupSaleIds = groupSales.map((s) => s.id);
          const allRelevantSaleIds = Array.from(
            new Set([...indSaleIds, ...groupSaleIds]),
          );
          const indRepIds = indReplacements.map((r) => r.id);
          const [allRelevantSaleItems, indRepItems] = await Promise.all([
            allRelevantSaleIds.length > 0
              ? ctx.db.query.saleItems.findMany({
                  where: inArray(saleItems.saleId, allRelevantSaleIds),
                  columns: {
                    saleId: true,
                    productId: true,
                    quantity: true,
                    rate: true,
                    totalAmount: true,
                    ptsPerQty: true,
                    totalPts: true,
                    isFree: true,
                    pricingTier: true,
                  },
                })
              : Promise.resolve([]),
            indRepIds.length > 0
              ? ctx.db.query.replacementItems.findMany({
                  where: inArray(replacementItems.replacementId, indRepIds),
                  columns: {
                    replacementId: true,
                    productId: true,
                    quantity: true,
                  },
                })
              : Promise.resolve([]),
          ]);

          const indSaleIdSet = new Set(indSaleIds);
          const indSaleItems = allRelevantSaleItems.filter((it) =>
            indSaleIdSet.has(it.saleId),
          );

          const matrix = computeBpsMatrix({
            month: input.month ?? startStr.slice(0, 7),
            branchId: indUser.branchId,
            branchName: branchRow?.name ?? "Branch",
            users: [indUser, ...mgrUsers],
            managerLinks: indManagerLinks,
            products: allProducts,
            componentRows,
            sales: indSales,
            saleItems: indSaleItems,
            dailyReports: indReports,
            customerVisits: indVisits,
            closingStockByProduct: new Map(),
            replacements: indReplacements,
            replacementItems: indRepItems,
          });

          individualBps =
            matrix.srRows.find((r) => r.userId === indUserId) ?? null;
          bpsCatalog = matrix.catalog;

          // Build month-wise breakdown for [start, end]
          const monthKeysSet = new Set<string>();
          if (input.preset === "all") {
            indSales.forEach((s) =>
              monthKeysSet.add(s.orderDate.toISOString().slice(0, 7)),
            );
            groupSales.forEach((s) =>
              monthKeysSet.add(s.orderDate.toISOString().slice(0, 7)),
            );
            groupReports.forEach((r) =>
              monthKeysSet.add(r.reportDate.toISOString().slice(0, 7)),
            );
          } else {
            const cur = new Date(
              Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1),
            );
            const endMon = new Date(
              Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1),
            );
            while (cur <= endMon && monthKeysSet.size < 36) {
              monthKeysSet.add(cur.toISOString().slice(0, 7));
              cur.setUTCMonth(cur.getUTCMonth() + 1);
            }
          }

          const prodById = new Map(allProducts.map((p) => [p.id, p]));
          const growminIds = new Set(
            allProducts
              .filter((p) => p.name.toLowerCase().includes("growmin"))
              .map((p) => p.id),
          );
          const groupCount = 1;

          const sortedMonths = Array.from(monthKeysSet).sort();
          const computeSlice = (
            mKey: string | null,
            sliceIndReports: typeof indReports,
            sliceIndSales: typeof indSales,
            sliceIndVisits: typeof indVisits,
            sliceGrpReports: typeof groupReports,
            sliceGrpSales: typeof groupSales,
            sliceGrpVisits: typeof groupVisits,
          ) => {
            const sliceIndSaleIds = new Set(sliceIndSales.map((s) => s.id));
            const sliceIndItems = allRelevantSaleItems.filter((it) =>
              sliceIndSaleIds.has(it.saleId),
            );
            const indMatrix = computeBpsMatrix({
              month: mKey ?? startStr.slice(0, 7),
              branchId: indUser.branchId,
              branchName: branchRow?.name ?? "Branch",
              users: [indUser, ...mgrUsers],
              managerLinks: indManagerLinks,
              products: allProducts,
              componentRows,
              sales: sliceIndSales,
              saleItems: sliceIndItems,
              dailyReports: sliceIndReports,
              customerVisits: sliceIndVisits,
              closingStockByProduct: new Map(),
            });
            const sr = indMatrix.srRows.find((r) => r.userId === indUserId);

            // Group totals
            const sliceGrpSaleIds = new Set(sliceGrpSales.map((s) => s.id));
            const sliceGrpItems = allRelevantSaleItems.filter((it) =>
              sliceGrpSaleIds.has(it.saleId),
            );
            const grpMatrix = computeBpsMatrix({
              month: mKey ?? startStr.slice(0, 7),
              branchId: indUser.branchId,
              branchName: branchRow?.name ?? "Branch",
              users: [indUser, ...mgrUsers],
              managerLinks: indManagerLinks,
              products: allProducts,
              componentRows,
              sales: sliceGrpSales,
              saleItems: sliceGrpItems,
              dailyReports: sliceGrpReports,
              customerVisits: sliceGrpVisits,
              closingStockByProduct: new Map(),
            });

            const gt = grpMatrix.totals;
            const grpPmdSet = new Set<string>();
            for (const gr of sliceGrpReports) {
              grpPmdSet.add(
                `${gr.userId}:${gr.reportDate.toISOString().slice(0, 10)}`,
              );
            }
            const groupPmd = grpPmdSet.size;
            const avgPmdPG = groupPmd / 30 / groupCount;

            let grpPlantUnits = 0;
            let grpGrowminUnits = 0;
            let grpOthersUnits = 0;
            for (const item of sliceGrpItems) {
              if (item.isFree) continue;
              const prod = prodById.get(item.productId);
              if (!prod) continue;
              if (prod.productType === "plant") {
                grpPlantUnits += item.quantity;
              } else if (growminIds.has(prod.id)) {
                grpGrowminUnits += item.quantity;
              } else {
                grpOthersUnits += item.quantity;
              }
            }

            const totalGrpUnits = gt.totalUnits;
            const revenue = gt.totalRevenue;
            const groupPoints = gt.totalPoints;
            const groupCust = gt.customersCount;
            const groupDemos = gt.demos;
            const headBase = avgPmdPG * groupCount;

            return {
              personalPmd: sr?.pmd ?? 0,
              personalPoints: sr?.totalPoints ?? 0,
              personalCust: sr?.customersCount ?? 0,
              groups: groupCount,
              groupPmd,
              groupPoints,
              revenue,
              avgSellingPricePP:
                totalGrpUnits > 0 ? Math.round(revenue / totalGrpUnits) : 0,
              avgPmdPG,
              pointsPG: groupPoints / groupCount,
              plantsPG: grpPlantUnits / groupCount,
              growminPG: grpGrowminUnits / groupCount,
              othersPG: grpOthersUnits / groupCount,
              dc: groupCust > 0 ? groupDemos / groupCust : 0,
              pc: groupCust > 0 ? totalGrpUnits / groupCust : 0,
              prodDemos: headBase > 0 ? groupDemos / headBase : 0,
              prodPoints: headBase > 0 ? groupPoints / headBase : 0,
              prodCust: headBase > 0 ? groupCust / headBase : 0,
              prodRevenue: headBase > 0 ? revenue / headBase : 0,
            };
          };

          const monthlyRows = sortedMonths.map((mKey) => {
            const mIndSales = indSales.filter(
              (s) => s.orderDate.toISOString().slice(0, 7) === mKey,
            );
            const mIndReps = indReports.filter(
              (r) => r.reportDate.toISOString().slice(0, 7) === mKey,
            );
            const mIndVisits = indVisits.filter((v) => v.date.startsWith(mKey));
            const mGrpSales = groupSales.filter(
              (s) => s.orderDate.toISOString().slice(0, 7) === mKey,
            );
            const mGrpReps = groupReports.filter(
              (r) => r.reportDate.toISOString().slice(0, 7) === mKey,
            );
            const mGrpVisits = groupVisits.filter((v) => v.date.startsWith(mKey));
            return {
              month: mKey,
              ...computeSlice(
                mKey,
                mIndReps,
                mIndSales,
                mIndVisits,
                mGrpReps,
                mGrpSales,
                mGrpVisits,
              ),
            };
          });

          const totalSlice = computeSlice(
            null,
            indReports,
            indSales,
            indVisits,
            groupReports,
            groupSales,
            groupVisits,
          );
          const grandTotal = {
            ...totalSlice,
            groups: monthlyRows.reduce((a, r) => a + r.groups, 0) || groupCount,
          };

          const n = monthlyRows.length || 1;
          const avgOf = (fn: (r: (typeof monthlyRows)[number]) => number) =>
            monthlyRows.reduce((a, r) => a + fn(r), 0) / n;

          const grandAvg = {
            personalPmd: avgOf((r) => r.personalPmd),
            personalPoints: avgOf((r) => r.personalPoints),
            personalCust: avgOf((r) => r.personalCust),
            groups: avgOf((r) => r.groups),
            groupPmd: avgOf((r) => r.groupPmd),
            groupPoints: avgOf((r) => r.groupPoints),
            revenue: avgOf((r) => r.revenue),
            avgSellingPricePP: avgOf((r) => r.avgSellingPricePP),
            avgPmdPG: avgOf((r) => r.avgPmdPG),
            pointsPG: avgOf((r) => r.pointsPG),
            plantsPG: avgOf((r) => r.plantsPG),
            growminPG: avgOf((r) => r.growminPG),
            othersPG: avgOf((r) => r.othersPG),
            dc: avgOf((r) => r.dc),
            pc: avgOf((r) => r.pc),
            prodDemos: avgOf((r) => r.prodDemos),
            prodPoints: avgOf((r) => r.prodPoints),
            prodCust: avgOf((r) => r.prodCust),
            prodRevenue: avgOf((r) => r.prodRevenue),
          };

          individualReport = {
            profile: {
              id: indUser.id,
              name: `${indUser.firstName} ${indUser.lastName}`.trim(),
              fatherName: indUser.fatherName,
              employeeCode: indUser.employeeCode,
              designation: indUser.joiningRole ?? indUser.role,
              company: "VIRAT BIO",
              branchName: branchRow?.name ?? "All Branches",
              profilePhoto: indUser.profilePhoto,
              joiningDate: indUser.joiningDate,
              dob: indUser.dob,
              promotionDate: indUser.promotionDate,
            },
            dateRange: {
              start: input.startDate ?? startStr,
              end: input.endDate ?? endStr,
            },
            months: monthlyRows,
            grandTotal,
            grandAvg,
            isMultiMonth: monthlyRows.length > 1,
          };
        }
      }

      return {
        sales: salesData,
        attendance: attendanceData,
        yearlyStats,
        summary,
        individualBps,
        bpsCatalog,
        individualReport,
      };
    }),

  getMileageReport: featureProtectedProcedure("reports")
    .input(
      z.object({
        preset: z.enum(["today", "7d", "30d", "quarter", "year", "all"]),
        scope: z.enum(["individual", "team", "management", "branch"]),
        targetId: z.string().uuid().optional(),
        branchId: z.number().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { start, end } = getDateRange(input.preset);

      // 1. Identify Target Users based on Scope (enforcing REP-01, REP-02, REP-03)
      const targetUserIds = await resolveReportTargetUsers(ctx, input);

      if (targetUserIds.length === 0 && input.scope !== "individual") {
        return { records: [], totalKm: 0 };
      }

      // Convert start and end dates to YYYY-MM-DD strings for filtering `daily_mileage.date`
      const startDateStr = start.toISOString().split("T")[0]!;
      const endDateStr = end.toISOString().split("T")[0]!;

      const mileageData = await ctx.db
        .select({
          id: dailyMileage.id,
          date: dailyMileage.date,
          totalDistanceMeters: dailyMileage.totalDistanceMeters,
          validPointsCount: dailyMileage.validPointsCount,
          userName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
          employeeCode: users.employeeCode,
        })
        .from(dailyMileage)
        .innerJoin(users, eq(dailyMileage.userId, users.id))
        .where(
          and(
            inArray(dailyMileage.userId, targetUserIds),
            gte(dailyMileage.date, startDateStr),
            lte(dailyMileage.date, endDateStr),
          ),
        );

      let totalKm = 0;
      const records = mileageData.map((m) => {
        const km = parseFloat(m.totalDistanceMeters) / 1000;
        totalKm += km;
        return {
          ...m,
          totalDistanceKm: parseFloat(km.toFixed(2)),
        };
      });

      return {
        records,
        totalKm: parseFloat(totalKm.toFixed(2)),
      };
    }),

  getSalesForecast: featureProtectedProcedure("reports")
    .input(
      z.object({
        scope: z.enum(["individual", "team", "management", "branch"]),
        targetId: z.string().uuid().optional(),
        branchId: z.number().nullable().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      // 1. Identify Target Users based on Scope (enforcing REP-01, REP-02, REP-03)
      const targetUserIds = await resolveReportTargetUsers(ctx, input);

      if (targetUserIds.length === 0) {
        return {
          history: [],
          forecast: [],
          stats: { trend: 0, confidence: 50, nextMonthRevenue: 0 },
        };
      }

      // Query historical sales for the last 12 months
      const twelveMonthsAgo = new Date();
      twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
      twelveMonthsAgo.setDate(1);
      twelveMonthsAgo.setHours(0, 0, 0, 0);

      const rawForecastSales = await ctx.db
        .select({
          id: sales.id,
          invoiceAmount: sales.invoiceAmount,
          date: sales.orderDate,
        })
        .from(sales)
        .leftJoin(
          saleAssignments,
          and(
            eq(sales.id, saleAssignments.saleId),
            eq(saleAssignments.role, "Employee"),
          ),
        )
        .where(
          and(
            or(
              inArray(sales.userId, targetUserIds),
              inArray(saleAssignments.userId, targetUserIds),
            ),
            gte(sales.orderDate, twelveMonthsAgo),
          ),
        );

      const forecastSalesMap = new Map<number, (typeof rawForecastSales)[number]>();
      for (const s of rawForecastSales) {
        if (!forecastSalesMap.has(s.id)) forecastSalesMap.set(s.id, s);
      }
      const salesData = Array.from(forecastSalesMap.values());

      // Group sales by month
      const salesByMonth = new Map<string, number>();
      const monthsList: { label: string; key: string; date: Date }[] = [];
      const current = new Date();

      for (let i = 11; i >= 0; i--) {
        const d = new Date(current.getFullYear(), current.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        const label = d.toLocaleDateString("en-US", {
          month: "short",
          year: "2-digit",
        });
        monthsList.push({ label, key, date: d });
        salesByMonth.set(key, 0);
      }

      for (const sale of salesData) {
        const d = new Date(sale.date);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        if (salesByMonth.has(key)) {
          salesByMonth.set(
            key,
            salesByMonth.get(key)! + parseFloat(sale.invoiceAmount),
          );
        }
      }

      const history = monthsList.map((m, idx) => ({
        index: idx,
        period: m.label,
        revenue: salesByMonth.get(m.key) ?? 0,
      }));

      // Time-series Forecasting using Linear Regression
      const N = history.length;
      const sumX = history.reduce((acc, h) => acc + h.index, 0);
      const sumY = history.reduce((acc, h) => acc + h.revenue, 0);
      const meanX = sumX / N;
      const meanY = sumY / N;

      let num = 0;
      let den = 0;
      for (const h of history) {
        num += (h.index - meanX) * (h.revenue - meanY);
        den += Math.pow(h.index - meanX, 2);
      }

      const slope = den === 0 ? 0 : num / den;
      const intercept = meanY - slope * meanX;

      // Standard Error of Estimate
      let sumSqResiduals = 0;
      let sumSqTotal = 0;
      for (const h of history) {
        const predicted = slope * h.index + intercept;
        sumSqResiduals += Math.pow(h.revenue - predicted, 2);
        sumSqTotal += Math.pow(h.revenue - meanY, 2);
      }

      const standardError = N > 2 ? Math.sqrt(sumSqResiduals / (N - 2)) : 0;

      // Coefficient of determination (R^2)
      const rSquared = sumSqTotal === 0 ? 1 : 1 - sumSqResiduals / sumSqTotal;
      const confidence = Math.min(99, Math.max(50, Math.round(rSquared * 100)));

      // Generate forecast for next 3 periods
      const forecast: {
        period: string;
        revenue: number;
        optimistic: number;
        pessimistic: number;
      }[] = [];
      const nextMonthDate = new Date(
        current.getFullYear(),
        current.getMonth() + 1,
        1,
      );

      for (let i = 0; i < 3; i++) {
        const futureDate = new Date(
          nextMonthDate.getFullYear(),
          nextMonthDate.getMonth() + i,
          1,
        );
        const label = futureDate.toLocaleDateString("en-US", {
          month: "short",
          year: "2-digit",
        });
        const futureIndex = N + i;
        const predicted = Math.max(0, slope * futureIndex + intercept);

        // Standard error escalates over time (error increases further out)
        const errorMultiplier = 1.96 + 0.3 * i;
        const margin = standardError * errorMultiplier;

        forecast.push({
          period: label,
          revenue: Math.round(predicted),
          optimistic: Math.round(predicted + margin),
          pessimistic: Math.round(Math.max(0, predicted - margin)),
        });
      }

      const trend = meanY === 0 ? 0 : Math.round((slope / meanY) * 100);

      return {
        history: history.map((h) => ({
          period: h.period,
          revenue: Math.round(h.revenue),
        })),
        forecast,
        stats: {
          trend,
          confidence,
          nextMonthRevenue: forecast[0]?.revenue ?? 0,
        },
      };
    }),

  seedFakeLocationLogs: featureProtectedProcedure("reports")
    .input(z.object({ targetId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.dbUser.role !== "Admin")
        throw new TRPCError({ code: "FORBIDDEN" });

      for (let i = 0; i < 4; i++) {
        await ctx.db.insert(employeeLocations).values({
          employeeId: input.targetId,
          latitude: 28.6139 + i * 0.01,
          longitude: 77.2090 + i * 0.01,
          accuracy: 10,
          isOfflineSynced: false,
          recordedAt: new Date(Date.now() - (4 - i) * 3600000),
        });
      }

      await ctx.db
        .insert(employeeTrackingStatus)
        .values({
          employeeId: input.targetId,
          lastLatitude: 28.6439,
          lastLongitude: 77.2390,
          lastUpdatedAt: new Date(),
          locationPermissionStatus: "ALWAYS",
          isOnline: true,
        })
        .onConflictDoUpdate({
          target: employeeTrackingStatus.employeeId,
          set: {
            lastLatitude: 28.6439,
            lastLongitude: 77.2390,
            lastUpdatedAt: new Date(),
            locationPermissionStatus: "ALWAYS",
            isOnline: true,
          },
        });

      return { success: true };
    }),

  exportReportsCSV: featureProtectedProcedure("reports")
    .input(z.object({ scope: z.string(), preset: z.string() }))
    .mutation(async ({ ctx }) => {
      // Stub implementation: usually we'd call getReportData directly
      // Here we just return a base64 encoded dummy CSV to simulate the export
      const dummyCSV = `Date,Order,Revenue\n2026-05-30,ORD-001,150.00\n`;
      return { csvBase64: Buffer.from(dummyCSV).toString("base64") };
    }),

  exportReportsPDF: featureProtectedProcedure("reports")
    .input(z.object({ scope: z.string(), preset: z.string() }))
    .mutation(async ({ ctx }) => {
      // Stub implementation: return dummy base64 PDF
      // A full implementation would use pdfmake here
      const dummyPDF = `%PDF-1.4\n1 0 obj\n<< /Title (Report) >>\nendobj\n`;
      return { pdfBase64: Buffer.from(dummyPDF).toString("base64") };
    }),

  getAdvanceRegister: featureProtectedProcedure("reports")
    .input(
      z.object({
        limit: z.number().min(1).max(100).nullish(),
        cursor: z.number().nullish(), // cursor is sale.id
      }),
    )
    .query(async ({ ctx, input }) => {
      const limit = input?.limit ?? 50;
      const cursor = input?.cursor;
      const currentUser = ctx.dbUser;
      const isPrivileged = currentUser.role === "Admin" || currentUser.role === "Developer";

      const whereConditions: any[] = [
        gt(sales.advancePaymentAmount, "0"),
        cursor ? sql`${sales.id} < ${cursor}` : undefined,
      ];

      // REP-01 & REP-02: Employees only see their own sales; Managers see their branch
      if (!isPrivileged) {
        if (currentUser.role === "Employee") {
          whereConditions.push(eq(sales.userId, currentUser.id));
        } else if (currentUser.role === "Manager" && currentUser.branchId) {
          whereConditions.push(eq(sales.branchId, currentUser.branchId));
        }
      }

      const items = await ctx.db.query.sales.findMany({
        where: and(...whereConditions),
        limit: limit + 1,
        with: {
          user: true,
          branch: true,
        },
        orderBy: [desc(sales.id)],
      });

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

  getReplacementRegister: featureProtectedProcedure("reports")
    .input(
      z.object({
        limit: z.number().min(1).max(100).nullish(),
        cursor: z.number().nullish(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const limit = input?.limit ?? 50;
      const cursor = input?.cursor;
      const currentUser = ctx.dbUser;
      const isPrivileged = currentUser.role === "Admin" || currentUser.role === "Developer";

      const whereConditions: any[] = [
        cursor ? sql`${replacements.id} < ${cursor}` : undefined,
      ];

      // REP-01 & REP-02: Employees only see their own replacements; Managers see their branch
      if (!isPrivileged) {
        if (currentUser.role === "Employee") {
          whereConditions.push(eq(replacements.userId, currentUser.id));
        } else if (currentUser.role === "Manager" && currentUser.branchId) {
          whereConditions.push(eq(replacements.branchId, currentUser.branchId));
        }
      }

      const items = await ctx.db.query.replacements.findMany({
        where: and(...whereConditions),
        limit: limit + 1,
        with: {
          user: true,
          branch: true,
          sale: true,
        },
        orderBy: [desc(replacements.id)],
      });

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

  getBranchPerformanceStatement: featureProtectedProcedure("reports")
    .input(
      z.object({
        branchId: z.number().optional(),
        month: z
          .string()
          .regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM")
          .optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const currentUser = ctx.dbUser;
      const isGlobalAdmin =
        currentUser.role === "Admin" || currentUser.role === "Developer";

      const targetBranchId = isGlobalAdmin
        ? (input.branchId ?? null)
        : (currentUser.branchId ?? null);

      const now = new Date();
      const monthStr =
        input.month ??
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const [yearStr, monStr] = monthStr.split("-");
      const y = Number(yearStr);
      const m = Number(monStr);
      const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
      const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));

      const [
        branchRow,
        allUsers,
        managerLinks,
        allProducts,
        componentRows,
        monthSales,
        monthReports,
        monthVisits,
        stockRows,
        monthReplacements,
      ] = await Promise.all([
        targetBranchId
          ? ctx.db.query.branches.findFirst({
              where: eq(branches.id, targetBranchId),
            })
          : Promise.resolve(null),
        ctx.db.query.users.findMany({
          where: targetBranchId ? eq(users.branchId, targetBranchId) : undefined,
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            employeeCode: true,
            isActive: true,
          },
        }),
        ctx.db.query.userManagers.findMany(),
        ctx.db.query.products.findMany({
          orderBy: (p, { asc }) => [asc(p.id)],
        }),
        ctx.db.query.productComponents.findMany(),
        ctx.db.query.sales.findMany({
          where: and(
            gte(sales.orderDate, start),
            lte(sales.orderDate, end),
            targetBranchId ? eq(sales.branchId, targetBranchId) : undefined,
          ),
          columns: {
            id: true,
            userId: true,
            managerId: true,
            customerId: true,
            customerName: true,
            status: true,
            cmrId: true,
            registerType: true,
            invoiceAmount: true,
            advancePaymentAmount: true,
            receivedAmount: true,
            balanceAmount: true,
          },
        }),
        ctx.db.query.dailyReports.findMany({
          where: and(
            gte(dailyReports.reportDate, start),
            lte(dailyReports.reportDate, end),
            targetBranchId
              ? eq(dailyReports.branchId, targetBranchId)
              : undefined,
          ),
          columns: { userId: true, reportDate: true },
        }),
        ctx.db.query.customerVisits.findMany({
          where: and(
            gte(customerVisits.date, `${monthStr}-01`),
            lte(customerVisits.date, `${monthStr}-31`),
          ),
          columns: { userId: true },
        }),
        ctx.db.query.inventory.findMany({
          where: targetBranchId
            ? eq(inventory.branchId, targetBranchId)
            : undefined,
          columns: { productId: true, quantity: true },
        }),
        ctx.db.query.replacements.findMany({
          where: and(
            gte(replacements.createdAt, start),
            lte(replacements.createdAt, end),
            targetBranchId
              ? eq(replacements.branchId, targetBranchId)
              : undefined,
          ),
          columns: { id: true, userId: true, status: true },
        }),
      ]);

      const saleIds = monthSales.map((s) => s.id);
      const repIds = monthReplacements.map((r) => r.id);
      const [monthSaleItems, monthReplacementItems] = await Promise.all([
        saleIds.length > 0
          ? ctx.db.query.saleItems.findMany({
              where: inArray(saleItems.saleId, saleIds),
              columns: {
                saleId: true,
                productId: true,
                quantity: true,
                rate: true,
                totalAmount: true,
                ptsPerQty: true,
                totalPts: true,
                isFree: true,
                pricingTier: true,
              },
            })
          : Promise.resolve([]),
        repIds.length > 0
          ? ctx.db.query.replacementItems.findMany({
              where: inArray(replacementItems.replacementId, repIds),
              columns: {
                replacementId: true,
                productId: true,
                quantity: true,
              },
            })
          : Promise.resolve([]),
      ]);

      const userIdSet = new Set(allUsers.map((u) => u.id));
      const scopedVisits = monthVisits.filter((v) => userIdSet.has(v.userId));

      const closingStockByProduct = new Map<number, number>();
      for (const s of stockRows) {
        closingStockByProduct.set(
          s.productId,
          (closingStockByProduct.get(s.productId) ?? 0) + s.quantity,
        );
      }

      return computeBpsMatrix({
        month: monthStr,
        branchId: targetBranchId,
        branchName: branchRow?.name ?? "All Branches",
        users: allUsers,
        managerLinks,
        products: allProducts,
        componentRows,
        sales: monthSales,
        saleItems: monthSaleItems,
        dailyReports: monthReports,
        customerVisits: scopedVisits,
        closingStockByProduct,
        replacements: monthReplacements,
        replacementItems: monthReplacementItems,
      });
    }),

  getAvailableBpsMonths: featureProtectedProcedure("reports")
    .input(z.object({ branchId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const currentUser = ctx.dbUser;
      const targetBranchId =
        currentUser.role === "Admin" || currentUser.role === "Developer"
          ? (input?.branchId ?? null)
          : currentUser.branchId;

      const branchFilterSales = targetBranchId
        ? sql`WHERE branch_id = ${targetBranchId}`
        : sql``;
      const branchFilterReports = targetBranchId
        ? sql`WHERE branch_id = ${targetBranchId}`
        : sql``;

      const [saleMonths, reportMonths] = await Promise.all([
        ctx.db.execute(
          sql`SELECT DISTINCT to_char(order_date AT TIME ZONE 'UTC', 'YYYY-MM') AS m FROM "virat-crm_sale" ${branchFilterSales}`,
        ),
        ctx.db.execute(
          sql`SELECT DISTINCT to_char(report_date AT TIME ZONE 'UTC', 'YYYY-MM') AS m FROM "virat-crm_daily_report" ${branchFilterReports}`,
        ),
      ]);

      const set = new Set<string>();
      for (const row of saleMonths as unknown as { m: string | null }[]) {
        if (row.m) set.add(row.m);
      }
      for (const row of reportMonths as unknown as { m: string | null }[]) {
        if (row.m) set.add(row.m);
      }
      return Array.from(set).sort((a, b) => b.localeCompare(a));
    }),

  getBpsGlUsers: featureProtectedProcedure("reports")
    .input(z.object({ branchId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const targetBranchId = input?.branchId ?? ctx.dbUser.branchId ?? null;
      const [branchUsers, links] = await Promise.all([
        ctx.db.query.users.findMany({
          where: targetBranchId ? eq(users.branchId, targetBranchId) : undefined,
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            employeeCode: true,
            branchId: true,
          },
          orderBy: (u, { asc }) => [asc(u.firstName), asc(u.lastName)],
        }),
        ctx.db.query.userManagers.findMany({
          columns: { userId: true, managerId: true },
        }),
      ]);

      const managerIdsWithTeam = new Set(links.map((l) => l.managerId));
      const gls = branchUsers.filter(
        (u) =>
          u.role === "Manager" ||
          u.role === "Admin" ||
          managerIdsWithTeam.has(u.id),
      );

      return {
        gls,
        employees: branchUsers,
        managerLinks: links,
      };
    }),

  createBpsEntry: featureProtectedProcedure("reports")
    .input(
      z.object({
        branchId: z.number(),
        glId: z.string().uuid().optional(),
        userId: z.string().uuid(),
        docMonth: z.string().regex(/^\d{4}-\d{2}$/),
        pmdDays: z.number().int().min(0).max(31).default(0),
        demosCount: z.number().int().min(0).max(500).default(0),
        customersCount: z.number().int().min(0).max(500).default(0),
        revenueAmount: z.number().min(0).default(0),
        freshAdvanceAmount: z.number().min(0).default(0),
        oldAdvanceAmount: z.number().min(0).default(0),
        items: z
          .array(
            z.object({
              productId: z.number(),
              pricingTier: z.enum(["single", "disc", "bulk", "free"]),
              quantity: z.number().int().min(1),
            }),
          )
          .default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (
        ctx.dbUser.role !== "Admin" &&
        ctx.dbUser.role !== "Developer"
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins or Developers can add BPS entries.",
        });
      }

      const [yearStr, monStr] = input.docMonth.split("-");
      const entryDateObj = new Date(
        Date.UTC(Number(yearStr), Number(monStr) - 1, 1, 12, 0, 0),
      );
      const monthStr = input.docMonth;
      const monthStart = new Date(
        Date.UTC(Number(yearStr), Number(monStr) - 1, 1, 0, 0, 0),
      );
      const monthEnd = new Date(
        Date.UTC(Number(yearStr), Number(monStr), 0, 23, 59, 59, 999),
      );

      return ctx.db.transaction(async (tx) => {
        const [mgrLink, allProducts, componentRows] = await Promise.all([
          tx.query.userManagers.findFirst({
            where: eq(userManagers.userId, input.userId),
          }),
          tx.query.products.findMany(),
          tx.query.productComponents.findMany(),
        ]);

        const prodById = new Map(allProducts.map((p) => [p.id, p]));
        const compMap = new Map<
          number,
          { componentProductId: number; quantityPerPack: number }[]
        >();
        for (const c of componentRows) {
          const list = compMap.get(c.comboProductId) ?? [];
          list.push({
            componentProductId: c.componentProductId,
            quantityPerPack: c.quantityPerPack,
          });
          compMap.set(c.comboProductId, list);
        }

        let mainQty = 0;
        let freeQty = 0;
        let invoiceTotal = 0;

        const computedItems = input.items.map((it) => {
          const prod = prodById.get(it.productId);
          if (!prod) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `Product #${it.productId} not found`,
            });
          }
          const isFree = it.pricingTier === "free";
          const rate = isFree
            ? 0
            : it.pricingTier === "bulk" && prod.bulkPrice !== null
              ? Number(prod.bulkPrice)
              : it.pricingTier === "disc" && prod.discPrice !== null
                ? Number(prod.discPrice)
                : Number(prod.price);
          const totalAmount = rate * it.quantity;
          const ptsPerQty = isFree ? 0 : Number(prod.pointsPerQty ?? 0);
          const totalPts = ptsPerQty * it.quantity;

          if (isFree) freeQty += it.quantity;
          else mainQty += it.quantity;
          invoiceTotal += totalAmount;

          return {
            productId: prod.id,
            productType: prod.productType,
            quantity: it.quantity,
            isFree,
            pricingTier: it.pricingTier,
            rate: rate.toFixed(2),
            totalAmount: totalAmount.toFixed(2),
            ptsPerQty: ptsPerQty.toFixed(2),
            totalPts: totalPts.toFixed(2),
          };
        });

        const finalRevenue =
          computedItems.length > 0 && input.revenueAmount <= 0
            ? invoiceTotal
            : input.revenueAmount > 0
              ? input.revenueAmount
              : invoiceTotal;

        const totalQty = mainQty + freeQty;
        const collected = input.freshAdvanceAmount + input.oldAdvanceAmount;
        const balanceAmount = Math.max(0, finalRevenue - collected);

        let createdSaleId: number | null = null;
        if (
          computedItems.length > 0 ||
          finalRevenue > 0 ||
          input.freshAdvanceAmount > 0 ||
          input.oldAdvanceAmount > 0 ||
          input.demosCount > 0 ||
          input.customersCount > 0
        ) {
          const orderNum = `BPS-${monthStr.replace("-", "")}-${Date.now().toString().slice(-6)}`;
          const [insertedSale] = await tx
            .insert(sales)
            .values({
              branchId: input.branchId,
              orderDate: entryDateObj,
              invoiceDate: entryDateObj,
              orderNumber: orderNum,
              cmrId: `BPS:D${input.demosCount}:C${input.customersCount}`,
              registerType:
                input.freshAdvanceAmount > 0 && finalRevenue === 0
                  ? "Advance"
                  : "Sale",
              status: "Approved",
              userId: input.userId,
              managerId: input.glId ?? mgrLink?.managerId ?? null,
              mainQty,
              freeQty,
              totalQty,
              basicInvoiceValue: finalRevenue.toFixed(2),
              invoiceAmount: finalRevenue.toFixed(2),
              advancePaymentAmount: input.freshAdvanceAmount.toFixed(2),
              receivedAmount: input.oldAdvanceAmount.toFixed(2),
              balanceAmount: balanceAmount.toFixed(2),
            })
            .returning({ id: sales.id });

          createdSaleId = insertedSale?.id ?? null;

          if (createdSaleId && computedItems.length > 0) {
            await tx.insert(saleItems).values(
              computedItems.map((ci) => ({
                saleId: createdSaleId!,
                productId: ci.productId,
                quantity: ci.quantity,
                rate: ci.rate,
                totalAmount: ci.totalAmount,
                ptsPerQty: ci.ptsPerQty,
                totalPts: ci.totalPts,
                isFree: ci.isFree,
                pricingTier: ci.pricingTier,
              })),
            );

            // Deduct BOM physical SKUs from branch inventory
            const exploded = explodeSaleItemsToPhysicalSkus(
              computedItems.map((ci) => ({
                productId: ci.productId,
                quantity: ci.quantity,
                productType: ci.productType,
              })),
              compMap,
            );
            for (const e of exploded) {
              await tx
                .update(inventory)
                .set({
                  quantity: sql`GREATEST(0, ${inventory.quantity} - ${e.quantity})`,
                })
                .where(
                  and(
                    eq(inventory.branchId, input.branchId),
                    eq(inventory.productId, e.productId),
                  ),
                );
            }
          }
        }

        // Insert PMD daily_reports (distinct dates in month) if pmdDays > 0
        if (input.pmdDays > 0) {
          const existingReports = await tx.query.dailyReports.findMany({
            where: and(
              eq(dailyReports.userId, input.userId),
              gte(dailyReports.reportDate, monthStart),
              lte(dailyReports.reportDate, monthEnd),
            ),
            columns: { reportDate: true },
          });
          const existingDays = new Set(
            existingReports.map((r) => r.reportDate.toISOString().slice(0, 10)),
          );
          const daysInMonth = new Date(
            Date.UTC(Number(yearStr), Number(monStr), 0),
          ).getUTCDate();

          const toInsert: {
            userId: string;
            branchId: number;
            reportDate: Date;
            content: string;
          }[] = [];

          for (
            let offset = 0;
            offset < daysInMonth && toInsert.length < input.pmdDays;
            offset++
          ) {
            const dNum = offset + 1;
            const dStr = `${monthStr}-${String(dNum).padStart(2, "0")}`;
            if (existingDays.has(dStr)) continue;
            existingDays.add(dStr);
            toInsert.push({
              userId: input.userId,
              branchId: input.branchId,
              reportDate: new Date(`${dStr}T12:00:00.000Z`),
              content: `BPS Admin Entry (${monthStr})`,
            });
          }
          if (toInsert.length > 0) {
            await tx.insert(dailyReports).values(toInsert);
          }
        }

        return {
          saleId: createdSaleId,
          invoiceAmount: finalRevenue,
          balanceAmount,
          month: monthStr,
        };
      });
    }),
});
