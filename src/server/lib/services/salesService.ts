import { sql, inArray } from "drizzle-orm";
import { inventory, productComponents, products } from "@/server/db/schema";
import { checkAndNotifyLowStock } from "@/server/lib/alerts";
import {
  explodeSaleItemsToPhysicalSkus,
  resolvePricingTier,
  type BomComponentEntry,
  type PhysicalSkuDemand,
} from "./bomService";

export interface SaleItemOverrideInput {
  productId: number;
  quantity: number;
  isFree?: boolean;
  pricingTier?: "single" | "disc" | "bulk" | "free";
  ptsPerQty?: string;
  totalPts?: string;
  offerNumber?: string;
  rate?: string;
  totalAmount?: string;
  productName?: string;
  brand?: string;
  unit?: string;
  hsnCode?: string;
}

export interface ProductCatalogSnapshot {
  name?: string | null;
  brand?: string | null;
  unitLabel?: string | null;
  category?: string | null;
  hsnCode?: string | null;
  price?: string | number | null;
  discPrice?: string | number | null;
  bulkPrice?: string | number | null;
}

function normalizeTextOverride(
  overrideValue: string | undefined,
  catalogDefault: string | null | undefined,
): string | null {
  if (overrideValue === undefined) return null;
  const trimmed = overrideValue.trim();
  if (!trimmed) return null;
  const baseline = (catalogDefault ?? "").trim();
  return trimmed !== baseline ? trimmed : null;
}

function normalizeOptionalNumericString(
  val: string | undefined,
): string | undefined {
  if (val === undefined) return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? trimmed : undefined;
}

/**
 * Resolves a sale item row for persistence, preserving per-instance overrides
 * (name, brand, unit, HSN code, rate, amount) without mutating the catalog product.
 */
export function resolveSaleItemInsert(
  saleId: number,
  item: SaleItemOverrideInput,
  product?: ProductCatalogSnapshot | null,
) {
  const isFree = Boolean(item.isFree);
  const catalogRate = parseFloat(String(product?.price ?? "0")) || 0;
  const parsedRate =
    item.rate !== undefined && item.rate.trim() !== ""
      ? Number(item.rate)
      : NaN;
  const rate = isFree
    ? 0
    : Number.isFinite(parsedRate) && parsedRate >= 0
      ? parsedRate
      : catalogRate;

  const parsedTotal =
    item.totalAmount !== undefined && item.totalAmount.trim() !== ""
      ? Number(item.totalAmount)
      : NaN;
  const totalAmount = isFree
    ? 0
    : Number.isFinite(parsedTotal) && parsedTotal >= 0
      ? parsedTotal
      : rate * item.quantity;

  const unitBaseline = product?.unitLabel || product?.category || "Unit";

  return {
    saleId,
    productId: item.productId,
    productName: normalizeTextOverride(item.productName, product?.name),
    brand: normalizeTextOverride(item.brand, product?.brand),
    unit: normalizeTextOverride(item.unit, unitBaseline),
    hsnCode: normalizeTextOverride(item.hsnCode, product?.hsnCode),
    quantity: item.quantity,
    rate: rate.toFixed(2),
    totalAmount: totalAmount.toFixed(2),
    ptsPerQty: normalizeOptionalNumericString(item.ptsPerQty),
    totalPts: normalizeOptionalNumericString(item.totalPts),
    offerNumber: item.offerNumber?.trim() || undefined,
    isFree,
    pricingTier: resolvePricingTier({
      isFree,
      pricingTier: item.pricingTier,
      rate,
      discPrice:
        product?.discPrice != null
          ? parseFloat(String(product.discPrice))
          : null,
      bulkPrice:
        product?.bulkPrice != null
          ? parseFloat(String(product.bulkPrice))
          : null,
    }),
  };
}

export interface SaleItemQuantityInput {
  quantity: number;
  isFree?: boolean;
}

export interface SaleQuantitiesResult {
  mainQty: number;
  freeQty: number;
  totalQty: number;
}

export interface SaleBalanceInput {
  invoiceAmount?: string | number | null;
  advancePaymentAmount?: string | number | null;
  receivedAmount?: string | number | null;
}

/**
 * Calculates main, free, and total quantities from line items.
 */
export function calculateSaleQuantities(
  items: SaleItemQuantityInput[],
): SaleQuantitiesResult {
  let mainQty = 0;
  let freeQty = 0;

  for (const item of items) {
    if (item.isFree) {
      freeQty += item.quantity;
    } else {
      mainQty += item.quantity;
    }
  }

  return {
    mainQty,
    freeQty,
    totalQty: mainQty + freeQty,
  };
}

/**
 * Calculates remaining balance amount as (invoiceAmount - advancePaymentAmount - receivedAmount).
 */
