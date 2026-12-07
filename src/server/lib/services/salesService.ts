import { sql, inArray } from "drizzle-orm";
import { inventory, productComponents, products } from "@/server/db/schema";
import { checkAndNotifyLowStock } from "@/server/lib/alerts";
import {
  explodeSaleItemsToPhysicalSkus,
  type BomComponentEntry,
  type PhysicalSkuDemand,
} from "./bomService";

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
  const physicalItems = await resolveExplodedStockItems(tx, items);

  for (const item of physicalItems) {
    if (item.quantity <= 0) continue;

    await tx
      .insert(inventory)
      .values({
        productId: item.productId,
        branchId,
        quantity: -item.quantity,
      })
      .onConflictDoUpdate({
        target: [inventory.productId, inventory.branchId],
        set: { quantity: sql`${inventory.quantity} - ${item.quantity}` },
      });

    await checkAndNotifyLowStock(tx, branchId, item.productId);
  }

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
  const physicalItems = await resolveExplodedStockItems(tx, items);

  for (const item of physicalItems) {
    if (item.quantity <= 0) continue;

    await tx
      .insert(inventory)
      .values({
        productId: item.productId,
        branchId,
        quantity: item.quantity,
      })
      .onConflictDoUpdate({
        target: [inventory.productId, inventory.branchId],
        set: { quantity: sql`${inventory.quantity} + ${item.quantity}` },
      });
  }

  return physicalItems;
}
