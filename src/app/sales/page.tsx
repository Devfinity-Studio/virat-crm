"use client";

import { FeatureGate } from "@/app/_components/auth/FeatureGate";
import { toast } from "sonner";

import { DashboardLayout } from "../_components/layout/DashboardLayout";
import { api } from "@/trpc/react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/ui/app-skeletons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Plus, Check, X, Loader2, FileText, Search, Trash2, Printer, Download, Pencil } from "lucide-react";
import * as ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import dynamic from "next/dynamic";

const FileGallery = dynamic(
  () => import("@/app/_components/ui/FileGallery").then((m) => m.FileGallery),
  {
    ssr: false,
    loading: () => <Skeleton className="h-10 w-full rounded-lg" />,
  },
);

import { PageWrapper } from "../_components/layout/PageWrapper";

export default function SalesDashboard() {
  const [filter, setFilter] = useState<
    "All" | "Pending" | "Approved" | "Rejected"
  >("All");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(handler);
  }, [search]);

  const [selectedSale, setSelectedSale] = useState<
    (typeof filteredSales)[number] | null
  >(null);
  const [saleToDelete, setSaleToDelete] = useState<number | null>(null);

  const { data: user } = api.users.getMe.useQuery(undefined, {
    staleTime: 5 * 60_000,
  });
  const canApprove = user?.role === "Admin" || user?.role === "Manager";
  const canManageSales = user?.role === "Admin" || user?.role === "Developer";

  const {
    data: salesData,
    isLoading,
    isFetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = api.sales.getSales.useInfiniteQuery(
    { limit: 20, search: debouncedSearch || undefined, registerType: "Sale" },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      placeholderData: (previousData) => previousData,
    },
  );

  const utils = api.useUtils();
  const { mutate: updateStatus, isPending: isUpdating } =
    api.sales.updateSaleStatus.useMutation({
      onSuccess: () => {
        void refetch();
        void utils.reports.invalidate();
      },
      onError: (error) => {
        toast.error(`Status update failed: ${error.message}`);
      },
    });

  const { mutate: deleteSale, isPending: isDeleting } =
    api.sales.deleteSale.useMutation({
      onSuccess: () => {
        setSelectedSale(null);
        void refetch();
        void utils.reports.invalidate();
        toast.success("Sale deleted successfully");
      },
      onError: (error) => {
        toast.error(`Delete failed: ${error.message}`);
      },
    });

  const allSales = salesData?.pages.flatMap((page) => page.items) ?? [];
  const filteredSales = allSales.filter(
    (sale) => filter === "All" || sale.status === filter,
  );

  const handleExportExcel = async () => {
    if (!allSales || allSales.length === 0) {
      toast.error("No data to export");
      return;
    }

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Sales Register");

    // Title Row
    worksheet.addRow(["[U07TFQ"]);
    const titleRow = worksheet.getRow(1);
    titleRow.font = { bold: true, color: { argb: "FF800000" } }; // Dark red/maroon color like the image

    // Header Row
    const headers = [
      "Sl.No",
      "Document Month",
      "Order No",
      "SR NAME",
      "GL Name",
      "Customer Address",
      "Mobile No",
      "Product name",
      "Sold Qty",
      "Price",
      "SaleProduct",
      "Total Points",
      "Total Amount",
    ];
    worksheet.addRow(headers);
    const headerRow = worksheet.getRow(2);
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF008080" }, // Teal color
      };
      cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });

    let slNo = 1;
    for (const sale of allSales) {
      const month = new Date(sale.createdAt).toLocaleString("en-US", { month: "long", year: "numeric" });
      const srName = `${sale.user?.firstName || ""} ${sale.user?.lastName || ""}`.trim();
      
      if (!sale.items || sale.items.length === 0) {
        worksheet.addRow([
          slNo++,
          month,
          sale.orderNumber,
          srName,
          sale.customerName || "",
          sale.deliveryAddress || sale.addressLine1 || "",
          "", // Mobile No
          "", // Product name
          "", // Sold Qty
          "", // Price
          "", // SaleProduct
          "", // Total Points
          sale.invoiceAmount || "", // Total Amount
        ]);
      } else {
        for (const item of sale.items) {
          worksheet.addRow([
            slNo++,
            month,
            sale.orderNumber,
            srName,
            sale.customerName || "",
            sale.deliveryAddress || sale.addressLine1 || "",
            "", // Mobile No
            // @ts-ignore
            item.productName || item.product?.name || `Product #${item.productId}`,
            item.quantity,
            item.rate,
            item.isFree ? "Free" : "Sale",
            item.totalPts || "0",
            item.totalAmount || "0",
          ]);
        }
      }
    }

    // Auto-fit columns
    worksheet.columns.forEach((col) => {
      let maxLen = 10;
      col.eachCell?.({ includeEmpty: true }, (cell) => {
        if (cell.value) {
          const valLen = cell.value.toString().length;
          if (valLen > maxLen) maxLen = valLen;
        }
      });
      col.width = maxLen + 2;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    saveAs(blob, "Sales_Register.xlsx");
  };

  return (
    <DashboardLayout>
      <FeatureGate featureKey="sales">
        <PageWrapper>
          <div className="flex flex-col space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                  Sales Register
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Track and manage all transactions in real-time.
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="lg" className="rounded-2xl px-4 text-emerald-700 hover:text-emerald-800 border-emerald-200 bg-emerald-50 hover:bg-emerald-100" onClick={handleExportExcel}>
                  <Download className="mr-2 h-5 w-5" />
                  Excel
                </Button>
                <Link href="/sales/new">
                  <Button size="lg" className="rounded-2xl px-6">
                    <Plus className="mr-2 h-5 w-5" />
                    New Entry
                  </Button>
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="no-scrollbar flex space-x-3 overflow-x-auto pb-2 md:pb-0">
                {["All", "Pending", "Approved", "Rejected"].map((f) => (
                  <Button
                    key={f}
                    variant={filter === f ? "default" : "outline"}
                    className={cn(
                      "rounded-2xl px-6 transition-all",
                      filter === f
                        ? "shadow-md"
                        : "border-slate-200 text-slate-600",
                    )}
                    onClick={() =>
                      setFilter(f as "All" | "Pending" | "Approved" | "Rejected")
                    }
                  >
                    {f}
                  </Button>
                ))}
              </div>
              <div className="relative w-full md:w-80">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search Invoice, Customer, Employee, Item..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="rounded-2xl pl-10 pr-12 border-slate-200 bg-white shadow-sm focus-visible:ring-primary"
                />
                {isFetching && !isLoading && (
                  <Loader2
                    aria-label="Searching"
                    className={cn(
                      "absolute top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400",
                      search ? "right-9" : "right-3",
                    )}
                  />
                )}
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {isLoading ? (
              <TableSkeleton rows={6} cols={canManageSales ? 6 : 5} />
            ) : filteredSales.length === 0 ? (
              <Card className="flex flex-col items-center justify-center border-dashed bg-slate-50/50 p-12 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                  <FileText className="h-6 w-6 text-slate-400" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">
                  No Sales Found
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Try adjusting your filters or create a new entry.
                </p>
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                  <Table>
                    <TableHeader className="bg-slate-50/80">
                      <TableRow>
                        <TableHead>Order #</TableHead>
                        <TableHead>Customer / Dealer</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead className="text-right">Status</TableHead>
                        {canManageSales && (
                          <TableHead className="text-right">Actions</TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredSales.map((sale) => (
                        <TableRow
                          key={sale.id}
                          onClick={() => setSelectedSale(sale)}
                          className="cursor-pointer hover:bg-slate-50"
                        >
                          <TableCell className="font-mono font-bold text-slate-900">
                            {sale.orderNumber}
                          </TableCell>
                          <TableCell className="font-medium text-slate-800">
                            {sale.customerName}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 tabular-nums">
                            {sale.createdAt
                              ? new Date(sale.createdAt).toLocaleDateString()
                              : "—"}
                          </TableCell>
                          <TableCell className="text-right font-bold text-slate-900 tabular-nums">
                            ₹{sale.invoiceAmount}
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge
                              className={cn(
                                "rounded-lg border-none px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase",
                                sale.status === "Approved"
                                  ? "bg-emerald-500 text-white"
                                  : sale.status === "Rejected"
                                    ? "bg-rose-500 text-white"
                                    : "bg-amber-400 text-amber-950",
                              )}
                            >
                              {sale.status}
                            </Badge>
                          </TableCell>
                          {canManageSales && (
                            <TableCell
                              className="text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  asChild
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs font-medium"
                                >
                                  <Link href={`/sales/${sale.id}/edit`}>
                                    <Pencil className="mr-1 h-3.5 w-3.5" />
                                    Edit
                                  </Link>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 border-rose-200 px-2.5 text-xs font-medium text-rose-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                                  disabled={isDeleting}
                                  onClick={() => setSaleToDelete(sale.id)}
                                >
                                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                                  Delete
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {hasNextPage && (
                  <Button
                    variant="outline"
                    className="mt-2 h-11 rounded-xl border-slate-200 bg-white hover:bg-slate-50"
                    onClick={() => fetchNextPage()}
                    disabled={isFetchingNextPage}
                  >
                    {isFetchingNextPage ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin text-slate-500" />
                    ) : null}
                    Load More Sales
                  </Button>
                )}
              </div>
            )}

            {/* Expanded Sale Details Sheet */}
            <Sheet
              open={!!selectedSale}
              onOpenChange={(open) => !open && setSelectedSale(null)}
            >
              <SheetContent className="w-full overflow-y-auto sm:max-w-2xl sm:p-10">
                <SheetHeader className="mb-6">
                  <SheetTitle className="text-2xl font-bold flex items-center gap-3">
                    Sale Details
                    {selectedSale && (
                      <Badge
                        className={cn(
                          "rounded-lg border-none px-3 py-1 text-xs font-bold tracking-widest uppercase shadow-sm",
                          selectedSale.status === "Approved"
                            ? "bg-emerald-500 text-white hover:bg-emerald-600"
                            : selectedSale.status === "Rejected"
                              ? "bg-rose-500 text-white hover:bg-rose-600"
                              : "bg-amber-400 text-amber-950 hover:bg-amber-500",
                        )}
                      >
                        {selectedSale.status}
                      </Badge>
                    )}
                  </SheetTitle>
                  <SheetDescription>
                    {selectedSale?.orderNumber}
                  </SheetDescription>
                </SheetHeader>

                {selectedSale && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Customer
                        </span>
                        <span className="text-slate-900">
                          {selectedSale.customerName}
                        </span>
                      </div>
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Creator
                        </span>
                        <span className="text-slate-900">
                          {selectedSale.user?.firstName}{" "}
                          {selectedSale.user?.lastName}
                        </span>
                      </div>
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Invoice Amount
                        </span>
                        <span className="text-slate-900">
                          ₹{selectedSale.invoiceAmount}
                        </span>
                      </div>
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Balance
                        </span>
                        <span className="font-bold text-red-500">
                          ₹{selectedSale.balanceAmount}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="block font-semibold text-slate-500">
                          Delivery Address
                        </span>
                        <span className="text-slate-900">
                          {selectedSale.deliveryAddress ||
                            `${selectedSale.addressLine1}, ${selectedSale.city}, ${selectedSale.state} - ${selectedSale.pincode}`}
                        </span>
                      </div>
                    </div>

                    <div>
                      <h4 className="mb-3 border-b pb-2 font-bold text-slate-900">
                        Items
                      </h4>
                      <div className="space-y-2">
                        {selectedSale.items?.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between rounded-lg border bg-slate-50 p-3"
                          >
                            <div>
                              <span className="font-medium text-slate-800">
                                {/* @ts-ignore */}
                                {item.productName || item.product?.name || `Product #${item.productId}`}
                              </span>
                              {(item.brand || item.unit || item.rate) && (
                                <p className="text-xs text-slate-500">
                                  {[
                                    item.brand || item.product?.brand,
                                    item.unit || item.product?.unitLabel || item.product?.category,
                                    item.rate ? `₹${item.rate}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" • ")}
                                </p>
                              )}
                            </div>
                            <span className="text-slate-600">
                              Qty: {item.quantity}{" "}
                              {item.isFree && (
                                <Badge variant="secondary" className="ml-2">
                                  Free
                                </Badge>
                              )}
                            </span>
                          </div>
                        ))}
                        {!selectedSale.items?.length && (
                          <p className="text-sm text-slate-500 italic">
                            No items found.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2">
                        <Link
                          href={`/sales/print/${selectedSale.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full flex items-center justify-center rounded-md bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 h-9"
                        >
                          <Printer className="mr-2 h-4 w-4" />
                          Print Invoice
                        </Link>
                    </div>

                    {canManageSales && (
                      <div className="flex flex-col gap-3 pt-4">
                        <Link
                          href={`/sales/${selectedSale.id}/edit`}
                          className="w-full"
                        >
                          <Button
                            variant="secondary"
                            className="w-full"
                            onClick={() => setSelectedSale(null)}
                          >
                            Edit Sale Details
                          </Button>
                        </Link>
                        <Button
                          variant="destructive"
                          className="w-full"
                          disabled={isDeleting}
                          onClick={() => setSaleToDelete(selectedSale.id)}
                        >
                          {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                          Delete Sale
                        </Button>
                      </div>
                    )}

                    {selectedSale.status === "Pending" && canApprove && (
                      <div className="flex gap-3 border-t pt-4">
                        <Button
                          className="flex-1"
                          onClick={() => {
                            updateStatus({
                              saleId: selectedSale.id,
                              status: "Approved",
                            });
                            setSelectedSale(null);
                          }}
                          disabled={isUpdating}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          className="flex-1"
                          onClick={() => {
                            updateStatus({
                              saleId: selectedSale.id,
                              status: "Rejected",
                            });
                            setSelectedSale(null);
                          }}
                          disabled={isUpdating}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </SheetContent>
            </Sheet>

            <ConfirmDialog
              open={saleToDelete !== null}
              onOpenChange={(open) => {
                if (!open) setSaleToDelete(null);
              }}
              title="Delete Sales Invoice?"
              description="This action permanently deletes this sale and restores inventory. It cannot be undone."
              confirmLabel="Delete Sale"
              destructive
              isLoading={isDeleting}
              onConfirm={() => {
                if (saleToDelete !== null) {
                  deleteSale({ id: saleToDelete });
                  setSaleToDelete(null);
                }
              }}
            />
          </div>
        </PageWrapper>
      </FeatureGate>
    </DashboardLayout>
  );
}
