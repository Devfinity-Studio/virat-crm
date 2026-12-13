"use client";

import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, RotateCcw, SlidersHorizontal, Trash2, X } from "lucide-react";
import {
  applySaleItemFieldUpdate,
  createEmptySaleItem,
  getCatalogUnitDefault,
  hasSaleItemInstanceOverride,
  serializeSaleItemsForApi,
  type CatalogProductOption,
  type SaleItemDraft,
  type SaleItemEditableField,
} from "@/lib/sale-item-helpers";

export {
  applySaleItemFieldUpdate,
  createEmptySaleItem,
  getCatalogUnitDefault,
  hasSaleItemInstanceOverride,
  serializeSaleItemsForApi,
  type CatalogProductOption,
  type SaleItemDraft,
  type SaleItemEditableField,
};

interface SaleItemsTableProps {
  saleItems: SaleItemDraft[];
  products: CatalogProductOption[];
  onUpdateItem: (id: number, field: SaleItemEditableField, value: string) => void;
  onResetItem: (id: number) => void;
  onRemoveItem: (id: number) => void;
  onClear: () => void;
  onAddRow: () => void;
  allowQuickAdd?: boolean;
  headerActions?: React.ReactNode;
}

export function SaleItemsTable({
  saleItems,
  products,
  onUpdateItem,
  onResetItem,
  onRemoveItem,
  onClear,
  onAddRow,
  allowQuickAdd = false,
  headerActions,
}: SaleItemsTableProps) {
  const [expandedRowIds, setExpandedRowIds] = useState<Record<number, boolean>>(
    {},
  );

  const toggleExpanded = (id: number) => {
    setExpandedRowIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>
            Sale Products <span className="text-red-500">*</span>
          </CardTitle>
          <p className="text-muted-foreground mt-0.5 text-xs">
            Editing Brand, Unit, Rate, Amount, Name, HSN, or Points here applies
            only to this sale entry and does not change the product catalog.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {headerActions}
          <Button type="button" variant="outline" size="sm" onClick={onClear}>
            <X className="mr-1 h-4 w-4 text-red-500" /> Clear
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onAddRow}>
            <Plus className="mr-1 h-4 w-4 text-green-500" /> Add Row
          </Button>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="w-10 rounded-tl-md p-3 text-center font-medium">
                Sl
              </th>
              <th className="min-w-[200px] p-3 font-medium">Main Product</th>
              <th className="w-32 p-3 font-medium">Brand</th>
              <th className="w-28 p-3 font-medium">Unit</th>
              <th className="w-24 p-3 text-right font-medium">Qty</th>
              <th className="w-28 p-3 text-right font-medium">Rate</th>
              <th className="w-32 p-3 text-right font-medium">Amount</th>
              <th className="w-24 p-3 text-right font-medium">TotalPts</th>
              <th className="w-20 rounded-tr-md p-3 text-center font-medium">
                Edit/Del
              </th>
            </tr>
          </thead>
          <tbody>
            {saleItems.map((item, idx) => {
              const matchedProd = products.find(
                (p) => p.id === parseInt(item.productId, 10),
              );
              const isCustomized = hasSaleItemInstanceOverride(item, matchedProd);
              const isExpanded = Boolean(expandedRowIds[item.id]);

              return (
                <React.Fragment key={item.id}>
                  <tr className="border-b">
                    <td className="p-2 text-center font-medium">{idx + 1}</td>
                    <td className="p-2">
                      <select
                        value={item.productId}
                        onChange={(e) =>
                          onUpdateItem(item.id, "productId", e.target.value)
                        }
                        className="border-input bg-background focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 py-1 text-sm font-medium shadow-sm transition-colors focus-visible:ring-1 focus-visible:outline-none"
                      >
                        <option value="">Select Product...</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (₹{p.price})
                          </option>
                        ))}
                        {allowQuickAdd && (
                          <option
                            value="__NEW__"
                            className="font-bold text-blue-600"
                          >
                            + Add New Product...
                          </option>
                        )}
                      </select>
                      {isCustomized && (
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-amber-700">
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium">
                            Instance override
                          </span>
                          <button
                            type="button"
                            onClick={() => onResetItem(item.id)}
                            className="inline-flex items-center gap-0.5 text-slate-600 underline hover:text-slate-900"
                          >
                            <RotateCcw className="h-3 w-3" /> Reset
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.brand}
                        onChange={(e) =>
                          onUpdateItem(item.id, "brand", e.target.value)
                        }
                        placeholder={matchedProd?.brand || "Brand"}
                        aria-label={`Row ${idx + 1} brand`}
                        className="h-9 text-xs"
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.unit}
                        onChange={(e) =>
                          onUpdateItem(item.id, "unit", e.target.value)
                        }
                        placeholder={getCatalogUnitDefault(matchedProd)}
                        aria-label={`Row ${idx + 1} unit`}
                        className="h-9 text-center text-xs"
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          onUpdateItem(item.id, "quantity", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} quantity`}
                        className="h-9 text-right"
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.rate}
                        onChange={(e) =>
                          onUpdateItem(item.id, "rate", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} rate`}
                        className="h-9 text-right font-medium"
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.amount}
                        onChange={(e) =>
                          onUpdateItem(item.id, "amount", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} amount`}
                        className="h-9 text-right font-bold text-slate-900"
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.totalPts}
                        onChange={(e) =>
                          onUpdateItem(item.id, "totalPts", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} total points`}
                        className="h-9 text-right"
                      />
                    </td>
                    <td className="p-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          type="button"
                          variant={isExpanded ? "secondary" : "ghost"}
                          size="icon"
                          title="Customize product name, HSN, and points for this sale"
                          className="h-8 w-8 text-slate-600"
                          onClick={() => toggleExpanded(item.id)}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-500"
                          disabled={saleItems.length <= 1}
                          onClick={() => onRemoveItem(item.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="border-b bg-slate-50/80">
                      <td />
                      <td colSpan={8} className="px-2 py-2.5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label className="text-muted-foreground mb-1 block text-[11px] font-medium">
                              Display Product Name (This Sale Only)
                            </label>
                            <Input
                              value={item.productName}
                              onChange={(e) =>
                                onUpdateItem(
                                  item.id,
                                  "productName",
                                  e.target.value,
                                )
                              }
                              placeholder={matchedProd?.name || "Custom name"}
                              className="h-8 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-muted-foreground mb-1 block text-[11px] font-medium">
                              HSN Code (This Sale Only)
                            </label>
                            <Input
                              value={item.hsnCode}
                              onChange={(e) =>
                                onUpdateItem(item.id, "hsnCode", e.target.value)
                              }
                              placeholder={matchedProd?.hsnCode || "HSN Code"}
                              className="h-8 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-muted-foreground mb-1 block text-[11px] font-medium">
                              Points per Unit (Pts/Qty)
                            </label>
                            <Input
                              value={item.ptsPerQty}
                              onChange={(e) =>
                                onUpdateItem(
                                  item.id,
                                  "ptsPerQty",
                                  e.target.value,
                                )
                              }
                              placeholder={
                                matchedProd?.pointsPerQty?.toString() || "0"
                              }
                              className="h-8 bg-white text-right text-xs"
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
