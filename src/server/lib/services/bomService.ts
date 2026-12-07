export type BomComponentEntry = {
  componentProductId: number;
  quantityPerPack: number;
};

export type SaleItemForExplosion = {
  productId: number;
  quantity: number;
  productType?: string | null;
};

export type PhysicalSkuDemand = {
  productId: number;
  quantity: number;
};

export type PricingTier = "single" | "disc" | "bulk" | "free";

/**
 * Resolves the effective pricing tier for a sale item, honoring explicit free
 * flags first, then explicit tier selection, or falling back to configured
 * bulk/disc price thresholds.
 */
export function resolvePricingTier(params: {
  isFree?: boolean;
  pricingTier?: string | null;
  rate?: number;
  discPrice?: number | null;
  bulkPrice?: number | null;
}): PricingTier {
  if (params.isFree) return "free";
  if (
    params.pricingTier === "single" ||
    params.pricingTier === "disc" ||
    params.pricingTier === "bulk" ||
    params.pricingTier === "free"
  ) {
    return params.pricingTier;
  }
  const rate = params.rate ?? 0;
  if (params.bulkPrice != null && params.bulkPrice > 0 && rate <= params.bulkPrice) {
    return "bulk";
  }
  if (params.discPrice != null && params.discPrice > 0 && rate <= params.discPrice) {
    return "disc";
  }
  return "single";
}

/**
 * Expands Combi-Pack sale items into underlying physical SKU quantities using
 * the provided BOM component map. Non-combo items (or combos without defined
 * components) pass through 1:1 to preserve backward compatibility.
 */
export function explodeSaleItemsToPhysicalSkus(
  items: SaleItemForExplosion[],
  componentMap: Map<number, BomComponentEntry[]>,
): PhysicalSkuDemand[] {
  const aggregated = new Map<number, number>();

  for (const item of items) {
    if (!item.quantity || item.quantity <= 0) continue;
    const components = componentMap.get(item.productId);
    const isCombo =
      item.productType === "combo" || (components && components.length > 0);

    if (isCombo && components && components.length > 0) {
      for (const comp of components) {
        const prev = aggregated.get(comp.componentProductId) ?? 0;
        aggregated.set(
          comp.componentProductId,
          prev + item.quantity * comp.quantityPerPack,
        );
      }
    } else {
      const prev = aggregated.get(item.productId) ?? 0;
      aggregated.set(item.productId, prev + item.quantity);
    }
  }

  return Array.from(aggregated.entries()).map(([productId, quantity]) => ({
    productId,
    quantity,
  }));
}
