"use client";

import React, { useEffect, useState } from "react";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

  const { data: branches = [] } = api.inventory.getBranches.useQuery();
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
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
            <Building2 className="h-4 w-4 text-slate-500" />
            <select
              value={branchId ?? ""}
              onChange={(e) =>
                setBranchId(e.target.value ? Number(e.target.value) : undefined)
              }
              className="bg-transparent text-sm font-medium text-slate-800 outline-none"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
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
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          <span className="ml-2 text-sm text-slate-500">
            Computing Branch Performance Statement...
          </span>
        </div>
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
    </div>
  );
}
