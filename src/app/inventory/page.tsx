"use client";

import { FeatureGate } from "@/app/_components/auth/FeatureGate";
import { api } from "@/trpc/react";
import {
  Package,
  AlertTriangle,
  ArrowRightLeft,
  TrendingUp,
  Search,
  Plus,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { DashboardLayout } from "@/app/_components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/app-skeletons";

export default function InventoryPage() {
  const { data: user } = api.users.getMe.useQuery();
  const [searchQuery, setSearchQuery] = useState("");

  const {
    data: stock,
    isLoading,
    refetch,
  } = api.inventory.getBranchStock.useQuery({}, { enabled: !!user });

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    sku: "",
    price: "",
    category: "",
    hsnCode: "",
    pointsPerQty: "",
  });

  const addProductMutation = api.inventory.addProduct.useMutation({
    onSuccess: () => {
      toast.success("Product added successfully");
      setIsAddModalOpen(false);
      setNewProduct({ name: "", sku: "", price: "", category: "", hsnCode: "", pointsPerQty: "" });
      void refetch();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to add product");
    },
  });

  const handleAddProduct = () => {
    if (!newProduct.name || !newProduct.price) {
      toast.error("Please fill all fields");
      return;
    }
    addProductMutation.mutate({
      name: newProduct.name,
      sku: newProduct.sku,
      price: parseFloat(newProduct.price),
      category: newProduct.category || undefined,
      hsnCode: newProduct.hsnCode || undefined,
      pointsPerQty: newProduct.pointsPerQty ? parseFloat(newProduct.pointsPerQty) : undefined,
    });
  };

  const filteredStock = stock?.filter(
    (item) =>
      item.product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.product.sku.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const stats = [
    {
      label: "Total SKUs",
      value: stock?.length ?? 0,
      icon: Package,
      color: "text-blue-600",
      bg: "bg-blue-50",
    },
    {
      label: "Inventory Value",
      value: `₹${stock?.reduce((acc, curr) => acc + Number(curr.product.price) * curr.quantity, 0).toLocaleString() ?? 0}`,
      icon: TrendingUp,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
    },
    {
      label: "Out of Stock",
      value: stock?.filter((s) => s.quantity === 0).length ?? 0,
      icon: AlertTriangle,
      color: "text-red-600",
      bg: "bg-red-50",
    },
    {
      label: "Low Stock",
      value:
        stock?.filter((s) => s.quantity > 0 && s.quantity < 10).length ?? 0,
      icon: AlertTriangle,
      color: "text-amber-600",
      bg: "bg-amber-50",
    },
  ];

  return (
    <DashboardLayout>
      <FeatureGate featureKey="inventory">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* Header */}
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <h1 className="text-foreground text-3xl font-bold tracking-tight">
                Inventory Command Center
              </h1>
              <p className="text-muted-foreground mt-1">
                Real-time stock tracking for your branch
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                onClick={() => setIsAddModalOpen(true)}
                className="rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Product
              </Button>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="flex flex-col gap-2 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                    {stat.label}
                  </p>
                  <div className={cn("rounded-lg p-2.5 shadow-sm", stat.bg)}>
                    <stat.icon className={cn("h-4 w-4", stat.color)} />
                  </div>
                </div>
                <p className="text-2xl font-black tracking-tight text-slate-900 tabular-nums">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          {/* Inventory List */}
          <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
            <div className="border-border flex flex-col justify-between gap-4 border-b bg-slate-50/50 p-5 md:flex-row md:items-center">
              <div className="relative max-w-md flex-1">
                <Search className="absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by SKU or Product Name..."
                  className="focus:ring-primary/20 focus:border-primary w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-11 text-sm font-medium shadow-sm transition-all outline-none focus:ring-2"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={5} cols={4} />
              </div>
            ) : filteredStock?.length === 0 ? (
              <div className="px-6 py-12 text-center font-medium text-slate-500 italic">
                No products found matching your search.
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-50/75">
                  <TableRow>
                    <TableHead>Product / SKU</TableHead>
                    <TableHead className="text-right">Price (INR)</TableHead>
                    <TableHead className="text-right">In Stock</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStock?.map((item) => (
                    <TableRow key={item.productId}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="hidden h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB] sm:flex">
                            <Package className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">
                              {item.product.name}
                            </div>
                            <div className="font-mono text-xs text-slate-500">
                              {item.product.sku}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-bold text-emerald-700 tabular-nums">
                        ₹{item.product.price}
                      </TableCell>
                      <TableCell className="text-right font-bold text-slate-900 tabular-nums">
                        {item.quantity}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={
                            item.quantity === 0
                              ? "destructive"
                              : item.quantity < 10
                                ? "secondary"
                                : "default"
                          }
                          className={cn(
                            "text-[11px] font-bold",
                            item.quantity >= 10 &&
                              "bg-emerald-600 text-white hover:bg-emerald-600",
                            item.quantity > 0 &&
                              item.quantity < 10 &&
                              "bg-amber-100 text-amber-900 hover:bg-amber-100",
                          )}
                        >
                          {item.quantity === 0
                            ? "OUT OF STOCK"
                            : item.quantity < 10
                              ? "LOW STOCK"
                              : "IN STOCK"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </FeatureGate>

      {/* Add Product Dialog */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Product</DialogTitle>
            <DialogDescription>
              Create a new SKU in your catalog and branch inventory.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="inv-prod-name">Product Name</Label>
              <Input
                id="inv-prod-name"
                placeholder="e.g. Premium Filter"
                value={newProduct.name}
                onChange={(e) =>
                  setNewProduct({ ...newProduct, name: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="inv-prod-sku">SKU (Auto-generated)</Label>
                <Input
                  id="inv-prod-sku"
                  disabled
                  placeholder="Auto-generated"
                  className="bg-slate-100 uppercase"
                  value={newProduct.sku}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-prod-price">Selling Price (₹)</Label>
                <Input
                  id="inv-prod-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="text-right tabular-nums"
                  value={newProduct.price}
                  onChange={(e) =>
                    setNewProduct({ ...newProduct, price: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="inv-prod-cat">Category</Label>
                <Input
                  id="inv-prod-cat"
                  placeholder="e.g. Fertilizer"
                  value={newProduct.category}
                  onChange={(e) =>
                    setNewProduct({ ...newProduct, category: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-prod-hsn">HSN Code</Label>
                <Input
                  id="inv-prod-hsn"
                  placeholder="e.g. 00005"
                  value={newProduct.hsnCode}
                  onChange={(e) =>
                    setNewProduct({ ...newProduct, hsnCode: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="inv-prod-pts">Points Per Qty</Label>
                <Input
                  id="inv-prod-pts"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="e.g. 10"
                  className="text-right tabular-nums"
                  value={newProduct.pointsPerQty}
                  onChange={(e) =>
                    setNewProduct({
                      ...newProduct,
                      pointsPerQty: e.target.value,
                    })
                  }
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleAddProduct}
              disabled={addProductMutation.isPending}
              className="bg-[#2563EB] text-white hover:bg-blue-700"
            >
              {addProductMutation.isPending ? "Adding..." : "Add Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