export function calculateSaleBalance(input: SaleBalanceInput): string {
  const invoiceAmt = parseFloat(String(input.invoiceAmount ?? "0")) || 0;
  const advanceAmt =
    parseFloat(String(input.advancePaymentAmount ?? "0")) || 0;
  const receivedAmt = parseFloat(String(input.receivedAmount ?? "0")) || 0;

  const balance = invoiceAmt - advanceAmt - receivedAmt;
  return balance.toFixed(2);
}

/**
 * Generates the next sequential invoice/transaction ID.
 * Defaults to "INV-00001" if no prior invoice exists.
 */
export function generateNextInvoiceId(
  lastTransactionNumber?: string | null,
): string {
  if (!lastTransactionNumber || !lastTransactionNumber.trim()) {
    return "INV-00001";
  }

  const trimmed = lastTransactionNumber.trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (match && match[1] !== undefined && match[2] !== undefined) {
    const prefix = match[1];
    const numDigits = match[2];
    const num = parseInt(numDigits, 10);
    const nextNum = num + 1;

    // Preserve zero-padding or enforce min 5 digits for INV- prefix
    const padLength =
      prefix.toUpperCase().startsWith("INV") || numDigits.startsWith("0")
        ? Math.max(5, numDigits.length)
        : numDigits.length;

    return `${prefix}${String(nextNum).padStart(padLength, "0")}`;
  }

  return `${trimmed}-00001`;
}

/**
 * Resolves sale line items into physical SKU quantities by expanding any
 * Combi-Pack products via `product_component` BOM entries.
 */
export async function resolveExplodedStockItems(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  items: { productId: number; quantity: number }[],
): Promise<PhysicalSkuDemand[]> {
  if (items.length === 0) return [];
  const productIds = Array.from(new Set(items.map((i) => i.productId)));

  if (!tx?.query?.productComponents || !tx?.query?.products) {
    return items.map((i) => ({ productId: i.productId, quantity: i.quantity }));
  }

  const [productRows, componentRows] = await Promise.all([
    tx.query.products.findMany({
      where: inArray(products.id, productIds),
      columns: { id: true, productType: true },
    }),
    tx.query.productComponents.findMany({
      where: inArray(productComponents.comboProductId, productIds),
    }),
  ]);

  const typeMap = new Map<number, string>(
    (productRows as { id: number; productType: string }[]).map((p) => [
      p.id,
      p.productType,
    ]),
  );

  const componentMap = new Map<number, BomComponentEntry[]>();
  for (const row of componentRows as {
    comboProductId: number;
    componentProductId: number;
    quantityPerPack: number;
  }[]) {
    const list = componentMap.get(row.comboProductId) ?? [];
    list.push({
      componentProductId: row.componentProductId,
      quantityPerPack: row.quantityPerPack,
    });
    componentMap.set(row.comboProductId, list);
  }

  return explodeSaleItemsToPhysicalSkus(
    items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      productType: typeMap.get(item.productId) ?? "single",
    })),
    componentMap,
  );
}

/**
 * Deducts stock from branch inventory (BOM-exploded for Combi Packs) and triggers low stock alerts.
 */
export async function decrementInventoryStock(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  branchId: number,
  items: { productId: number; quantity: number }[],
): Promise<PhysicalSkuDemand[]> {
  const physicalItems = (await resolveExplodedStockItems(tx, items)).filter(
    (item) => item.quantity > 0,
  );
  if (physicalItems.length === 0) return physicalItems;

  await Promise.all(
    physicalItems.map((item) =>
      tx
        .insert(inventory)
        .values({
          productId: item.productId,
          branchId,
          quantity: -item.quantity,
        })
        .onConflictDoUpdate({
          target: [inventory.productId, inventory.branchId],
          set: { quantity: sql`${inventory.quantity} - ${item.quantity}` },
        }),
    ),
  );

  await Promise.allSettled(
    physicalItems.map((item) => checkAndNotifyLowStock(tx, branchId, item.productId)),
  );

  return physicalItems;
}

/**
 * Restores stock back to branch inventory (BOM-exploded for Combi Packs, used during sale updates or cancellations).
 */
export async function restoreInventoryStock(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  branchId: number,
  items: { productId: number; quantity: number }[],
): Promise<PhysicalSkuDemand[]> {
  const physicalItems = (await resolveExplodedStockItems(tx, items)).filter(
    (item) => item.quantity > 0,
  );
  if (physicalItems.length === 0) return physicalItems;

  await Promise.all(
    physicalItems.map((item) =>
      tx
        .insert(inventory)
        .values({
          productId: item.productId,
          branchId,
          quantity: item.quantity,
        })
        .onConflictDoUpdate({
          target: [inventory.productId, inventory.branchId],
          set: { quantity: sql`${inventory.quantity} + ${item.quantity}` },
        }),
    ),
  );

  return physicalItems;
}
