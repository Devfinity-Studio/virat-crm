"use client";

import React, { useState } from "react";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import { Loader2, Plus, PackagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface QuickAddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductCreated?: (product: {
    id: number;
    name: string;
    sku: string;
    price: string;
    brand?: string | null;
    category?: string | null;
    unitLabel?: string | null;
    hsnCode?: string | null;
  }) => void;
  defaultName?: string;
}

export function QuickAddProductModal({
  isOpen,
  onClose,
  onProductCreated,
  defaultName = "",
}: QuickAddProductModalProps) {
  const [name, setName] = useState(defaultName);
  const [price, setPrice] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [sku, setSku] = useState("");
  const [pointsPerQty, setPointsPerQty] = useState("");
  const [productType, setProductType] = useState<"single" | "plant" | "combo">("single");
  const [discPrice, setDiscPrice] = useState("");
  const [bulkPrice, setBulkPrice] = useState("");
  const [unitLabel, setUnitLabel] = useState("");
  const [bomComponents, setBomComponents] = useState<
    { componentProductId: number; quantityPerPack: number }[]
  >([]);

  const { data: existingProducts = [] } = api.inventory.getProducts.useQuery(
    undefined,
    { enabled: isOpen && productType === "combo" },
  );

  const utils = api.useUtils();

  const addProductMutation = api.inventory.addProduct.useMutation({
    onSuccess: async (newProduct) => {
      if (!newProduct) return;
      toast.success(`Product "${newProduct.name}" added successfully!`);
      await utils.inventory.getProducts.invalidate();
      if (onProductCreated) {
        onProductCreated({
          id: newProduct.id,
          name: newProduct.name,
          sku: newProduct.sku,
          price: newProduct.price.toString(),
          brand: newProduct.brand,
          category: newProduct.category,
          unitLabel: newProduct.unitLabel,
          hsnCode: newProduct.hsnCode,
        });
      }
      handleClose();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to create product");
    },
  });

  const handleClose = () => {
    setName("");
    setPrice("");
    setBrand("");
    setCategory("");
    setSku("");
    setPointsPerQty("");
    setProductType("single");
    setDiscPrice("");
    setBulkPrice("");
    setUnitLabel("");
    setBomComponents([]);
    onClose();
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseFloat(price);
    if (!name.trim()) {
      toast.error("Please enter a product name");
      return;
    }
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      toast.error("Please enter a valid price (>= 0)");
      return;
    }

    addProductMutation.mutate({
      name: name.trim(),
      price: parsedPrice,
      discPrice: discPrice ? parseFloat(discPrice) : null,
      bulkPrice: bulkPrice ? parseFloat(bulkPrice) : null,
      productType,
      unitLabel: unitLabel.trim() || undefined,
      brand: brand.trim() || undefined,
      category: category.trim() || undefined,
      sku: sku.trim() || undefined,
      pointsPerQty: pointsPerQty ? parseFloat(pointsPerQty) : undefined,
      components:
        productType === "combo" && bomComponents.length > 0
          ? bomComponents.filter((c) => c.componentProductId > 0)
          : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Add New Product
              </h2>
              <p className="text-xs text-slate-500">
                Quickly add product to the active inventory catalog
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Product Name */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Product Name <span className="text-red-500">*</span>
            </Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Bio-Fertilizer Organic 5L"
              className="h-11 text-sm bg-slate-50/50 focus:bg-white"
              required
              autoFocus
            />
          </div>

          {/* Grid 2 cols: Price and Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Default Price (₹) <span className="text-red-500">*</span>
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                className="h-11 text-sm bg-slate-50/50 focus:bg-white text-right font-medium"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Brand / Manufacturer
              </Label>
              <Input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Virat Bio"
                className="h-11 text-sm bg-slate-50/50 focus:bg-white"
              />
            </div>
          </div>

          {/* Grid 2 cols: Category/Unit and SKU */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Category / Unit
              </Label>
              <Input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Liquid / Bottle / Kg"
                className="h-11 text-sm bg-slate-50/50 focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>SKU Code</span>
                <span className="text-[10px] text-slate-400 font-normal">Auto if blank</span>
              </Label>
              <Input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. VRT-BIO-500"
                className="h-11 text-sm font-mono bg-slate-50/50 focus:bg-white"
              />
            </div>
          </div>

          {/* Product Type, Unit & Tier Pricing */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Product Classification
              </Label>
              <select
                value={productType}
                onChange={(e) =>
                  setProductType(e.target.value as "single" | "plant" | "combo")
                }
                className="h-11 w-full rounded-md border border-input bg-slate-50/50 px-3 text-sm focus:bg-white"
              >
                <option value="single">Single Product</option>
                <option value="plant">Plant Variety</option>
                <option value="combo">Combination Pack (BOM)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Unit Label (Optional)
              </Label>
              <Input
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="e.g. 1 Ltr / 25 Kg / Plant"
                className="h-11 text-sm bg-slate-50/50 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Disc Tier Price (₹, Optional)
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={discPrice}
                onChange={(e) => setDiscPrice(e.target.value)}
                placeholder="0.00"
                className="h-11 text-sm bg-slate-50/50 focus:bg-white text-right"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Bulk Tier Price (₹, Optional)
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={bulkPrice}
                onChange={(e) => setBulkPrice(e.target.value)}
                placeholder="0.00"
                className="h-11 text-sm bg-slate-50/50 focus:bg-white text-right"
              />
            </div>
          </div>

          {productType === "combo" && (
            <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-900">
                  Combi-Pack Physical Components (BOM)
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setBomComponents([
                      ...bomComponents,
                      { componentProductId: 0, quantityPerPack: 1 },
                    ])
                  }
                  className="h-7 px-2 text-xs"
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Item
                </Button>
              </div>
              {bomComponents.map((comp, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={comp.componentProductId}
                    onChange={(e) => {
                      const next = [...bomComponents];
                      next[idx] = {
                        ...comp,
                        componentProductId: Number(e.target.value),
                      };
                      setBomComponents(next);
                    }}
                    className="h-9 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value={0}>Select physical SKU...</option>
                    {existingProducts
                      .filter((p) => p.productType !== "combo")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                  </select>
                  <Input
                    type="number"
                    min="1"
                    value={comp.quantityPerPack}
                    onChange={(e) => {
                      const next = [...bomComponents];
                      next[idx] = {
                        ...comp,
                        quantityPerPack: Math.max(1, Number(e.target.value)),
                      };
                      setBomComponents(next);
                    }}
                    className="h-9 w-20 text-xs text-right bg-white"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setBomComponents(bomComponents.filter((_, i) => i !== idx))
                    }
                    className="h-9 px-2 text-red-500"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Points Per Quantity */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span>Points Per Quantity (Optional)</span>
              <span className="text-[10px] text-slate-400 font-normal">For commission calculation</span>
            </Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={pointsPerQty}
              onChange={(e) => setPointsPerQty(e.target.value)}
              placeholder="0.00"
              className="h-11 text-sm bg-slate-50/50 focus:bg-white text-right"
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              className="min-h-[44px] px-4 text-slate-600 hover:text-slate-800"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={addProductMutation.isPending}
              className="min-h-[44px] px-6 bg-blue-600 hover:bg-blue-700 text-white font-medium"
            >
              {addProductMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Save Product
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

