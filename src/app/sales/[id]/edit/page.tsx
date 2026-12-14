"use client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { env } from "@/env";
import { FeatureGate } from "@/app/_components/auth/FeatureGate";
import { DashboardLayout } from "@/app/_components/layout/DashboardLayout";
import { api } from "@/trpc/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { FormSkeleton } from "@/components/ui/app-skeletons";
import { toast } from "sonner";
import {
  Loader2,
  CheckCircle,
  WifiOff,
  Search,
  X,
  Plus,
  Trash2,
  AlertCircle,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { FileUploader } from "@/app/_components/ui/FileUploader";
import { MultiSelectInput } from "@/app/_components/ui/MultiSelectInput";
import {
  SaleItemsTable,
  applySaleItemFieldUpdate,
  createEmptySaleItem,
  serializeSaleItemsForApi,
  type SaleItemDraft,
  type SaleItemEditableField,
} from "@/app/_components/sales/SaleItemsTable";
import {
  SaleFinancialsCard,
  INITIAL_SALE_FINANCIALS,
  type SaleFinancialsState,
} from "@/app/_components/sales/SaleFinancialsCard";

import { useParams } from "next/navigation";
import { usePincodeLookup } from "@/hooks/usePincodeLookup";

export default function EditSale() {
  const router = useRouter();
  const params = useParams();
  const saleId = parseInt(params.id as string);

  const { data: sale, isLoading: isFetchingSale } = api.sales.getSale.useQuery(
    { id: saleId },
    { enabled: !!saleId },
  );


  const [branchId, setBranchId] = useState("");
  const [success, setSuccess] = useState(false);
  const [newSaleId, setNewSaleId] = useState<number | null>(null);
  const [orderNumber, setOrderNumber] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [transactionNumber, setTransactionNumber] = useState("");
  const [invDate, setInvDate] = useState("");
  
  const [cmrId, setCmrId] = useState("");
  const [tmNo, setTmNo] = useState("");
  const [docMonth, setDocMonth] = useState("");
  
  useEffect(() => {
    setDocMonth(new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' }).replace(' ', '-'));
  }, []);

  const [userIds, setUserIds] = useState<string[]>([]);
  const [managerIds, setManagerIds] = useState<string[]>([]);
  const [saleType, setSaleType] = useState("Direct to Customer from PU"); // Radio button
  const [oldAdvanceOrderNumber, setOldAdvanceOrderNumber] = useState("");

  const [customerId, setCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  
  // Customer details
  const [villageSearch, setVillageSearch] = useState("");
  const [isSearchingVillage, setIsSearchingVillage] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [so, setSo] = useState("");
  const [village, setVillage] = useState("");
  const [mandal, setMandal] = useState("");
  const [district, setDistrict] = useState("");
  const [state, setState] = useState("");
  const [pin, setPin] = useState("");
  const [houseNo, setHouseNo] = useState("");
  const [landMark, setLandMark] = useState("");
  const [mobileNo, setMobileNo] = useState("");
  const [landLineNo, setLandLineNo] = useState("");
  const [dob, setDob] = useState("");
  const [marriageDate, setMarriageDate] = useState("");

  const { data: me } = api.users.getMe.useQuery();
  const isAdmin = me?.role === "Admin";
  
  const { data: branches = [] } = api.inventory.getBranches.useQuery();
  const { data: products = [] } = api.inventory.getProducts.useQuery();
  
  
  useEffect(() => {
    if (sale) {
      setBranchId(sale.branchId?.toString() ?? "");
      setOrderNumber(sale.orderNumber ?? "");
      setTransactionNumber(sale.transactionNumber ?? "");
      if (sale.invoiceDate) {
        const d = new Date(sale.invoiceDate);
        if (!isNaN(d.getTime())) {
          const isoDate = d.toISOString().split("T")[0] ?? "";
          setInvDate(isoDate);
          setOrderDate(isoDate);
          setDocMonth(
            d
              .toLocaleString("en-US", { month: "short", year: "numeric" })
              .replace(" ", "-"),
          );
        }
      }
      setCmrId(sale.cmrId ?? "");
      setTmNo(sale.tmNo ?? "");
      setSaleType(sale.saleType ?? "Direct to Customer from PU");
      setOldAdvanceOrderNumber(sale.oldAdvanceOrderNumber ?? "");
      setCustomerId(sale.customerId ?? "");
      setCustomerName(sale.customerName ?? "");
      const customerData = (sale as any).customer;
      setSo(String(customerData?.fatherName || ""));
      setMobileNo(String(customerData?.mobile || ""));
      setLandLineNo(String(customerData?.landlineNo || ""));
      if (sale.assignments) {
        setUserIds(
          sale.assignments
            .filter((a: any) => a.role === "Employee" || a.role === "Ecode")
            .map((a: any) => a.userId),
        );
        setManagerIds(
          sale.assignments
            .filter((a: any) => a.role === "Manager" || a.role === "FieldSupport")
            .map((a: any) => a.userId),
        );
      }
      setHouseNo(sale.customerAddress ?? sale.addressLine1 ?? "");
      hasUserEditedPin.current = false;
      setPin(sale.pincode ?? "");
      setMandal(sale.area ?? "");
      setDistrict(sale.city ?? "");
      setState(sale.state ?? "");
      setVillage(
        String(
          customerData?.village ||
            sale.deliveryAddress?.split(",")[0]?.trim() ||
            sale.area ||
            "",
        ),
      );
      setLandMark(sale.landmark ?? "");

      let loadedItemsSum = 0;
      if (sale.items) {
        const sItems: SaleItemDraft[] = sale.items
          .filter((i) => !i.isFree)
          .map((item, idx) => ({
            id: item.id ?? idx,
            productId: item.productId?.toString() ?? "",
            productName: item.productName ?? item.product?.name ?? "",
            brand: item.brand ?? item.product?.brand ?? "",
            unit:
              item.unit ??
              item.product?.unitLabel ??
              item.product?.category ??
              "Unit",
            hsnCode: item.hsnCode ?? item.product?.hsnCode ?? "",
            quantity: item.quantity?.toString() ?? "1",
            rate: item.rate?.toString() ?? item.product?.price?.toString() ?? "",
            amount: item.totalAmount?.toString() ?? "",
            ptsPerQty: item.ptsPerQty ?? "",
            totalPts: item.totalPts ?? "",
          }));
        if (sItems.length > 0) {
          setSaleItems(sItems);
          loadedItemsSum = sItems.reduce(
            (acc, item) => acc + (parseFloat(item.amount) || 0),
            0,
          );
        }

        const fItems = sale.items.filter(i => i.isFree).map((item, idx) => ({
          id: item.id ?? idx,
          productId: item.productId?.toString() ?? "",
          offerNumber: item.offerNumber ?? "",
          freeProduct: item.productName ?? "",
          freeQty: item.quantity?.toString() ?? "1",
        }));
        if(fItems.length > 0) setFreeItems(fItems);
      }

      const loadedInvoiceStr = sale.invoiceAmount?.toString() ?? "";
      const loadedInvoiceNum = parseFloat(loadedInvoiceStr || "0") || 0;
      setFinancials({
        invoiceAmount: loadedInvoiceStr,
        advancePaymentAmount: sale.advancePaymentAmount?.toString() ?? "0",
        receivedAmount: sale.receivedAmount?.toString() ?? "0",
        tradeDiscount: sale.tradeDiscount?.toString() ?? "0",
        basicInvoiceValue: sale.basicInvoiceValue?.toString() ?? "0",
        cgst: sale.cgst?.toString() ?? "0",
        sgst: sale.sgst?.toString() ?? "0",
        igst: sale.igst?.toString() ?? "0",
      });
      setIsManualInvoiceAmount(
        loadedItemsSum > 0 && Math.abs(loadedInvoiceNum - loadedItemsSum) > 0.01,
      );
      setHasHydratedSale(true);
    }
  }, [sale]);

  const [debouncedTxnNumber, setDebouncedTxnNumber] = useState(transactionNumber);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTxnNumber(transactionNumber.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [transactionNumber]);

  const { data: duplicateCheck, isLoading: isCheckingDuplicate } =
    api.sales.checkInvoiceNumber.useQuery(
      { invoiceNumber: debouncedTxnNumber, excludeSaleId: saleId },
      { enabled: !!debouncedTxnNumber },
    );

  const handleInvDateChange = (val: string) => {
    setInvDate(val);
    if (val) {
      const parts = val.split("-");
      if (parts.length === 3) {
        const d = new Date(
          parseInt(parts[0]!, 10),
          parseInt(parts[1]!, 10) - 1,
          parseInt(parts[2]!, 10),
        );
        if (!isNaN(d.getTime())) {
          const formatted = d
            .toLocaleString("en-US", { month: "short", year: "numeric" })
            .replace(" ", "-");
          setDocMonth(formatted);
        }
      }
    }
  };

  const { data: customers = [], refetch: refetchCustomers } =
    api.crm.getBranchCustomers.useQuery();

  const { fetchedDistrict, fetchedState, villages: fetchedVillages, isLoading: isLoadingPincode } = usePincodeLookup(pin);

  const [villageSearchResults, setVillageSearchResults] = useState<{Name: string, District: string, State: string, Pincode: string}[]>([]);

  const handleVillageSearchAction = async () => {
    if (!villageSearch) return;
    setIsSearchingVillage(true);
    setVillageSearchResults([]);
    try {
      const res = await fetch(`https://api.postalpincode.in/postoffice/${villageSearch}`);
      const data = await res.json();
      if (Array.isArray(data) && data[0]?.Status === "Success") {
        const postOffices = data[0].PostOffice;
        if (postOffices && postOffices.length > 0) {
          if (postOffices.length === 1) {
            const postOffice = postOffices[0];
            setVillage(postOffice.Name || "");
            setDistrict(postOffice.District || "");
            setState(postOffice.State || "");
            setPin(postOffice.Pincode || "");
          } else {
            setVillageSearchResults(postOffices);
          }
        }
      } else {
        toast.error("Village not found");
      }
    } catch (e) {
      toast.error("Error searching village");
    } finally {
      setIsSearchingVillage(false);
    }
  };

  const hasUserEditedPin = useRef(false);
  const [hasHydratedSale, setHasHydratedSale] = useState(false);

  useEffect(() => {
    if (!hasUserEditedPin.current) return;
    if (fetchedDistrict) setDistrict(fetchedDistrict);
    if (fetchedState) setState(fetchedState);
    if (fetchedVillages.length > 0) {
      setVillage(fetchedVillages[0] || "");
    }
  }, [fetchedDistrict, fetchedState, fetchedVillages]);

  const { data: orgUsers = [] } = api.users.getUsersForDropdown.useQuery();
  const allUsersOptions = orgUsers.map((u) => ({
    id: u.id,
    label: u.employeeCode ? `${u.employeeCode} - ${u.firstName} ${u.lastName || ""}` : `${u.firstName} ${u.lastName || ""}`
  }));
  const managerOptions = orgUsers
    .filter((u) => u.role === "Manager")
    .map((u) => ({
      id: u.id,
      label: u.employeeCode ? `${u.employeeCode} - ${u.firstName} ${u.lastName || ""}` : `${u.firstName} ${u.lastName || ""}`
    }));

  const fieldSupportOptions = orgUsers.map((u) => ({
    id: u.id,
    label: u.employeeCode ? `${u.employeeCode} - ${u.firstName} ${u.lastName || ""}` : `${u.firstName} ${u.lastName || ""}`
  }));

  const applyCustomerRecord = (c: any) => {
    if (!c) return;
    setCustomerName(c.name || "");
    setMobileNo(c.mobile || "");
    setLandLineNo(c.landlineNo || "");
    hasUserEditedPin.current = false;
    setPin(c.pincode || "");
    setVillage(c.village || "");
    setDistrict(c.district || "");
    setState(c.state || "");
    setHouseNo(String(c.address || ""));
    setSo(String(c.fatherName || ""));
    if (c.dob) setDob(new Date(c.dob as string | number | Date).toISOString().split("T")[0] || "");
    if (c.marriageDate) setMarriageDate(new Date(c.marriageDate as string | number | Date).toISOString().split("T")[0] || "");
  };

  // Product grids
  const [saleItems, setSaleItems] = useState<SaleItemDraft[]>([
    createEmptySaleItem(Date.now()),
  ]);

  const [freeItems, setFreeItems] = useState([
    { id: Date.now() + 1, productId: "", offerNumber: "", freeProduct: "", freeQty: "" },
  ]);

  const [financials, setFinancials] = useState<SaleFinancialsState>(
    INITIAL_SALE_FINANCIALS,
  );
  const [isManualInvoiceAmount, setIsManualInvoiceAmount] = useState(false);

  const itemsSum = saleItems.reduce(
    (acc, item) => acc + (parseFloat(item.amount) || 0),
    0,
  );

  useEffect(() => {
    if (!hasHydratedSale || isManualInvoiceAmount) return;
    setFinancials((prev) => ({
      ...prev,
      invoiceAmount: itemsSum > 0 ? itemsSum.toFixed(2) : "0.00",
    }));
  }, [itemsSum, hasHydratedSale, isManualInvoiceAmount]);

  const utils = api.useUtils();
  const updateSale = api.sales.updateSale.useMutation({
    onSuccess: (data) => {
      if (data) {
        setSuccess(true);
        setNewSaleId(data.id);
        void utils.sales.invalidate();
        void utils.reports.invalidate();
        router.refresh();
      }
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchId) {
      toast.error("Please select a branch");
      return;
    }
    
    // Combine items
    const validSaleItems = serializeSaleItemsForApi(saleItems);

    const validFreeItems = freeItems.filter(i => i.productId && i.freeQty).map(i => ({
      productId: parseInt(i.productId), // Note: using main product dropdown here, or free product if available
      quantity: parseInt(i.freeQty),
      isFree: true,
      offerNumber: i.offerNumber,
      productName: i.freeProduct?.trim() || undefined,
    }));

    const allItems = [...validSaleItems, ...validFreeItems];

    if (allItems.length === 0) {
      toast.error("Please select a product and quantity for at least one item");
      return;
    }

    if (!orderNumber?.trim()) {
      toast.error("Order No is required");
      return;
    }

    if (duplicateCheck?.exists) {
      toast.error(`Invoice number "${transactionNumber}" already exists! Please choose a unique invoice number.`);
      return;
    }

    if (!customerName?.trim()) {
      toast.error("Customer Name is required");
      return;
    }

    if (!pin || !/^[1-9][0-9]{5}$/.test(pin)) {
      toast.error("Valid 6-digit Pincode is required");
      return;
    }
    
    const invoiceAmt = financials.invoiceAmount;
    if (!invoiceAmt || parseFloat(invoiceAmt) < 0) {
      toast.error("Valid Invoice Amount is required");
      return;
    }

    const parsedInvDate = invDate ? new Date(`${invDate}T00:00:00`) : undefined;

    const saleData = {
      id: saleId,
      branchId: parseInt(branchId),
      pincode: pin === "" ? undefined : pin,
      addressLine1: houseNo === "" ? undefined : houseNo,
      landmark: landMark === "" ? undefined : landMark,
      area: mandal === "" ? undefined : mandal, // storing mandal as area
      city: district === "" ? undefined : district,
      state: state === "" ? undefined : state,
      cmrId: cmrId === "" ? undefined : cmrId,
      tmNo: tmNo === "" ? undefined : tmNo,
      saleType: saleType,
      customerId: customerId === "" ? undefined : customerId,
      oldAdvanceOrderNumber: saleType === "Free product against old advance" ? (oldAdvanceOrderNumber || undefined) : undefined,
      orderNumber: orderNumber.trim(),
      transactionNumber: transactionNumber.trim() === "" ? null : transactionNumber.trim(),
      invoiceDate: parsedInvDate && !isNaN(parsedInvDate.getTime()) ? parsedInvDate : undefined,
      customerName: customerName,
      customerAddress: houseNo,
      invoiceAmount: invoiceAmt,
      advancePaymentAmount: financials.advancePaymentAmount || "0",
      receivedAmount: financials.receivedAmount || "0",
      registerType: ((sale?.registerType as "Sale" | "Advance") ?? "Sale"),
      tradeDiscount: financials.tradeDiscount || "0",
      basicInvoiceValue: financials.basicInvoiceValue || "0",
      cgst: financials.cgst || "0",
      sgst: financials.sgst || "0",
      igst: financials.igst || "0",
      userIds,
      managerIds,
      items: allItems,
    };

    if (!navigator.onLine) {
      const { addToOfflineQueue } = await import("@/lib/offline-db");
      await addToOfflineQueue({
        type: "updateSale",
        data: saleData,
        createdAt: Date.now(),
      });
      setSuccess(true);
      setNewSaleId(-1);
      return;
    }

    updateSale.mutate(saleData);
  };


  const deleteSale = api.sales.deleteSale.useMutation({
    onSuccess: () => {
      toast.success("Sale deleted successfully");
      router.push("/sales");
    },
    onError: (err) => toast.error(`Delete failed: ${err.message}`),
  });

  const clearForm = () => {
    setBranchId("");
    setOrderNumber("");
    setOrderDate("");
    setTransactionNumber("");
    setInvDate("");
    setCmrId("");
    setTmNo("");
    setDocMonth(new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' }).replace(' ', '-'));
    setUserIds([]);
    setManagerIds([]);
    setSaleType("Direct to Customer from PU");
    setCustomerId("");
    setCustomerSearch("");
    setVillageSearch("");
    setCustomerName("");
    setSo("");
    setVillage("");
    setMandal("");
    setDistrict("");
    setState("");
    setPin("");
    setHouseNo("");
          setSo("");
    setLandMark("");
    setMobileNo("");
    setLandLineNo("");
    setDob("");
    setMarriageDate("");
    setSaleItems([createEmptySaleItem(Date.now())]);
    setFreeItems([{ id: Date.now() + 1, productId: "", offerNumber: "", freeProduct: "", freeQty: "" }]);
    setFinancials(INITIAL_SALE_FINANCIALS);
    setIsManualInvoiceAmount(false);
  };

  const mainQtyTotal = saleItems.reduce((acc, item) => acc + (parseInt(item.quantity) || 0), 0);
  const freeQtyTotal = freeItems.reduce((acc, item) => acc + (parseInt(item.freeQty) || 0), 0);
  const totalQty = mainQtyTotal + freeQtyTotal;

  const updateSaleItem = (id: number, field: SaleItemEditableField, value: string) => {
    setSaleItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? applySaleItemFieldUpdate(item, field, value, products)
          : item,
      ),
    );
  };
  const resetSaleItem = (id: number) => {
    setSaleItems((prev) =>
      prev.map((item) =>
        item.id === id && item.productId
          ? applySaleItemFieldUpdate(item, "productId", item.productId, products)
          : item,
      ),
    );
  };
  const updateFreeItem = (id: number, field: string, value: string) => {
    setFreeItems(freeItems.map((item) => item.id === id ? { ...item, [field]: value } : item));
  };

  const handleFinancialFieldChange = (
    field: keyof SaleFinancialsState,
    value: string,
  ) => {
    if (field === "invoiceAmount") {
      setIsManualInvoiceAmount(true);
    }
    setFinancials((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <DashboardLayout>
      <FeatureGate featureKey="sales">
        {isFetchingSale ? (
          <div className="mx-auto max-w-5xl py-2">
            <FormSkeleton fields={8} />
          </div>
        ) : success && newSaleId ? (
          <div className="mx-auto flex max-w-4xl flex-col space-y-6">
            <Card className={cn("border-primary/20", newSaleId === -1 ? "border-orange-200 bg-orange-50" : "bg-primary/5")}>
              <CardContent className="pt-6 text-center">
                <div className={cn("mb-4 inline-flex rounded-full p-3", newSaleId === -1 ? "bg-orange-100" : "bg-primary/20")}>
                  {newSaleId === -1 ? <WifiOff className="h-10 w-10 text-orange-600" /> : <CheckCircle className="text-primary h-10 w-10" />}
                </div>
                <h2 className="text-2xl font-bold">{newSaleId === -1 ? "Sale Saved Locally!" : "Sale Logged Successfully!"}</h2>
                <p className="text-muted-foreground mt-2">{newSaleId === -1 ? "You are offline." : "Saved."}</p>
              </CardContent>
            </Card>

            {newSaleId !== -1 ? (
              <Card>
                <CardHeader><CardTitle className="text-muted-foreground text-sm font-semibold uppercase">Upload Invoice / Documents</CardTitle></CardHeader>
                <CardContent>
                  <FileUploader entityType="sale" entityId={newSaleId} maxFiles={3} onUploadComplete={() => undefined} />
                  <div className="mt-6 flex justify-center">
                    <Link href="/sales"><Button variant="outline">Skip & Finish</Button></Link>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="flex justify-center"><Link href="/sales"><Button className="px-8">Return</Button></Link></div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mx-auto max-w-5xl space-y-6 pb-12">
  <div className="flex items-center justify-between">
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Edit Sales Invoice</h1>
      <p className="text-muted-foreground">B2C Direct to Customer from PU</p>
    </div>
    <div className="flex items-center gap-2">
      <Button variant="outline" type="button" onClick={clearForm}>Clear</Button>
      <Link href="/sales">
        <Button variant="outline" type="button">Cancel</Button>
      </Link>
      <Button type="submit" disabled={updateSale.isPending}>
        {updateSale.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
        Save Changes
      </Button>
    </div>
  </div>

  <Card>
    <CardHeader>
      <CardTitle>Document Details</CardTitle>
    </CardHeader>
    <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      {/* Company */}
      <div className="space-y-1">
        <Label>Company</Label>
        <Input value="Virat Bio Plaantec Private Limited" readOnly className="bg-muted" />
      </div>
      {/* Branch */}
      <div className="space-y-1">
        <Label>Branch <span className="text-red-500">*</span></Label>
        <Select value={branchId || undefined} onValueChange={setBranchId}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue placeholder="Select Branch" />
          </SelectTrigger>
          <SelectContent>
            {branches.map((b) => (
              <SelectItem key={b.id} value={String(b.id)}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {/* Order No */}
      <div className="space-y-1">
        <Label>Order No <span className="text-red-500">*</span></Label>
        <Input value={orderNumber} onChange={e=>setOrderNumber(e.target.value)} required />
      </div>
      {/* Order Date */}
      <div className="space-y-1">
        <Label>Order Date</Label>
        <Input type="date" value={orderDate} onChange={e=>setOrderDate(e.target.value)} />
      </div>
      {/* Tax Inv No */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <Label htmlFor="tax-inv-no">Tax Inv No</Label>
          {isCheckingDuplicate && (
            <span className="text-[10px] text-slate-400 flex items-center gap-1 font-normal">
              <Loader2 className="h-3 w-3 animate-spin" /> Checking...
            </span>
          )}
        </div>
        <div className="relative">
          <Input
            id="tax-inv-no"
            value={transactionNumber}
            onChange={(e) => setTransactionNumber(e.target.value)}
            placeholder="e.g. INV-00001"
            className={cn(
              duplicateCheck?.exists &&
                "border-red-500 focus-visible:ring-red-500/20 pr-9 text-red-900 bg-red-50/40",
              !duplicateCheck?.exists &&
                debouncedTxnNumber &&
                !isCheckingDuplicate &&
                "border-emerald-500 focus-visible:ring-emerald-500/20 pr-9",
            )}
          />
          {duplicateCheck?.exists && (
            <AlertCircle className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-red-500" />
          )}
          {!duplicateCheck?.exists &&
            debouncedTxnNumber &&
            !isCheckingDuplicate && (
              <Check className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-600" />
            )}
        </div>
        {duplicateCheck?.exists && (
          <p className="text-xs font-semibold text-red-600 flex items-center gap-1 mt-1">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Invoice &quot;{transactionNumber}&quot; already exists!
          </p>
        )}
        {!duplicateCheck?.exists &&
          debouncedTxnNumber &&
          !isCheckingDuplicate && (
            <p className="text-xs font-medium text-emerald-600 flex items-center gap-1 mt-1">
              <Check className="h-3.5 w-3.5 shrink-0" />
              Invoice number available
            </p>
          )}
      </div>
      {/* Inv Date */}
      <div className="space-y-1">
        <Label>Inv Date</Label>
        <Input type="date" value={invDate} onChange={(e) => handleInvDateChange(e.target.value)} />
      </div>
      {/* DocMonth */}
      <div className="space-y-1">
        <Label>Doc Month</Label>
        <Input value={docMonth} onChange={e=>setDocMonth(e.target.value)} />
      </div>
      {/* CMR ID */}
      <div className="space-y-1">
        <Label>CMR ID</Label>
        <Input value={cmrId} onChange={e=>setCmrId(e.target.value)} />
      </div>
      {/* TM No */}
      <div className="space-y-1">
        <Label>TM No</Label>
        <Input value={tmNo} onChange={e=>setTmNo(e.target.value)} />
      </div>
      {/* Ecode */}
      <div className="space-y-1 lg:col-span-2">
        <Label>Ecode</Label>
        <MultiSelectInput options={allUsersOptions} selectedIds={userIds} onChange={setUserIds} placeholder="Select Ecode..." />
      </div>
      {/* Field Support */}
      <div className="space-y-1 lg:col-span-2">
        <Label>Field Support By</Label>
        <MultiSelectInput options={fieldSupportOptions} selectedIds={managerIds} onChange={setManagerIds} placeholder="Search employee by code or name for Field Support..." />
      </div>
    </CardContent>
  </Card>

  <Card>
    <CardHeader>
      <CardTitle>Sale Type</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="flex gap-6">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" name="saleType" value="Direct to Customer from PU" checked={saleType === "Direct to Customer from PU"} onChange={(e) => setSaleType(e.target.value)} className="w-4 h-4" />
          <span className="font-medium text-sm">Direct to Customer from PU</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" name="saleType" value="Free product against old advance" checked={saleType === "Free product against old advance"} onChange={(e) => setSaleType(e.target.value)} className="w-4 h-4" />
          <span className="font-medium text-sm">Free product against old advance</span>
        </label>
      </div>
      {saleType === "Free product against old advance" && (
        <div className="w-full md:w-1/3 space-y-1">
          <Label>Old Advance Order No <span className="text-red-500">*</span></Label>
          <Input type="text" value={oldAdvanceOrderNumber} onChange={(e) => setOldAdvanceOrderNumber(e.target.value)} required />
        </div>
      )}
    </CardContent>
  </Card>

  <Card>
    <CardHeader>
      <CardTitle>Customer Details</CardTitle>
    </CardHeader>
    <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      {/* Village Search */}
      <div className="space-y-1 lg:col-span-2">
        <Label>Village Search</Label>
        <div className="flex gap-2">
          <Input 
            value={villageSearch} 
            onKeyDown={(e) => e.key === 'Enter' && handleVillageSearchAction()} 
            onChange={e=>setVillageSearch(e.target.value)} 
            placeholder="Type village name to search API..."
          />
          <Button type="button" onClick={handleVillageSearchAction} disabled={isSearchingVillage}>
            {isSearchingVillage ? <Loader2 className="w-4 h-4 animate-spin"/> : <Search className="w-4 h-4"/>}
          </Button>
        </div>
        {villageSearchResults.length > 0 && (
          <Select
            onValueChange={(idxStr) => {
              const selected = villageSearchResults[Number(idxStr)];
              if (selected) {
                setVillage(selected.Name);
                setDistrict(selected.District);
                setState(selected.State);
                setPin(selected.Pincode);
                setVillageSearchResults([]);
              }
            }}
          >
            <SelectTrigger className="mt-2 h-10 w-full">
              <SelectValue placeholder="-- Select Village Result --" />
            </SelectTrigger>
            <SelectContent>
              {villageSearchResults.map((v, i) => (
                <SelectItem key={i} value={String(i)}>
                  {v.Name}, {v.District}, {v.State} ({v.Pincode})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Customer Name */}
      <div className="space-y-1 lg:col-span-2">
        <Label>Customer Name <span className="text-red-500">*</span></Label>
        <Input 
          type="text" 
          list="customers-list"
          value={customerName} 
          onChange={e => {
            setCustomerName(e.target.value);
            const existing = customers.find((c: any) => c.name === e.target.value);
            if (existing) {
              setCustomerId(existing.id);
              applyCustomerRecord(existing);
            } else {
              setCustomerId("");
            }
          }} 
          placeholder="Type or select customer..."
          required
        />
        <datalist id="customers-list">
          {customers.filter((c: any) => !villageSearch || (c.village && c.village.toLowerCase().includes(villageSearch.toLowerCase()))).map((c: any) => (
            <option key={c.id} value={c.name}>{c.mobile}</option>
          ))}
        </datalist>
      </div>

      <div className="space-y-1">
        <Label>Village</Label>
        <div className="relative">
          <Input type="text" list="villages-list" value={village} onChange={e=>setVillage(e.target.value)} />
          {isLoadingPincode && <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />}
          <datalist id="villages-list">
            {fetchedVillages.map(v => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="space-y-1">
        <Label>Pincode <span className="text-red-500">*</span></Label>
        <Input value={pin} onChange={e => { hasUserEditedPin.current = true; setPin(e.target.value); }} required pattern="^[1-9][0-9]{5}$" title="6 digit pincode" />
      </div>
      <div className="space-y-1">
        <Label>District</Label>
        <Input value={district} onChange={e=>setDistrict(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>State</Label>
        <Input value={state} onChange={e=>setState(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>Mandal/Tahsil</Label>
        <Input value={mandal} onChange={e=>setMandal(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>House No</Label>
        <Input value={houseNo} onChange={e=>setHouseNo(e.target.value)} />
      </div>
      <div className="space-y-1 lg:col-span-2">
        <Label>Land Mark</Label>
        <Input value={landMark} onChange={e=>setLandMark(e.target.value)} />
      </div>

      <div className="space-y-1 lg:col-span-2">
        <Label>S/O, W/O, D/O</Label>
        <div className="flex gap-2">
          <Select defaultValue="S/O">
            <SelectTrigger className="h-10 w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="S/O">S/O</SelectItem>
              <SelectItem value="W/O">W/O</SelectItem>
              <SelectItem value="D/O">D/O</SelectItem>
            </SelectContent>
          </Select>
          <Input className="flex-1" value={so} onChange={e=>setSo(e.target.value)} placeholder="Father/Spouse Name" />
        </div>
      </div>
      
      <div className="space-y-1">
        <Label>Mobile No</Label>
        <Input value={mobileNo} onChange={e=>setMobileNo(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>Land Line No</Label>
        <Input value={landLineNo} onChange={e=>setLandLineNo(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>DOB / Age</Label>
        <Input type="date" value={dob} onChange={e=>setDob(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>Marriage Date</Label>
        <Input type="date" value={marriageDate} onChange={e=>setMarriageDate(e.target.value)} />
      </div>

    </CardContent>
  </Card>

  <SaleItemsTable
    saleItems={saleItems}
    products={products}
    onUpdateItem={updateSaleItem}
    onResetItem={resetSaleItem}
    onRemoveItem={(id) => {
      if (saleItems.length > 1) {
        setSaleItems(saleItems.filter((item) => item.id !== id));
      }
    }}
    onClear={() => setSaleItems([createEmptySaleItem(Date.now())])}
    onAddRow={() => setSaleItems([...saleItems, createEmptySaleItem(Date.now())])}
  />

  <Card>
    <CardHeader className="flex flex-row items-center justify-between pb-2">
      <CardTitle>Free Products</CardTitle>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setFreeItems([{ id: Date.now() + 1, productId: "", offerNumber: "", freeProduct: "", freeQty: "" }])}>
          <X className="w-4 h-4 mr-1 text-red-500"/> Clear
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setFreeItems([...freeItems, { id: Date.now() + 1, productId: "", offerNumber: "", freeProduct: "", freeQty: "" }])}>
          <Plus className="w-4 h-4 mr-1 text-green-500"/> Add Row
        </Button>
      </div>
    </CardHeader>
    <CardContent className="overflow-x-auto p-0">
      <Table>
        <TableHeader className="bg-slate-50/80">
          <TableRow>
            <TableHead className="w-12 text-center">Sl</TableHead>
            <TableHead>Main Product</TableHead>
            <TableHead className="w-40">Offer Number</TableHead>
            <TableHead>Free Product</TableHead>
            <TableHead className="w-24">Free Unit</TableHead>
            <TableHead className="w-12 text-center">Del</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {freeItems.map((item: any, idx: number) => (
            <TableRow key={item.id}>
              <TableCell className="text-center font-medium tabular-nums">{idx + 1}</TableCell>
              <TableCell>
                <Select
                  value={item.productId ? String(item.productId) : undefined}
                  onValueChange={(val) => updateFreeItem(item.id, "productId", val)}
                >
                  <SelectTrigger className="h-9 w-full">
                    <SelectValue placeholder="Select Product..." />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p: any) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell><Input value={item.offerNumber} onChange={e=>updateFreeItem(item.id, "offerNumber", e.target.value)} className="h-9" /></TableCell>
              <TableCell><Input value={item.freeProduct} onChange={e=>updateFreeItem(item.id, "freeProduct", e.target.value)} className="h-9" /></TableCell>
              <TableCell><Input type="number" min="1" value={item.freeQty} onChange={e=>updateFreeItem(item.id, "freeQty", e.target.value)} className="h-9 text-right" /></TableCell>
              <TableCell className="text-center">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-red-500" onClick={() => { if(freeItems.length > 1) setFreeItems(freeItems.filter((f: any)=>f.id !== item.id))}}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </CardContent>
  </Card>

  <SaleFinancialsCard
    mainQtyTotal={mainQtyTotal}
    freeQtyTotal={freeQtyTotal}
    totalQty={totalQty}
    itemsSum={itemsSum}
    financials={financials}
    isManualInvoiceAmount={isManualInvoiceAmount}
    onChangeField={handleFinancialFieldChange}
    onResetToItemsSum={() => {
      setIsManualInvoiceAmount(false);
      setFinancials((prev) => ({
        ...prev,
        invoiceAmount: itemsSum > 0 ? itemsSum.toFixed(2) : "0.00",
      }));
    }}
  />
</form>
        )}
      </FeatureGate>
    </DashboardLayout>
  );
}
