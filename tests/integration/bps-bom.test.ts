import { describe, expect, it } from "vitest";
import {
  explodeSaleItemsToPhysicalSkus,
  resolvePricingTier,
} from "@/server/lib/services/bomService";
import { computeBpsMatrix } from "@/server/lib/services/bpsService";

describe("Phase 63: Combi-Pack BOM Explosion & BPS Matrix Engine", () => {
  it("explodes Combi-Pack items into underlying physical SKUs while preserving single & plant items", () => {
    const compMap = new Map([
      [
        100, // Combo: JP 1L + VL 1L + DP 400g
        [
          { componentProductId: 10, quantityPerPack: 1 }, // JP 1L
          { componentProductId: 11, quantityPerPack: 1 }, // VL 1L
          { componentProductId: 12, quantityPerPack: 2 }, // DP 400g x2
        ],
      ],
    ]);

    const result = explodeSaleItemsToPhysicalSkus(
      [
        { productId: 100, quantity: 3, productType: "combo" },
        { productId: 10, quantity: 2, productType: "single" },
        { productId: 1, quantity: 5, productType: "plant" },
      ],
      compMap,
    );

    const byId = new Map(result.map((r) => [r.productId, r.quantity]));
    expect(byId.get(10)).toBe(5); // 3 from combo + 2 direct
    expect(byId.get(11)).toBe(3);
    expect(byId.get(12)).toBe(6);
    expect(byId.get(1)).toBe(5);
    expect(byId.has(100)).toBe(false);
  });

  it("resolves pricing tiers accurately for free, explicit, disc, bulk, and single rates", () => {
    expect(resolvePricingTier({ isFree: true, rate: 0 })).toBe("free");
    expect(resolvePricingTier({ isFree: false, pricingTier: "bulk", rate: 1050 })).toBe("bulk");
    expect(
      resolvePricingTier({ isFree: false, rate: 1149, discPrice: 1149, bulkPrice: 1050 }),
    ).toBe("disc");
    expect(
      resolvePricingTier({ isFree: false, rate: 1050, discPrice: 1149, bulkPrice: 1050 }),
    ).toBe("bulk");
    expect(
      resolvePricingTier({ isFree: false, rate: 1297, discPrice: 1149, bulkPrice: 1050 }),
    ).toBe("single");
  });

  it("computes BPS group metrics, tier columns, points, ratios, per-head productivity, and BOM reconciliation safely", () => {
    const bps = computeBpsMatrix({
      month: "2026-12",
      branchId: 1,
      branchName: "AHMEDABAD",
      users: [
        {
          id: "mgr-1",
          firstName: "Anup",
          lastName: "Zala",
          role: "Manager",
          employeeCode: "MGR-001",
          isActive: true,
        },
        {
          id: "sr-1",
          firstName: "Ramesh",
          lastName: "Patel",
          role: "Employee",
          employeeCode: "EMP-001",
          isActive: true,
        },
      ],
      managerLinks: [{ userId: "sr-1", managerId: "mgr-1" }],
      products: [
        {
          id: 1,
          name: "Teak Tissue Culture",
          sku: "PLT-TEAK",
          productType: "plant",
          unitLabel: "Plant",
          price: "1297",
          discPrice: "1149",
          bulkPrice: "1050",
          pointsPerQty: "1.00",
        },
        {
          id: 10,
          name: "Jupitor 1 Ltr",
          sku: "JP-1L",
          productType: "single",
          unitLabel: "1 Ltr",
          price: "2798",
          discPrice: null,
          bulkPrice: null,
          pointsPerQty: "2.00",
        },
        {
          id: 11,
          name: "Vingro L 1 Ltr",
          sku: "VL-1L",
          productType: "single",
          unitLabel: "1 Ltr",
          price: "1250",
          discPrice: null,
          bulkPrice: null,
          pointsPerQty: "1.00",
        },
        {
          id: 100,
          name: "JP 1L + VL 1L Combo",
          sku: "CMB-JPVL",
          productType: "combo",
          unitLabel: "Pack",
          price: "3299",
          discPrice: null,
          bulkPrice: null,
          pointsPerQty: "2.50",
        },
      ],
      componentRows: [
        { comboProductId: 100, componentProductId: 10, quantityPerPack: 1 },
        { comboProductId: 100, componentProductId: 11, quantityPerPack: 1 },
      ],
      sales: [
        {
          id: 501,
          userId: "sr-1",
          managerId: "mgr-1",
          customerId: "cust-1",
          customerName: "Kisan Farm",
          status: "Approved",
          advancePaymentAmount: "5000",
          receivedAmount: "10000",
          balanceAmount: "9686",
        },
      ],
      saleItems: [
        {
          saleId: 501,
          productId: 1,
          quantity: 10,
          rate: "1149",
          totalAmount: "11490",
          ptsPerQty: "1.00",
          totalPts: "10.00",
          isFree: false,
          pricingTier: "disc",
        },
        {
          saleId: 501,
          productId: 1,
          quantity: 2,
          rate: "0",
          totalAmount: "0",
          ptsPerQty: "0",
          totalPts: "0",
          isFree: true,
          pricingTier: "free",
        },
        {
          saleId: 501,
          productId: 100,
          quantity: 4,
          rate: "3299",
          totalAmount: "13196",
          ptsPerQty: "2.50",
          totalPts: "10.00",
          isFree: false,
          pricingTier: "single",
        },
      ],
      dailyReports: Array.from({ length: 15 }, (_, idx) => ({
        userId: "sr-1",
        reportDate: `2026-12-${String(idx + 1).padStart(2, "0")}`,
      })),
      customerVisits: [{ userId: "sr-1" }, { userId: "sr-1" }, { userId: "sr-1" }],
      closingStockByProduct: new Map([
        [1, 100],
        [10, 46],
        [11, 20],
      ]),
      replacements: [{ id: 901, userId: "sr-1", status: "Approved" }],
      replacementItems: [{ replacementId: 901, productId: 100, quantity: 1 }],
    });

    expect(bps.rows).toHaveLength(1);
    const row = bps.rows[0]!;
    expect(row.managerName).toBe("Anup Zala");
    expect(row.pmd).toBe(15);
    expect(row.avgPmdPerGroup).toBeCloseTo(0.5, 5); // 15 / 30 / 1
    expect(row.demos).toBe(3);
    expect(row.plantsByProduct[1]).toEqual({
      single: 0,
      disc: 10,
      bulk: 0,
      free: 2,
      total: 10,
    });
    expect(row.freePlants).toBe(2);
    expect(row.combosByProduct[100]).toBe(4);
    expect(row.totalUnits).toBe(14); // 10 plants + 4 combos (excluding free)
    expect(row.totalPoints).toBe(20); // 10 + 10
    expect(row.plantsRevenue).toBe(11490);
    expect(row.othersRevenue).toBe(13196);
    expect(row.totalRevenue).toBe(24686);
    expect(row.ratios.dToC).toBe(3); // 3 demos / 1 cust
    expect(row.ratios.pToC).toBe(14);
    expect(row.productivityPerHead.revenue).toBeCloseTo(49372, 2); // 24686 / 0.5

    // BOM reconciliation: 4 combos exploded into 4x JP 1L & 4x VL 1L
    const reconById = new Map(
      bps.stockReconciliation.map((s) => [s.productId, s]),
    );
    expect(reconById.get(10)?.soldPhysicalQty).toBe(4);
    expect(reconById.get(10)?.replacedQty).toBe(1);
    expect(reconById.get(10)?.closingStock).toBe(46);
    expect(reconById.get(11)?.soldPhysicalQty).toBe(4);
    expect(reconById.get(11)?.replacedQty).toBe(1);
    expect(row.advanceAmount).toBe(5000);
    expect(row.receivedAmount).toBe(10000);
    expect(row.pendingBalance).toBe(9686);
    expect(row.replacementsCount).toBe(1);
    expect(row.replacedUnits).toBe(1);
    expect(bps.totals.replacementsCount).toBe(1);
    expect(bps.totals.advanceAmount).toBe(5000);
    expect(bps.srRows[0]?.ratios.dToC).toBe(3);
    expect(bps.srRows[0]?.ratios.pToC).toBe(14);
    expect(bps.srRows[0]?.productivityPerHead.revenue).toBeCloseTo(49372, 2);
  });
});
