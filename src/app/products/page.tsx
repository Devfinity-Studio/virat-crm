"use client";

import { useState, useMemo } from "react";
import { FeatureGate } from "@/app/_components/auth/FeatureGate";
import { DashboardLayout } from "@/app/_components/layout/DashboardLayout";
import { QuickAddProductModal } from "@/app/_components/inventory/QuickAddProductModal";
import { api } from "@/trpc/react";
import {
  Package,
  Plus,
  Search,
  Tag,
  Layers,
  Edit2,
  RefreshCw,
  Coins,
  ShieldAlert,
  X,
  Loader2,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/app-skeletons";

type Product = {
  id: number;
  name: string;
  sku: string;
  price: string;
  discPrice?: string | null;
  bulkPrice?: string | null;
  productType?: string;
  unitLabel?: string | null;
  category?: string | null;
  brand?: string | null;
  hsnCode?: string | null;
  minThreshold?: number | null;
  pointsPerQty?: string | null;
  components?: {
    componentProductId: number;
    quantityPerPack: number;
    componentName?: string;
    componentSku?: string;
  }[];
};

export default function ProductsPage() {
  const { data: user } = api.users.getMe.useQuery();
  const utils = api.useUtils();

  const {
    data: products = [],
    isLoading,
    isRefetching,
    refetch,
  } = api.inventory.getProducts.useQuery();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedBrand, setSelectedBrand] = useState<string>("ALL");

  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Edit form state
  const [editForm, setEditForm] = useState({
    name: "",
    sku: "",
    brand: "",
    category: "",
    price: "",
    discPrice: "",
    bulkPrice: "",
    productType: "single" as "single" | "plant" | "combo",
    unitLabel: "",
    pointsPerQty: "",
    minThreshold: "",
    hsnCode: "",
  });
  const [editBomComponents, setEditBomComponents] = useState<
    { componentProductId: number; quantityPerPack: number }[]
  >([]);

  const isManagerOrAdmin =
    user?.role === "Admin" ||
    user?.role === "Developer" ||
    user?.role === "Manager";

  const updateProductMutation = api.inventory.updateProduct.useMutation({
    onSuccess: async () => {
      toast.success("Product updated successfully!");
      setEditingProduct(null);
      await utils.inventory.getProducts.invalidate();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to update product");
    },
  });

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setEditForm({
      name: p.name || "",
      sku: p.sku || "",
      brand: p.brand || "",
      category: p.category || "",
      price: p.price || "0",
      discPrice: p.discPrice || "",
      bulkPrice: p.bulkPrice || "",
      productType:
        (p.productType as "single" | "plant" | "combo" | undefined) || "single",
      unitLabel: p.unitLabel || "",
      pointsPerQty: p.pointsPerQty || "0",
      minThreshold: p.minThreshold?.toString() || "10",
      hsnCode: p.hsnCode || "",
    });
    setEditBomComponents(
      p.components?.map((c) => ({
        componentProductId: c.componentProductId,
        quantityPerPack: c.quantityPerPack,
      })) ?? [],
    );
  };

  const handleUpdateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const priceNum = parseFloat(editForm.price);
    if (!editForm.name.trim()) {
      toast.error("Product name cannot be empty");
      return;
    }
    if (isNaN(priceNum) || priceNum < 0) {
      toast.error("Valid price is required");
      return;
    }

    updateProductMutation.mutate({
      id: editingProduct.id,
      name: editForm.name.trim(),
      sku: editForm.sku.trim() || undefined,
      brand: editForm.brand.trim() || undefined,
      category: editForm.category.trim() || undefined,
      hsnCode: editForm.hsnCode.trim() || undefined,
      price: priceNum,
      discPrice: editForm.discPrice ? parseFloat(editForm.discPrice) : null,
      bulkPrice: editForm.bulkPrice ? parseFloat(editForm.bulkPrice) : null,
      productType: editForm.productType,
      unitLabel: editForm.unitLabel.trim() || null,
      pointsPerQty: editForm.pointsPerQty ? parseFloat(editForm.pointsPerQty) : 0,
      minThreshold: editForm.minThreshold ? parseInt(editForm.minThreshold, 10) : 10,
      components:
        editForm.productType === "combo"
          ? editBomComponents.filter((c) => c.componentProductId > 0)
          : [],
    });
  };

  // Derive unique categories and brands for filter pills
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort();
  }, [products]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.brand?.trim()) set.add(p.brand.trim());
    });
    return Array.from(set).sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q));

      const matchesCat =
        selectedCategory === "ALL" || p.category === selectedCategory;
      const matchesBrand =
        selectedBrand === "ALL" || p.brand === selectedBrand;

      return matchesSearch && matchesCat && matchesBrand;
    });
  }, [products, searchQuery, selectedCategory, selectedBrand]);

  return (
    <FeatureGate featureKey="sales">
      <DashboardLayout>
        <div className="min-h-screen bg-slate-50/50 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
                    <Package className="h-6 w-6" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                      Product Master
                    </h1>
                    <p className="text-sm font-medium text-slate-500">
                      Manage product catalog, SKUs, pricing & loyalty points
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                  disabled={isLoading || isRefetching}
                  className="h-11 rounded-xl border-slate-200 bg-white px-3.5 text-slate-700 hover:bg-slate-50 hover:text-slate-900 shadow-xs"
                >
                  <RefreshCw
                    className={`h-4 w-4 mr-2 ${isRefetching ? "animate-spin" : ""}`}
                  />
                  Refresh
                </Button>

                <Button
                  onClick={() => setIsQuickAddOpen(true)}
                  className="h-12 min-h-[48px] rounded-xl bg-blue-600 px-5 font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 active:scale-98 transition-all"
                >
                  <Plus className="mr-2 h-5 w-5" />
                  Add New Product
                </Button>
              </div>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Package className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Total Products
                    </p>
                    <p className="text-xl font-bold text-slate-900">
                      {products.length}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Tag className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Categories
                    </p>
                    <p className="text-xl font-bold text-slate-900">
                      {categories.length}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Brands
                    </p>
                    <p className="text-xl font-bold text-slate-900">
                      {brands.length}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Coins className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      With Points
                    </p>
                    <p className="text-xl font-bold text-slate-900">
                      {products.filter((p) => Number(p.pointsPerQty) > 0).length}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Search by product name, SKU, brand, or category..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-11 rounded-xl border-slate-200 bg-slate-50/50 pl-10 pr-10 text-sm focus:border-blue-500 focus:bg-white"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Clear filters button if active */}
                {(searchQuery || selectedCategory !== "ALL" || selectedBrand !== "ALL") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("ALL");
                      setSelectedBrand("ALL");
                    }}
                    className="h-11 rounded-xl text-slate-500 hover:text-slate-900"
                  >
                    Reset Filters
                  </Button>
                )}
              </div>

              {/* Category Pills */}
              {categories.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5 no-scrollbar text-xs">
                  <span className="font-semibold text-slate-400 whitespace-nowrap">
                    Category:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("ALL")}
                    className={`rounded-lg px-3 py-1.5 font-medium transition-all whitespace-nowrap ${
                      selectedCategory === "ALL"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    All
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`rounded-lg px-3 py-1.5 font-medium transition-all whitespace-nowrap ${
                        selectedCategory === cat
                          ? "bg-blue-600 text-white shadow-xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Products Catalog Display */}
            {isLoading ? (
              <TableSkeleton rows={6} cols={7} />
            ) : filteredProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <Package className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">
                  No products found
                </h3>
                <p className="mt-1 text-sm text-slate-500 max-w-sm">
                  {searchQuery || selectedCategory !== "ALL" || selectedBrand !== "ALL"
                    ? "Try adjusting your search terms or filters to find the products."
                    : "No products exist in your catalog yet. Click below to add your first product."}
                </p>
                <div className="mt-6">
                  <Button
                    onClick={() => setIsQuickAddOpen(true)}
                    className="h-11 rounded-xl bg-blue-600 px-4 text-white hover:bg-blue-700"
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Add Product Now
                  </Button>
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-slate-50/75">
                      <TableRow>
                        <TableHead className="px-6 py-3.5">Product Details</TableHead>
                        <TableHead className="px-6 py-3.5">SKU</TableHead>
                        <TableHead className="px-6 py-3.5">Category</TableHead>
                        <TableHead className="px-6 py-3.5 text-right">Unit Price</TableHead>
                        <TableHead className="px-6 py-3.5 text-right">Points / Qty</TableHead>
                        <TableHead className="px-6 py-3.5 text-right">Min Threshold</TableHead>
                        <TableHead className="px-6 py-3.5 text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProducts.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="px-6 py-4">
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-900">
                                {p.name}
                              </span>
                              {p.brand && (
                                <span className="text-xs font-medium text-[#2563EB]">
                                  {p.brand}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="px-6 py-4">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
                              {p.sku}
                            </span>
                          </TableCell>
                          <TableCell className="px-6 py-4">
                            {p.category ? (
                              <Badge
                                variant="secondary"
                                className="border border-emerald-100 bg-emerald-50 text-xs font-semibold text-emerald-700"
                              >
                                {p.category}
                              </Badge>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </TableCell>
                          <TableCell className="px-6 py-4 text-right font-bold text-slate-900 tabular-nums">
                            ₹{parseFloat(p.price || "0").toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </TableCell>
                          <TableCell className="px-6 py-4 text-right tabular-nums">
                            {Number(p.pointsPerQty) > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200/50 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
                                <Coins className="h-3 w-3" />
                                {p.pointsPerQty}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </TableCell>
                          <TableCell className="px-6 py-4 text-right text-slate-600 tabular-nums">
                            {p.minThreshold ?? 10}
                          </TableCell>
                          <TableCell className="px-6 py-4 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(p)}
                              className="h-8 w-8 rounded-lg p-0 text-slate-400 hover:bg-blue-50 hover:text-[#2563EB]"
                              title="Edit product"
                            >
                              <Edit2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile Card View */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="p-4 space-y-3 hover:bg-slate-50/50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-slate-900 text-base leading-snug">
                            {p.name}
                          </h4>
                          {p.brand && (
                            <p className="text-xs font-semibold text-blue-600">
                              {p.brand}
                            </p>
                          )}
                          <p className="font-mono text-xs text-slate-500 mt-0.5">
                            SKU: {p.sku}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(p)}
                          className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-600 hover:text-blue-600"
                        >
                          <Edit2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <div className="flex items-center gap-2">
                          {p.category && (
                            <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-100">
                              {p.category}
                            </span>
                          )}
                          {Number(p.pointsPerQty) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
                              <Coins className="h-3 w-3" />
                              {p.pointsPerQty} pts
                            </span>
                          )}
                        </div>

                        <div className="text-right">
                          <span className="text-base font-extrabold text-slate-900">
                            ₹{parseFloat(p.price || "0").toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Quick Add Product Modal */}
        <QuickAddProductModal
          isOpen={isQuickAddOpen}
          onClose={() => setIsQuickAddOpen(false)}
        />

        {/* Edit Product Dialog */}
        <Dialog
          open={!!editingProduct}
          onOpenChange={(open) => {
            if (!open) setEditingProduct(null);
          }}
        >
          <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto p-0">
            <DialogHeader className="border-b border-slate-100 bg-slate-50/80 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-xs">
                  <Edit2 className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-slate-900">
                    Edit Product
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Update product details, pricing, and point incentives
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            {editingProduct && !isManagerOrAdmin ? (
                <div className="p-6 text-center space-y-3">
                  <ShieldAlert className="h-10 w-10 text-amber-500 mx-auto" />
                  <h3 className="font-bold text-slate-900">Permission Required</h3>
                  <p className="text-sm text-slate-500">
                    Only Managers and Admins can update existing products. Please contact your administrator.
                  </p>
                  <Button
                    onClick={() => setEditingProduct(null)}
                    className="w-full mt-4"
                  >
                    Close
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleUpdateSubmit} className="p-6 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-name" className="text-xs font-bold text-slate-700">
                      Product Name *
                    </Label>
                    <Input
                      id="edit-name"
                      value={editForm.name}
                      onChange={(e) =>
                        setEditForm({ ...editForm, name: e.target.value })
                      }
                      className="h-10 rounded-xl"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-sku" className="text-xs font-bold text-slate-700">
                        SKU / Code
                      </Label>
                      <Input
                        id="edit-sku"
                        value={editForm.sku}
                        onChange={(e) =>
                          setEditForm({ ...editForm, sku: e.target.value })
                        }
                        className="h-10 rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-brand" className="text-xs font-bold text-slate-700">
                        Brand / Line
                      </Label>
                      <Input
                        id="edit-brand"
                        value={editForm.brand}
                        onChange={(e) =>
                          setEditForm({ ...editForm, brand: e.target.value })
                        }
                        className="h-10 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-category" className="text-xs font-bold text-slate-700">
                        Category / Form
                      </Label>
                      <Input
                        id="edit-category"
                        value={editForm.category}
                        onChange={(e) =>
                          setEditForm({ ...editForm, category: e.target.value })
                        }
                        className="h-10 rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-price" className="text-xs font-bold text-slate-700">
                        Base Price (₹) *
                      </Label>
                      <Input
                        id="edit-price"
                        type="number"
                        step="0.01"
                        min="0"
                        value={editForm.price}
                        onChange={(e) =>
                          setEditForm({ ...editForm, price: e.target.value })
                        }
                        className="h-10 rounded-xl font-bold"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-points" className="text-xs font-bold text-slate-700">
                        Points per Qty
                      </Label>
                      <Input
                        id="edit-points"
                        type="number"
                        step="0.01"
                        min="0"
                        value={editForm.pointsPerQty}
                        onChange={(e) =>
                          setEditForm({ ...editForm, pointsPerQty: e.target.value })
                        }
                        className="h-10 rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-threshold" className="text-xs font-bold text-slate-700">
                        Min Threshold Alert
                      </Label>
                      <Input
                        id="edit-threshold"
                        type="number"
                        min="0"
                        value={editForm.minThreshold}
                        onChange={(e) =>
                          setEditForm({ ...editForm, minThreshold: e.target.value })
                        }
                        className="h-10 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">
                        Product Classification
                      </Label>
                      <Select
                        value={editForm.productType}
                        onValueChange={(v) =>
                          setEditForm({
                            ...editForm,
                            productType: v as "single" | "plant" | "combo",
                          })
                        }
                      >
                        <SelectTrigger className="h-10 w-full rounded-xl bg-white text-sm">
                          <SelectValue placeholder="Classification" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="single">Single Product</SelectItem>
                          <SelectItem value="plant">Plant Variety</SelectItem>
                          <SelectItem value="combo">Combination Pack (BOM)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">
                        Unit Label
                      </Label>
                      <Input
                        value={editForm.unitLabel}
                        onChange={(e) =>
                          setEditForm({ ...editForm, unitLabel: e.target.value })
                        }
                        placeholder="e.g. 1 Ltr / 25 Kg"
                        className="h-10 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">
                        Disc Tier Price (₹)
                      </Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={editForm.discPrice}
                        onChange={(e) =>
                          setEditForm({ ...editForm, discPrice: e.target.value })
                        }
                        className="h-10 rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">
                        Bulk Tier Price (₹)
                      </Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={editForm.bulkPrice}
                        onChange={(e) =>
                          setEditForm({ ...editForm, bulkPrice: e.target.value })
                        }
                        className="h-10 rounded-xl"
                      />
                    </div>
                  </div>

                  {editForm.productType === "combo" && (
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
                            setEditBomComponents([
                              ...editBomComponents,
                              { componentProductId: 0, quantityPerPack: 1 },
                            ])
                          }
                          className="h-7 px-2 text-xs"
                        >
                          <Plus className="mr-1 h-3 w-3" /> Add Item
                        </Button>
                      </div>
                      {editBomComponents.map((comp, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Select
                            value={
                              comp.componentProductId > 0
                                ? String(comp.componentProductId)
                                : undefined
                            }
                            onValueChange={(val) => {
                              const next = [...editBomComponents];
                              next[idx] = {
                                ...comp,
                                componentProductId: Number(val),
                              };
                              setEditBomComponents(next);
                            }}
                          >
                            <SelectTrigger className="h-9 flex-1 bg-white text-xs">
                              <SelectValue placeholder="Select physical SKU..." />
                            </SelectTrigger>
                            <SelectContent>
                              {products
                                .filter(
                                  (p) =>
                                    editingProduct &&
                                    p.id !== editingProduct.id &&
                                    p.productType !== "combo",
                                )
                                .map((p) => (
                                  <SelectItem key={p.id} value={String(p.id)}>
                                    {p.name} ({p.sku})
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                          <Input
                            type="number"
                            min="1"
                            value={comp.quantityPerPack}
                            onChange={(e) => {
                              const next = [...editBomComponents];
                              next[idx] = {
                                ...comp,
                                quantityPerPack: Math.max(
                                  1,
                                  Number(e.target.value),
                                ),
                              };
                              setEditBomComponents(next);
                            }}
                            className="h-9 w-20 bg-white text-right text-xs"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setEditBomComponents(
                                editBomComponents.filter((_, i) => i !== idx),
                              )
                            }
                            className="h-9 px-2 text-red-500"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingProduct(null)}
                      className="h-10 rounded-xl px-4"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={updateProductMutation.isPending}
                      className="h-10 rounded-xl bg-blue-600 px-5 text-white hover:bg-blue-700"
                    >
                      {updateProductMutation.isPending ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <Check className="mr-2 h-4 w-4" />
                          Save Changes
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              )}
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </FeatureGate>
  );
}

