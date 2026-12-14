"use client";

import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import {
  Check,
  ChevronsUpDown,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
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
  const [openRowPickerId, setOpenRowPickerId] = useState<number | null>(null);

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
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="w-10 text-center">Sl</TableHead>
              <TableHead className="min-w-[220px]">Main Product</TableHead>
              <TableHead className="w-32">Brand</TableHead>
              <TableHead className="w-28">Unit</TableHead>
              <TableHead className="w-24 text-right">Qty</TableHead>
              <TableHead className="w-28 text-right">Rate</TableHead>
              <TableHead className="w-32 text-right">Amount</TableHead>
              <TableHead className="w-24 text-right">TotalPts</TableHead>
              <TableHead className="w-20 text-center">Edit/Del</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {saleItems.map((item, idx) => {
              const matchedProd = products.find(
                (p) => p.id === parseInt(item.productId, 10),
              );
              const isCustomized = hasSaleItemInstanceOverride(item, matchedProd);
              const isExpanded = Boolean(expandedRowIds[item.id]);

              return (
                <React.Fragment key={item.id}>
                  <TableRow>
                    <TableCell className="text-center font-medium tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell>
                      <Popover
                        open={openRowPickerId === item.id}
                        onOpenChange={(isOpen) =>
                          setOpenRowPickerId(isOpen ? item.id : null)
                        }
                      >
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            role="combobox"
                            className="h-9 w-full justify-between px-3 text-left text-sm font-medium"
                          >
                            <span className="truncate">
                              {matchedProd
                                ? `${matchedProd.name} (₹${matchedProd.price})`
                                : "Select Product..."}
                            </span>
                            <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-72 p-0">
                          <Command>
                            <CommandInput placeholder="Search product or price..." />
                            <CommandList>
                              <CommandEmpty>No product found.</CommandEmpty>
                              <CommandGroup>
                                {products.map((p) => (
                                  <CommandItem
                                    key={p.id}
                                    value={`${p.name} ${p.brand ?? ""} ${p.price}`}
                                    onSelect={() => {
                                      onUpdateItem(item.id, "productId", String(p.id));
                                      setOpenRowPickerId(null);
                                    }}
                                    className="cursor-pointer justify-between text-xs"
                                  >
                                    <span className="truncate">
                                      {p.name} (₹{p.price})
                                    </span>
                                    <Check
                                      className={cn(
                                        "h-3.5 w-3.5 shrink-0 text-[#2563EB]",
                                        item.productId === String(p.id)
                                          ? "opacity-100"
                                          : "opacity-0",
                                      )}
                                    />
                                  </CommandItem>
                                ))}
                                {allowQuickAdd && (
                                  <CommandItem
                                    value="__NEW__ Add New Product"
                                    onSelect={() => {
                                      onUpdateItem(item.id, "productId", "__NEW__");
                                      setOpenRowPickerId(null);
                                    }}
                                    className="cursor-pointer font-semibold text-[#2563EB]"
                                  >
                                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                                    Add New Product...
                                  </CommandItem>
                                )}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                      {isCustomized && (
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-amber-700">
                          <Badge
                            variant="secondary"
                            className="bg-amber-100 px-1.5 py-0 text-[10px] font-medium text-amber-800"
                          >
                            Instance override
                          </Badge>
                          <button
                            type="button"
                            onClick={() => onResetItem(item.id)}
                            className="inline-flex items-center gap-0.5 text-slate-600 underline hover:text-slate-900"
                          >
                            <RotateCcw className="h-3 w-3" /> Reset
                          </button>
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Input
                        value={item.brand}
                        onChange={(e) =>
                          onUpdateItem(item.id, "brand", e.target.value)
                        }
                        placeholder={matchedProd?.brand || "Brand"}
                        aria-label={`Row ${idx + 1} brand`}
                        className="h-9 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={item.unit}
                        onChange={(e) =>
                          onUpdateItem(item.id, "unit", e.target.value)
                        }
                        placeholder={getCatalogUnitDefault(matchedProd)}
                        aria-label={`Row ${idx + 1} unit`}
                        className="h-9 text-center text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          onUpdateItem(item.id, "quantity", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} quantity`}
                        className="h-9 text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={item.rate}
                        onChange={(e) =>
                          onUpdateItem(item.id, "rate", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} rate`}
                        className="h-9 text-right font-medium tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={item.amount}
                        onChange={(e) =>
                          onUpdateItem(item.id, "amount", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} amount`}
                        className="h-9 text-right font-bold text-slate-900 tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={item.totalPts}
                        onChange={(e) =>
                          onUpdateItem(item.id, "totalPts", e.target.value)
                        }
                        aria-label={`Row ${idx + 1} total points`}
                        className="h-9 text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell className="text-center">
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
                    </TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow className="bg-slate-50/80">
                      <TableCell />
                      <TableCell colSpan={8} className="px-2 py-2.5">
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
                              className="h-8 bg-white text-right text-xs tabular-nums"
                            />
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
