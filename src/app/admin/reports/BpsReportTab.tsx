"use client";

import React, { useEffect, useMemo, useState } from "react";
import { api } from "@/trpc/react";
import {
  Download,
  Loader2,
  PackageCheck,
  TrendingUp,
  Users,
  IndianRupee,
  Award,
  Building2,
  Calendar,
  Plus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { TableSkeleton } from "@/components/ui/app-skeletons";
import { generateBpsWorkbookXLSX } from "@/lib/bps-excel";
import { toast } from "sonner";

export function BpsReportTab() {
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const [month, setMonth] = useState(defaultMonth);
  const [hasPickedMonth, setHasPickedMonth] = useState(false);
  const [branchId, setBranchId] = useState<number | undefined>(undefined);
  const [viewMode, setViewMode] = useState<"bps" | "srs" | "stock">("bps");
  const [isExporting, setIsExporting] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Add BPS Entry form state
  const [entryBranchId, setEntryBranchId] = useState<number>(2);
  const [entryGlId, setEntryGlId] = useState<string>("");
  const [entryUserId, setEntryUserId] = useState<string>("");
  const [entryDocMonth, setEntryDocMonth] = useState<string>(defaultMonth);
  const [entryPmdDays, setEntryPmdDays] = useState<number>(0);
  const [entryDemos, setEntryDemos] = useState<number>(0);
  const [entryCustomers, setEntryCustomers] = useState<number>(0);
  const [entryRevenue, setEntryRevenue] = useState<number>(0);
  const [entryFreshAdvance, setEntryFreshAdvance] = useState<number>(0);
  const [entryOldAdvance, setEntryOldAdvance] = useState<number>(0);
  const [plantQtys, setPlantQtys] = useState<
    Record<number, { single: number; disc: number; bulk: number; free: number }>
  >({});
  const [otherQtys, setOtherQtys] = useState<
    Record<number, { qty: number; isFree: boolean }>
  >({});

  const utils = api.useUtils();
  const { data: branches = [] } = api.inventory.getBranches.useQuery();
  const { data: glUsersData } = api.reports.getBpsGlUsers.useQuery(
    { branchId: entryBranchId },
    { enabled: isAddOpen },
  );
  const { data: availableMonths = [] } =
    api.reports.getAvailableBpsMonths.useQuery({ branchId });

  useEffect(() => {
    if (
      !hasPickedMonth &&
      availableMonths.length > 0 &&
      !availableMonths.includes(month)
    ) {
      setMonth(availableMonths[0]!);
    }
  }, [availableMonths, hasPickedMonth, month]);

  const { data: bps, isLoading } =
    api.reports.getBranchPerformanceStatement.useQuery({
      branchId,
      month,
    });

  useEffect(() => {
    if (branchId) setEntryBranchId(branchId);
    else if (branches.length > 0 && !entryBranchId) setEntryBranchId(branches[0]!.id);
  }, [branchId, branches, entryBranchId]);

  useEffect(() => {
    if (isAddOpen && month) {
      setEntryDocMonth(month);
    }
  }, [isAddOpen, month]);

  // Filter employees strictly to those under the selected GL
  const employeesUnderSelectedGl = useMemo(() => {
    const allEmps = glUsersData?.employees ?? [];
    if (!entryGlId) return [];
    const underGlIds = new Set(
      (glUsersData?.managerLinks ?? [])
        .filter((l) => l.managerId === entryGlId)
        .map((l) => l.userId),
    );
    return allEmps.filter((u) => underGlIds.has(u.id));
  }, [entryGlId, glUsersData?.employees, glUsersData?.managerLinks]);

  const createBpsEntry = api.reports.createBpsEntry.useMutation({
    onSuccess: (res) => {
      toast.success(
        `BPS entry saved for ${res.month} (₹${res.invoiceAmount.toLocaleString("en-IN")})`,
      );
      setHasPickedMonth(true);
      setMonth(res.month);
      setIsAddOpen(false);
      setEntryPmdDays(0);
      setEntryDemos(0);
      setEntryCustomers(0);
      setEntryRevenue(0);
      setEntryFreshAdvance(0);
      setEntryOldAdvance(0);
      setPlantQtys({});
      setOtherQtys({});
      void utils.reports.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  // Live auto-calculated BPS preview values
  const liveCalc = useMemo(() => {
    let paidUnits = 0;
    let freeUnits = 0;
    let plantsRev = 0;
    let othersRev = 0;
    let totalPoints = 0;

    for (const p of bps?.catalog.plants ?? []) {
      const q = plantQtys[p.id];
      if (!q) continue;
      const s = q.single || 0;
      const d = q.disc || 0;
      const b = q.bulk || 0;
      const f = q.free || 0;
      paidUnits += s + d + b;
      freeUnits += f;
      plantsRev +=
        s * p.price +
        d * (p.discPrice ?? p.price) +
        b * (p.bulkPrice ?? p.price);
      totalPoints += (s + d + b) * p.pointsPerQty;
    }

    for (const prod of [
      ...(bps?.catalog.singles ?? []),
      ...(bps?.catalog.combos ?? []),
    ]) {
      const q = otherQtys[prod.id];
      if (!q || !q.qty) continue;
      if (q.isFree) {
        freeUnits += q.qty;
      } else {
        paidUnits += q.qty;
        othersRev += q.qty * prod.price;
        totalPoints += q.qty * prod.pointsPerQty;
      }
    }

    const itemRev = plantsRev + othersRev;
    const totalRev = entryRevenue > 0 ? entryRevenue : itemRev;
    const totalAdvances = (entryFreshAdvance || 0) + (entryOldAdvance || 0);
    const balance = Math.max(0, totalRev - totalAdvances);
    const avgPmd = (entryPmdDays || 0) / 30;
    const cust = entryCustomers || 0;
    const demos = entryDemos || 0;
    return {
      paidUnits,
      freeUnits,
      itemRev,
      totalRev,
      totalPoints,
      totalAdvances,
      balance,
      avgPmd,
      dToC: cust > 0 ? demos / cust : 0,
    };
  }, [
    bps?.catalog.combos,
    bps?.catalog.plants,
    bps?.catalog.singles,
    entryCustomers,
    entryDemos,
    entryFreshAdvance,
    entryOldAdvance,
    entryPmdDays,
    entryRevenue,
    otherQtys,
    plantQtys,
  ]);

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryGlId) {
      toast.error("Please select a GL Name");
      return;
    }
    if (!entryUserId) {
      toast.error("Please select an Employee under the selected GL");
      return;
    }

    const items: {
      productId: number;
      pricingTier: "single" | "disc" | "bulk" | "free";
      quantity: number;
    }[] = [];

    for (const [pidStr, q] of Object.entries(plantQtys)) {
      const pid = Number(pidStr);
      if (q.single > 0) items.push({ productId: pid, pricingTier: "single", quantity: q.single });
      if (q.disc > 0) items.push({ productId: pid, pricingTier: "disc", quantity: q.disc });
      if (q.bulk > 0) items.push({ productId: pid, pricingTier: "bulk", quantity: q.bulk });
      if (q.free > 0) items.push({ productId: pid, pricingTier: "free", quantity: q.free });
    }
    for (const [pidStr, q] of Object.entries(otherQtys)) {
      if (q.qty > 0) {
        items.push({
          productId: Number(pidStr),
          pricingTier: q.isFree ? "free" : "single",
          quantity: q.qty,
        });
      }
    }

    createBpsEntry.mutate({
      branchId: entryBranchId,
      glId: entryGlId,
      userId: entryUserId,
      docMonth: entryDocMonth,
      pmdDays: entryPmdDays,
      demosCount: entryDemos,
      customersCount: entryCustomers,
      revenueAmount: liveCalc.totalRev,
      freshAdvanceAmount: entryFreshAdvance,
      oldAdvanceAmount: entryOldAdvance,
      items,
    });
  };

  const handleExport = async () => {
    if (!bps) return;
    try {
      setIsExporting(true);
      await generateBpsWorkbookXLSX(bps);
      toast.success("BPS Excel workbook downloaded");
    } catch {
      toast.error("Failed to generate BPS Excel workbook");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Controls Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1">
            <Building2 className="h-4 w-4 shrink-0 text-slate-500" />
            <Select
              value={branchId !== undefined ? String(branchId) : "__ALL__"}
              onValueChange={(v) =>
                setBranchId(v === "__ALL__" ? undefined : Number(v))
              }
            >
              <SelectTrigger className="h-8 border-0 bg-transparent px-1 text-sm font-medium text-slate-800 shadow-none focus:ring-0">
                <SelectValue placeholder="All Branches" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Branches</SelectItem>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1">
            <Calendar className="h-4 w-4 text-slate-500" />
            <Input
              type="month"
              value={month}
              onChange={(e) => {
                setHasPickedMonth(true);
                setMonth(e.target.value);
              }}
              className="h-8 w-40 border-0 bg-transparent p-0 text-sm font-medium shadow-none focus-visible:ring-0"
            />
          </div>

          <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: "bps", label: "BPS Matrix" },
                { id: "srs", label: "SRs Breakdown" },
                { id: "stock", label: "BOM Stock Recon" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  viewMode === tab.id
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => setIsAddOpen(true)}
            disabled={!bps}
            className="h-10 rounded-xl bg-blue-600 px-4 text-white hover:bg-blue-700"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add BPS Entry
          </Button>
          <Button
            onClick={handleExport}
            disabled={!bps || isExporting}
            className="h-10 rounded-xl bg-emerald-600 px-5 text-white hover:bg-emerald-700"
          >
            {isExporting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Export BPS Excel (.xlsx)
          </Button>
        </div>
      </div>

      {availableMonths.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Data Months:</span>
          {availableMonths.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setHasPickedMonth(true);
                setMonth(m);
              }}
              className={`rounded-full px-3 py-1 font-semibold transition-all ${
                month === m
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <TableSkeleton rows={6} cols={8} />
      ) : !bps ? null : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <IndianRupee className="h-4 w-4 text-emerald-600" />
                Total Branch Revenue
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                ₹{bps.totals.totalRevenue.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Plants ₹{bps.totals.plantsRevenue.toLocaleString("en-IN")} •
                Others ₹{bps.totals.othersRevenue.toLocaleString("en-IN")}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
                Coll/Adv ₹
                {(
                  bps.totals.receivedAmount + bps.totals.advanceAmount
                ).toLocaleString("en-IN")}{" "}
                • Bal ₹{bps.totals.pendingBalance.toLocaleString("en-IN")}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Award className="h-4 w-4 text-amber-600" />
                Total Points / Units
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {bps.totals.totalPoints.toFixed(1)} pts
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {bps.totals.totalUnits} paid • {bps.totals.freeUnits} free •{" "}
                {bps.totals.replacementsCount} repl ({bps.totals.replacedUnits}{" "}
                u)
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Users className="h-4 w-4 text-blue-600" />
                Team PMD & Demos
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {bps.totals.pmd} PMD
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {bps.totals.demos} demos • Avg PMD/G:{" "}
                {bps.totals.avgPmdPerGroup.toFixed(2)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <TrendingUp className="h-4 w-4 text-purple-600" />
                Branch Ratios
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                P/C {bps.totals.ratios.pToC.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                D/C {bps.totals.ratios.dToC.toFixed(2)} • D/S{" "}
                {bps.totals.ratios.dToS.toFixed(2)}
              </p>
            </div>
          </div>

          {/* BPS Matrix View */}
          {viewMode === "bps" && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-emerald-50 text-slate-800">
                      <th className="sticky left-0 z-10 border-r border-slate-200 bg-emerald-50 px-3 py-2.5 font-bold">
                        Sl
                      </th>
                      <th className="sticky left-10 z-10 min-w-[140px] border-r border-slate-200 bg-emerald-50 px-3 py-2.5 font-bold">
                        GC / GL
                      </th>
                      <th className="min-w-[140px] border-r border-slate-200 px-3 py-2.5 font-bold">
                        Manager
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">Grp</th>
                      <th className="px-2.5 py-2.5 text-right font-bold">SRs</th>
                      <th className="px-2.5 py-2.5 text-right font-bold">PMD</th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Avg PMD/G
                      </th>
                      <th className="border-r border-slate-200 px-2.5 py-2.5 text-right font-bold">
                        Demos
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Plants (S/D/B)
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Free Plants
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Total Units
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Points
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Revenue
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Repl.
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Cust.
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold">D/C</th>
                      <th className="px-2.5 py-2.5 text-right font-bold">D/S</th>
                      <th className="px-2.5 py-2.5 text-right font-bold">P/C</th>
                      <th className="px-2.5 py-2.5 text-right font-bold">
                        Rev / Head
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bps.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={19}
                          className="py-10 text-center text-sm text-slate-400"
                        >
                          No branch sales or activity recorded for {bps.month}.
                        </td>
                      </tr>
                    ) : (
                      bps.rows.map((r) => (
                        <tr
                          key={r.key}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="sticky left-0 z-10 border-r border-slate-100 bg-white px-3 py-2 font-medium text-slate-700">
                            {r.isOfficeSales ? "OFF" : r.sl}
                          </td>
                          <td className="sticky left-10 z-10 border-r border-slate-100 bg-white px-3 py-2 font-semibold text-slate-900">
                            {r.gcName}
                          </td>
                          <td className="border-r border-slate-100 px-3 py-2 text-slate-700">
                            {r.managerName}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.groupHeadcount}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.srCount}
                          </td>
                          <td className="px-2.5 py-2 text-right">{r.pmd}</td>
                          <td className="px-2.5 py-2 text-right">
                            {r.avgPmdPerGroup.toFixed(2)}
                          </td>
                          <td className="border-r border-slate-100 px-2.5 py-2 text-right">
                            {r.demos}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono">
                            {r.totalSinglePlants}/{r.totalDiscPlants}/
                            {r.totalBulkPlants}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.freePlants}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold">
                            {r.totalUnits}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold text-amber-700">
                            {r.totalPoints.toFixed(1)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold text-emerald-700">
                            ₹{r.totalRevenue.toLocaleString("en-IN")}
                          </td>
                          <td className="px-2.5 py-2 text-right text-amber-700">
                            {r.replacementsCount}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.customersCount}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.ratios.dToC.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.ratios.dToS.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {r.ratios.pToC.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-medium text-blue-700">
                            ₹
                            {Math.round(
                              r.productivityPerHead.revenue,
                            ).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))
                    )}
                    {bps.rows.length > 0 && (
                      <tr className="border-t-2 border-emerald-300 bg-emerald-100/70 font-bold text-slate-900">
                        <td className="sticky left-0 z-10 bg-emerald-100 px-3 py-2.5">
                          Total
                        </td>
                        <td className="sticky left-10 z-10 bg-emerald-100 px-3 py-2.5">
                          Total Branch
                        </td>
                        <td className="px-3 py-2.5">—</td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.groupHeadcount}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.srCount}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.pmd}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.avgPmdPerGroup.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.demos}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono">
                          {bps.totals.totalSinglePlants}/
                          {bps.totals.totalDiscPlants}/
                          {bps.totals.totalBulkPlants}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.freePlants}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.totalUnits}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.totalPoints.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          ₹{bps.totals.totalRevenue.toLocaleString("en-IN")}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.replacementsCount}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.customersCount}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.ratios.dToC.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.ratios.dToS.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {bps.totals.ratios.pToC.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          ₹
                          {Math.round(
                            bps.totals.productivityPerHead.revenue,
                          ).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SRs Sheet View */}
          {viewMode === "srs" && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700">
                      <th className="px-4 py-3">Sl</th>
                      <th className="px-4 py-3">SR Name</th>
                      <th className="px-4 py-3">E-Code</th>
                      <th className="px-4 py-3">Manager</th>
                      <th className="px-4 py-3 text-right">PMD</th>
                      <th className="px-4 py-3 text-right">Demos</th>
                      <th className="px-4 py-3 text-right">Paid Units</th>
                      <th className="px-4 py-3 text-right">Free Units</th>
                      <th className="px-4 py-3 text-right">Points</th>
                      <th className="px-4 py-3 text-right">Revenue</th>
                      <th className="px-4 py-3 text-right">Repl.</th>
                      <th className="px-4 py-3 text-right">Cust.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bps.srRows.map((sr) => (
                      <tr key={sr.userId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">{sr.sl}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {sr.srName}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-500">
                          {sr.employeeCode ?? "—"}
                        </td>
                        <td className="px-4 py-2.5">{sr.managerName}</td>
                        <td className="px-4 py-2.5 text-right">{sr.pmd}</td>
                        <td className="px-4 py-2.5 text-right">{sr.demos}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">
                          {sr.totalUnits}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {sr.freeUnits}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-amber-700">
                          {sr.totalPoints.toFixed(1)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                          ₹{sr.totalRevenue.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-2.5 text-right text-amber-700">
                          {sr.replacementsCount}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {sr.customersCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Item-Wise BOM Stock Reconciliation View */}
          {viewMode === "stock" && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
                <PackageCheck className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-800">
                  Item-Wise Physical Stock Reconciliation (Includes Combi-Pack BOM Explosion)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700">
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Physical Item</th>
                      <th className="px-4 py-3">Unit</th>
                      <th className="px-4 py-3 text-right">
                        Sold Physical Qty (w/ BOM)
                      </th>
                      <th className="px-4 py-3 text-right">
                        Replaced Qty
                      </th>
                      <th className="px-4 py-3 text-right">Closing Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bps.stockReconciliation.map((item) => (
                      <tr key={item.productId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-slate-500">
                          {item.sku}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {item.name}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {item.unitLabel ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-blue-700">
                          {item.soldPhysicalQty}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-amber-700">
                          {item.replacedQty}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold">
                          {item.closingStock}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Admin Add BPS Entry Dialog with Live Auto-Calculations */}
      <Dialog
        open={isAddOpen && !!bps}
        onOpenChange={(open) => {
          if (!open) setIsAddOpen(false);
        }}
      >
        <DialogContent className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden p-0">
          <DialogHeader className="border-b border-slate-200 bg-slate-50 px-6 py-4">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Add BPS Entry
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Select GL &amp; Employee, Doc Month, and enter PMD, Demo, Customer,
              Revenue, Fresh Advance &amp; Old Advance.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSaveEntry}
            className="flex-1 space-y-6 overflow-y-auto p-6"
          >
            {/* GL, Employee & Doc Month */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Branch
                </label>
                <Select
                  value={String(entryBranchId)}
                  onValueChange={(v) => {
                    setEntryBranchId(Number(v));
                    setEntryGlId("");
                    setEntryUserId("");
                  }}
                >
                  <SelectTrigger className="w-full rounded-xl bg-white text-sm">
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
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Doc Month *
                </label>
                <Input
                  type="month"
                  required
                  value={entryDocMonth}
                  onChange={(e) => setEntryDocMonth(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  GL Name *
                </label>
                <Select
                  value={entryGlId || undefined}
                  onValueChange={(v) => {
                    setEntryGlId(v);
                    setEntryUserId("");
                  }}
                >
                  <SelectTrigger className="w-full rounded-xl bg-white text-sm">
                    <SelectValue placeholder="Select GL..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(glUsersData?.gls ?? []).map((gl) => (
                      <SelectItem key={gl.id} value={gl.id}>
                        {gl.firstName} {gl.lastName}{" "}
                        {gl.employeeCode ? `(${gl.employeeCode})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Employee (Under Selected GL) *
                </label>
                <Select
                  disabled={!entryGlId}
                  value={entryUserId || undefined}
                  onValueChange={setEntryUserId}
                >
                  <SelectTrigger className="w-full rounded-xl bg-white text-sm disabled:bg-slate-100 disabled:text-slate-400">
                    <SelectValue
                      placeholder={
                        entryGlId
                          ? employeesUnderSelectedGl.length > 0
                            ? "Select Employee..."
                            : "No employees under this GL"
                          : "Select a GL first..."
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {employeesUnderSelectedGl.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.firstName} {u.lastName}{" "}
                        {u.employeeCode ? `(${u.employeeCode})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              </div>

              {/* Core 6 Fields: PMD, Demo, Customer, Revenue, Fresh Advance, Old Advance */}
              <div className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    PMD
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={31}
                    value={entryPmdDays}
                    onChange={(e) =>
                      setEntryPmdDays(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Demo
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={entryDemos}
                    onChange={(e) =>
                      setEntryDemos(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Customer
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={entryCustomers}
                    onChange={(e) =>
                      setEntryCustomers(
                        Math.max(0, Number(e.target.value) || 0),
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Revenue (₹)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={entryRevenue}
                    onChange={(e) =>
                      setEntryRevenue(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Fresh Advance (₹)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={entryFreshAdvance}
                    onChange={(e) =>
                      setEntryFreshAdvance(
                        Math.max(0, Number(e.target.value) || 0),
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Old Advance (₹)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={entryOldAdvance}
                    onChange={(e) =>
                      setEntryOldAdvance(
                        Math.max(0, Number(e.target.value) || 0),
                      )
                    }
                  />
                </div>
              </div>

              {/* Live Auto-Calculated Preview Strip */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs md:grid-cols-6">
                <div>
                  <p className="text-slate-500">Paid / Free Units</p>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    {liveCalc.paidUnits} / {liveCalc.freeUnits}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total Revenue</p>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    ₹{liveCalc.totalRev.toLocaleString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Points</p>
                  <p className="mt-1 text-sm font-bold text-amber-700">
                    {liveCalc.totalPoints.toFixed(1)} pts
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total Advances</p>
                  <p className="mt-1 text-sm font-bold text-emerald-700">
                    ₹{liveCalc.totalAdvances.toLocaleString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Pending Balance</p>
                  <p className="mt-1 text-sm font-bold text-red-600">
                    ₹{liveCalc.balance.toLocaleString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Avg PMD / D:C</p>
                  <p className="mt-1 text-sm font-bold text-indigo-700">
                    {liveCalc.avgPmd.toFixed(2)} • {liveCalc.dToC.toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Plants (Single / Disc / Bulk / Free) */}
              <div>
                <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-600 uppercase">
                  Plants (Single / Disc / Bulk / Free)
                </h3>
                <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 font-bold text-slate-700">
                      <tr>
                        <th className="px-3 py-2">Plant</th>
                        <th className="px-2 py-2 text-right">Single</th>
                        <th className="px-2 py-2 text-right">Disc</th>
                        <th className="px-2 py-2 text-right">Bulk</th>
                        <th className="px-2 py-2 text-right">Free</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(bps?.catalog.plants ?? []).map((p) => {
                        const q = plantQtys[p.id] ?? {
                          single: 0,
                          disc: 0,
                          bulk: 0,
                          free: 0,
                        };
                        const setTier = (
                          tier: "single" | "disc" | "bulk" | "free",
                          val: number,
                        ) =>
                          setPlantQtys((prev) => ({
                            ...prev,
                            [p.id]: { ...q, [tier]: Math.max(0, val || 0) },
                          }));
                        return (
                          <tr key={p.id}>
                            <td className="px-3 py-1.5 font-medium text-slate-800">
                              {p.name}{" "}
                              <span className="text-[10px] text-slate-400">
                                (₹{p.price}/{p.discPrice ?? p.price}/
                                {p.bulkPrice ?? p.price})
                              </span>
                            </td>
                            {(["single", "disc", "bulk", "free"] as const).map(
                              (tier) => (
                                <td key={tier} className="px-2 py-1 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    value={q[tier] || ""}
                                    onChange={(e) =>
                                      setTier(tier, Number(e.target.value))
                                    }
                                    placeholder="0"
                                    className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs"
                                  />
                                </td>
                              ),
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Single & Combi Products */}
              <div>
                <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-600 uppercase">
                  Single & Combi Products
                </h3>
                <div className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 font-bold text-slate-700">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-2 py-2 text-right">Rate</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-center">Free?</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(bps
                        ? [...bps.catalog.singles, ...bps.catalog.combos]
                        : []
                      ).map(
                        (prod) => {
                          const q = otherQtys[prod.id] ?? {
                            qty: 0,
                            isFree: false,
                          };
                          return (
                            <tr key={prod.id}>
                              <td className="px-3 py-1.5 font-medium text-slate-800">
                                {prod.name}{" "}
                                <span className="text-[10px] text-slate-400">
                                  ({prod.productType})
                                </span>
                              </td>
                              <td className="px-2 py-1.5 text-right text-slate-500">
                                ₹{prod.price}
                              </td>
                              <td className="px-2 py-1 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  value={q.qty || ""}
                                  onChange={(e) =>
                                    setOtherQtys((prev) => ({
                                      ...prev,
                                      [prod.id]: {
                                        ...q,
                                        qty: Math.max(
                                          0,
                                          Number(e.target.value) || 0,
                                        ),
                                      },
                                    }))
                                  }
                                  placeholder="0"
                                  className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs"
                                />
                              </td>
                              <td className="px-3 py-1 text-center">
                                <input
                                  type="checkbox"
                                  checked={q.isFree}
                                  onChange={(e) =>
                                    setOtherQtys((prev) => ({
                                      ...prev,
                                      [prod.id]: {
                                        ...q,
                                        isFree: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                              </td>
                            </tr>
                          );
                        },
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createBpsEntry.isPending}
                  className="bg-blue-600 text-white hover:bg-blue-700"
                >
                  {createBpsEntry.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  Save BPS Entry
                </Button>
              </div>
            </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
