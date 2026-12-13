"use client";

import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronDown, ChevronUp, RotateCcw } from "lucide-react";

export interface SaleFinancialsState {
  invoiceAmount: string;
  advancePaymentAmount: string;
  receivedAmount: string;
  tradeDiscount: string;
  basicInvoiceValue: string;
  cgst: string;
  sgst: string;
  igst: string;
}

export const INITIAL_SALE_FINANCIALS: SaleFinancialsState = {
  invoiceAmount: "",
  advancePaymentAmount: "0",
  receivedAmount: "0",
  tradeDiscount: "0",
  basicInvoiceValue: "0",
  cgst: "0",
  sgst: "0",
  igst: "0",
};

interface SaleFinancialsCardProps {
  mainQtyTotal: number;
  freeQtyTotal: number;
  totalQty: number;
  itemsSum: number;
  financials: SaleFinancialsState;
  isManualInvoiceAmount?: boolean;
  onChangeField: (field: keyof SaleFinancialsState, value: string) => void;
  onResetToItemsSum?: () => void;
}

export function SaleFinancialsCard({
  mainQtyTotal,
  freeQtyTotal,
  totalQty,
  itemsSum,
  financials,
  isManualInvoiceAmount = false,
  onChangeField,
  onResetToItemsSum,
}: SaleFinancialsCardProps) {
  const [showTaxes, setShowTaxes] = useState(
    Boolean(
      parseFloat(financials.tradeDiscount || "0") ||
        parseFloat(financials.basicInvoiceValue || "0") ||
        parseFloat(financials.cgst || "0") ||
        parseFloat(financials.sgst || "0") ||
        parseFloat(financials.igst || "0"),
    ),
  );

  const invoiceVal = parseFloat(financials.invoiceAmount || "0") || 0;
  const advanceVal = parseFloat(financials.advancePaymentAmount || "0") || 0;
  const receivedVal = parseFloat(financials.receivedAmount || "0") || 0;
  const balanceAmount = (invoiceVal - advanceVal - receivedVal).toFixed(2);

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex flex-col justify-end gap-8 md:flex-row md:gap-12">
          {/* Units Summary */}
          <div className="w-full space-y-2 md:w-56">
            <h3 className="text-muted-foreground mb-3 text-xs font-semibold tracking-wider uppercase">
              Units Summary
            </h3>
            <div className="flex items-center justify-between text-sm">
              <span>Main Unit:</span>
              <span className="font-medium">{mainQtyTotal}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span>Free Unit:</span>
              <span className="font-medium">{freeQtyTotal}</span>
            </div>
            <div className="flex items-center justify-between border-t pt-2 text-sm font-semibold">
              <span>Total Unit:</span>
              <span>{totalQty}</span>
            </div>
          </div>

          {/* Financials */}
          <div className="w-full space-y-2.5 md:w-80">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                Financials
              </h3>
              <button
                type="button"
                onClick={() => setShowTaxes((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800"
              >
                {showTaxes ? "Hide Taxes" : "Tax & Discount"}
                {showTaxes ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="shrink-0">Invoice Amount (₹):</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={financials.invoiceAmount}
                onChange={(e) => onChangeField("invoiceAmount", e.target.value)}
                placeholder="0.00"
                aria-label="Invoice Amount"
                className="h-8 w-36 text-right font-semibold"
              />
            </div>

            {isManualInvoiceAmount && onResetToItemsSum && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onResetToItemsSum}
                  className="h-6 px-2 text-[11px] text-amber-700 hover:text-amber-900"
                >
                  <RotateCcw className="mr-1 h-3 w-3" />
                  Use items sum (₹ {itemsSum.toFixed(2)})
                </Button>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="shrink-0">Advance Paid (₹):</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={financials.advancePaymentAmount}
                onChange={(e) =>
                  onChangeField("advancePaymentAmount", e.target.value)
                }
                placeholder="0.00"
                aria-label="Advance Payment Amount"
                className="h-8 w-36 text-right"
              />
            </div>

            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="shrink-0">Received (₹):</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={financials.receivedAmount}
                onChange={(e) =>
                  onChangeField("receivedAmount", e.target.value)
                }
                placeholder="0.00"
                aria-label="Received Amount"
                className="h-8 w-36 text-right"
              />
            </div>

            {showTaxes && (
              <div className="space-y-2 rounded-md border bg-slate-50/70 p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span>Trade Discount:</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={financials.tradeDiscount}
                    onChange={(e) =>
                      onChangeField("tradeDiscount", e.target.value)
                    }
                    className="h-7 w-28 bg-white text-right text-xs"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Basic Value:</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={financials.basicInvoiceValue}
                    onChange={(e) =>
                      onChangeField("basicInvoiceValue", e.target.value)
                    }
                    className="h-7 w-28 bg-white text-right text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="text-muted-foreground mb-0.5 block text-[10px]">
                      CGST
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={financials.cgst}
                      onChange={(e) => onChangeField("cgst", e.target.value)}
                      className="h-7 bg-white text-right text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-muted-foreground mb-0.5 block text-[10px]">
                      SGST
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={financials.sgst}
                      onChange={(e) => onChangeField("sgst", e.target.value)}
                      className="h-7 bg-white text-right text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-muted-foreground mb-0.5 block text-[10px]">
                      IGST
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={financials.igst}
                      onChange={(e) => onChangeField("igst", e.target.value)}
                      className="h-7 bg-white text-right text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="text-primary flex items-center justify-between border-t pt-2 text-lg font-bold">
              <span>Balance:</span>
              <span>₹ {balanceAmount}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
