import "dotenv/config";
import { describe, it, expect } from "vitest";
import { resolveSaleItemInsert } from "@/server/lib/services/salesService";
import {
  applySaleItemFieldUpdate,
  createEmptySaleItem,
  hasSaleItemInstanceOverride,
  serializeSaleItemsForApi,
  type CatalogProductOption,
} from "@/lib/sale-item-helpers";

describe("Per-instance sale item overrides", () => {
  const catalogProduct = Object.freeze({
    id: 42,
    name: "Virat Gold Bio",
    brand: "Virat",
    unitLabel: "Ltr",
    category: "Bio",
    hsnCode: "31010099",
    price: "1200.00",
    discPrice: "1000.00",
    bulkPrice: "850.00",
    pointsPerQty: "10",
  });

  it("persists overridden brand, unit, name, hsnCode, rate, and totalAmount without mutating catalog product", () => {
    const beforeSnapshot = { ...catalogProduct };

    const row = resolveSaleItemInsert(
      99,
      {
        productId: 42,
        quantity: 3,
        isFree: false,
        rate: "950",
        totalAmount: "2800",
        productName: "Virat Gold Bio (Special Batch)",
        brand: "Virat Pro",
        unit: "500ml Bottle",
        hsnCode: "31019999",
        ptsPerQty: "12",
        totalPts: "36",
      },
      catalogProduct,
    );

    expect(row).toEqual({
      saleId: 99,
      productId: 42,
      productName: "Virat Gold Bio (Special Batch)",
      brand: "Virat Pro",
      unit: "500ml Bottle",
      hsnCode: "31019999",
      quantity: 3,
      rate: "950.00",
      totalAmount: "2800.00",
      ptsPerQty: "12",
      totalPts: "36",
      offerNumber: undefined,
      isFree: false,
      pricingTier: "disc",
    });
    expect(catalogProduct).toEqual(beforeSnapshot);
  });

  it("stores null overrides when values match catalog defaults and normalizes blank numeric fields", () => {
    const row = resolveSaleItemInsert(
      100,
      {
        productId: 42,
        quantity: 2,
        isFree: false,
        productName: "Virat Gold Bio",
        brand: "Virat",
        unit: "Ltr",
        hsnCode: "31010099",
        ptsPerQty: "",
        totalPts: "   ",
      },
      catalogProduct,
    );

    expect(row.productName).toBeNull();
    expect(row.brand).toBeNull();
    expect(row.unit).toBeNull();
    expect(row.hsnCode).toBeNull();
    expect(row.rate).toBe("1200.00");
    expect(row.totalAmount).toBe("2400.00");
    expect(row.ptsPerQty).toBeUndefined();
    expect(row.totalPts).toBeUndefined();
    expect(row.pricingTier).toBe("single");
  });

  it("keeps rate and totalAmount at 0.00 for free items while allowing custom free item label", () => {
    const row = resolveSaleItemInsert(
      101,
      {
        productId: 42,
        quantity: 2,
        isFree: true,
        rate: "500",
        totalAmount: "1000",
        productName: "Promo Mini Pack",
        offerNumber: "OFF-2026",
      },
      catalogProduct,
    );

    expect(row.rate).toBe("0.00");
    expect(row.totalAmount).toBe("0.00");
    expect(row.isFree).toBe(true);
    expect(row.pricingTier).toBe("free");
    expect(row.productName).toBe("Promo Mini Pack");
    expect(row.offerNumber).toBe("OFF-2026");
  });

  it("populates, overrides, detects, and serializes sale row state cleanly in UI helpers", () => {
    const products: CatalogProductOption[] = [catalogProduct];
    let draft = createEmptySaleItem(1);

    draft = applySaleItemFieldUpdate(draft, "productId", "42", products);
    expect(draft.brand).toBe("Virat");
    expect(draft.unit).toBe("Ltr");
    expect(draft.rate).toBe("1200.00");
    expect(draft.amount).toBe("1200.00");
    expect(hasSaleItemInstanceOverride(draft, catalogProduct)).toBe(false);

    draft = applySaleItemFieldUpdate(draft, "brand", "Partner Label", products);
    draft = applySaleItemFieldUpdate(draft, "unit", "Can", products);
    draft = applySaleItemFieldUpdate(draft, "quantity", "4", products);
    draft = applySaleItemFieldUpdate(draft, "rate", "1100", products);

    expect(draft.amount).toBe("4400.00");
    expect(draft.totalPts).toBe("40.00");
    expect(hasSaleItemInstanceOverride(draft, catalogProduct)).toBe(true);

    const payload = serializeSaleItemsForApi([draft]);
    expect(payload).toEqual([
      {
        productId: 42,
        quantity: 4,
        isFree: false,
        rate: "1100",
        totalAmount: "4400.00",
        ptsPerQty: "10",
        totalPts: "40.00",
        productName: "Virat Gold Bio",
        brand: "Partner Label",
        unit: "Can",
        hsnCode: "31010099",
      },
    ]);
  });
});
