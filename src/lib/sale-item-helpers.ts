export interface CatalogProductOption {
  id: number;
  name: string;
  brand?: string | null;
  category?: string | null;
  unitLabel?: string | null;
  hsnCode?: string | null;
  price?: string | number | null;
  pointsPerQty?: string | number | null;
}

export interface SaleItemDraft {
  id: number;
  productId: string;
  productName: string;
  brand: string;
  unit: string;
  hsnCode: string;
  quantity: string;
  rate: string;
  amount: string;
  ptsPerQty: string;
  totalPts: string;
}

export type SaleItemEditableField = keyof Omit<SaleItemDraft, "id">;

export function createEmptySaleItem(id = Date.now()): SaleItemDraft {
  return {
    id,
    productId: "",
    productName: "",
    brand: "",
    unit: "",
    hsnCode: "",
    quantity: "1",
    rate: "",
    amount: "",
    ptsPerQty: "",
    totalPts: "",
  };
}

export function getCatalogUnitDefault(prod?: CatalogProductOption): string {
  return prod?.unitLabel || prod?.category || "Unit";
}

export function applySaleItemFieldUpdate(
  item: SaleItemDraft,
  field: SaleItemEditableField,
  value: string,
  products: CatalogProductOption[],
): SaleItemDraft {
  const updated: SaleItemDraft = { ...item, [field]: value };

  if (field === "productId") {
    const prod = products.find((p) => p.id === parseInt(value, 10));
    if (prod) {
      updated.productName = prod.name ?? "";
      updated.brand = prod.brand ?? "";
      updated.unit = getCatalogUnitDefault(prod);
      updated.hsnCode = prod.hsnCode ?? "";
      updated.rate = prod.price?.toString() || "0";
      updated.ptsPerQty = prod.pointsPerQty?.toString() || "0";
    } else {
      updated.productName = "";
      updated.brand = "";
      updated.unit = "";
      updated.hsnCode = "";
      updated.rate = "";
      updated.ptsPerQty = "";
    }
  }

  const qty = parseFloat(updated.quantity) || 0;
  const rate = parseFloat(updated.rate) || 0;
  const pts = parseFloat(updated.ptsPerQty) || 0;

  if (field === "quantity" || field === "rate" || field === "productId") {
    updated.amount =
      updated.productId || rate > 0 ? (qty * rate).toFixed(2) : "";
  }
  if (field === "quantity" || field === "ptsPerQty" || field === "productId") {
    updated.totalPts =
      updated.productId || pts > 0 ? (qty * pts).toFixed(2) : "";
  }

  return updated;
}

export function hasSaleItemInstanceOverride(
  item: SaleItemDraft,
  prod?: CatalogProductOption,
): boolean {
  if (!prod) return false;
  const defaultUnit = getCatalogUnitDefault(prod);
  const defaultRate = parseFloat(prod.price?.toString() || "0") || 0;
  const currentRate = parseFloat(item.rate || "0") || 0;

  return (
    item.productName.trim() !== (prod.name ?? "").trim() ||
    item.brand.trim() !== (prod.brand ?? "").trim() ||
    item.unit.trim() !== defaultUnit.trim() ||
    item.hsnCode.trim() !== (prod.hsnCode ?? "").trim() ||
    Math.abs(currentRate - defaultRate) > 0.001
  );
}

export function serializeSaleItemsForApi(items: SaleItemDraft[]) {
  return items
    .filter((i) => i.productId && i.quantity)
    .map((i) => ({
      productId: parseInt(i.productId, 10),
      quantity: parseInt(i.quantity, 10),
      isFree: false,
      rate: i.rate,
      totalAmount: i.amount,
      ptsPerQty: i.ptsPerQty,
      totalPts: i.totalPts,
      productName: i.productName,
      brand: i.brand,
      unit: i.unit,
      hsnCode: i.hsnCode,
    }));
}
