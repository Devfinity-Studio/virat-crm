"use client";

import { FeatureGate } from "@/app/_components/auth/FeatureGate";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/trpc/react";
import { DashboardLayout } from "@/app/_components/layout/DashboardLayout";
import {
  BarChart3,
  Download,
  Users,
  User as UserIcon,
  Layers,
  Calendar,
  CheckCircle2,
  Clock,
  TrendingUp,
  Wallet,
  Printer,
  Check,
  ChevronsUpDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Skeleton } from "@/components/ui/skeleton";
import { RoutePageSkeleton } from "@/components/ui/app-skeletons";
import {
  generateSalesXLSX,
  generateAttendanceXLSX,
  generateIndividualReportXLSX,
} from "@/lib/excel";
import { generateSalesPDF, generateAttendancePDF } from "@/lib/pdf";
import { BpsReportTab } from "./BpsReportTab";
import { type LucideIcon } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ChartTooltip,
  Legend as ChartLegend,
} from "recharts";

interface YearlyStat {
  year: number;
  revenue: number;
  collected?: number;
  orders: number;
  replacements?: number;
  visits: number;
  growthPct?: number | null;
}

const PRESETS = [
  { value: "today", label: "Daily" },
  { value: "30d", label: "30 Days" },
  { value: "month", label: "By Month" },
  { value: "range", label: "Date Range" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
  { value: "all", label: "Lifetime" },
] as const;

const SCOPES = [
  { value: "branch", label: "Branch", icon: BarChart3 },
  { value: "individual", label: "Individual", icon: UserIcon },
  { value: "team", label: "Immediate Team", icon: Users },
  { value: "management", label: "Full Subtree", icon: Layers },
] as const;

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <DashboardLayout>
          <RoutePageSkeleton />
        </DashboardLayout>
      }
    >
      <ReportsPageContent />
    </Suspense>
  );
}

function ReportsPageContent() {
  const searchParams = useSearchParams();
  const initialUserId = searchParams ? searchParams.get("userId") : null;
  const initialTab = searchParams?.get("tab");
  const initialPreview = searchParams?.get("preview");

  const [activeTab, setActiveTab] = useState<"overview" | "predictive" | "bps">(
    initialTab === "overview" || initialTab === "predictive" || initialTab === "bps"
      ? initialTab
      : initialUserId
        ? "overview"
        : "bps",
  );
  const [preset, setPreset] = useState<
    "today" | "7d" | "30d" | "quarter" | "year" | "all" | "month" | "range"
  >(initialUserId ? "30d" : "all");
  const [selectedMonth, setSelectedMonth] = useState<string>("2026-09");
  const [startDate, setStartDate] = useState<string>("2026-09-01");
  const [endDate, setEndDate] = useState<string>("2026-09-30");
  const [scope, setScope] = useState<
    "individual" | "team" | "management" | "branch"
  >(initialUserId ? "individual" : "branch");
  const [branchId, setBranchId] = useState<number | null>(null);
  const [targetId, setTargetId] = useState<string | null>(initialUserId);
  const [previewTab, setPreviewTab] = useState<"sales" | "location">(
    initialPreview === "location" ? "location" : "sales",
  );

  const { data: branches = [] } = api.inventory.getBranches.useQuery();
  const { data: availableMonths = [] } =
    api.reports.getAvailableBpsMonths.useQuery(
      branchId ? { branchId } : undefined,
    );
  const { data: selectableUsers } = api.reports.getSelectableUsers.useQuery();
  const { data: reportData, isLoading } = api.reports.getReportData.useQuery(
    {
      preset,
      scope,
      branchId: scope === "branch" ? branchId : undefined,
      month: preset === "month" ? selectedMonth : undefined,
      startDate: preset === "range" ? startDate : undefined,
      endDate: preset === "range" ? endDate : undefined,
      targetId: scope !== "branch" ? (targetId ?? undefined) : undefined,
    },
    { enabled: !!scope },
  );

  const { data: forecastData, isLoading: isForecastLoading } =
    api.reports.getSalesForecast.useQuery(
      {
        scope,
        branchId: scope === "branch" ? branchId : undefined,
        targetId: scope !== "branch" ? (targetId ?? undefined) : undefined,
      },
      { enabled: activeTab === "predictive" },
    );

  const handleDownloadSales = async () => {
    if (!reportData?.sales) return;
    const filename = `Sales_Report_${scope}_${preset}_${new Date().toISOString().split("T")[0]}`;
    await generateSalesXLSX(reportData.sales, filename);
  };

  const handleDownloadSalesPDF = () => {
    if (!reportData?.sales) return;
    const filename = `Sales_Report_${scope}_${preset}_${new Date().toISOString().split("T")[0]}`;
    generateSalesPDF(reportData.sales, filename);
  };

  const handleDownloadAttendance = async () => {
    if (!reportData?.attendance) return;
    const filename = `Attendance_Report_${scope}_${preset}_${new Date().toISOString().split("T")[0]}`;
    await generateAttendanceXLSX(reportData.attendance, filename);
  };

  const handleDownloadAttendancePDF = () => {
    if (!reportData?.attendance) return;
    const filename = `Attendance_Report_${scope}_${preset}_${new Date().toISOString().split("T")[0]}`;
    generateAttendancePDF(reportData.attendance, filename);
  };

  return (
    <DashboardLayout>
      <FeatureGate featureKey="reports">
        <div className="flex flex-col space-y-8">
          {/* Header */}
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-gray-900">
              Intelligence Reports
            </h1>
            <p className="mt-2 text-lg text-gray-500">
              Generate and export deep-dive performance insights.
            </p>
          </div>

          {/* Tabs switcher */}
          <div className="flex space-x-2 border-b border-gray-100 pb-px">
            <button
              onClick={() => setActiveTab("bps")}
              className={cn(
                "relative flex items-center space-x-2 border-b-2 px-4 pb-4 text-sm font-semibold transition-all",
                activeTab === "bps"
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-gray-400 hover:text-gray-600",
              )}
            >
              <BarChart3 className="h-4 w-4" />
              <span>Branch Performance (BPS)</span>
              <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                Excel
              </span>
            </button>
            <button
              onClick={() => setActiveTab("overview")}
              className={cn(
                "relative border-b-2 px-4 pb-4 text-sm font-semibold transition-all",
                activeTab === "overview"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-400 hover:text-gray-600",
              )}
            >
              Performance Overview
            </button>
            <button
              onClick={() => setActiveTab("predictive")}
              className={cn(
                "relative flex items-center space-x-2 border-b-2 px-4 pb-4 text-sm font-semibold transition-all",
                activeTab === "predictive"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-400 hover:text-gray-600",
              )}
            >
              <TrendingUp className="h-4 w-4" />
              <span>Predictive Forecasting</span>
              <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold tracking-wider text-blue-600 uppercase">
                Beta
              </span>
            </button>
          </div>

          {activeTab === "bps" ? (
            <BpsReportTab />
          ) : activeTab === "predictive" ? (
            <div className="animate-in fade-in flex flex-col space-y-8 duration-300">
              {/* Configuration (just Scope & Target) */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Scope Selection */}
                <div className="space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                  <div className="flex items-center space-x-2 font-semibold text-purple-600">
                    <Layers className="h-5 w-5" />
                    <span>Reporting Scope</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SCOPES.map((s) => (
                      <button
                        key={s.value}
                        onClick={() => setScope(s.value)}
                        className={cn(
                          "flex items-center space-x-2 rounded-xl px-4 py-2 text-sm font-medium transition-all",
                          scope === s.value
                            ? "bg-purple-600 text-white shadow-md shadow-purple-100"
                            : "bg-gray-50 text-gray-600 hover:bg-gray-100",
                        )}
                      >
                        <s.icon className="h-4 w-4" />
                        <span>{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Target / Branch Selection */}
                <div className="space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                  <div className="flex items-center space-x-2 font-semibold text-green-600">
                    <Users className="h-5 w-5" />
                    <span>
                      {scope === "branch" ? "Branch Filter" : "Target Entity"}
                    </span>
                  </div>
                  {scope === "branch" ? (
                    <Select
                      value={branchId !== null ? String(branchId) : "__ALL__"}
                      onValueChange={(v) =>
                        setBranchId(v === "__ALL__" ? null : Number(v))
                      }
                    >
                      <SelectTrigger className="w-full rounded-xl border-slate-200 bg-white">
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
                  ) : (
                    <TargetUserSelect
                      targetId={targetId}
                      setTargetId={setTargetId}
                      selectableUsers={selectableUsers}
                    />
                  )}
                </div>
              </div>

              {/* Projections Stats */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <StatCard
                  title="Forecasted Next Month"
                  value={
                    isForecastLoading ? (
                      <Skeleton className="mt-1 h-7 w-28 rounded" />
                    ) : (
                      `₹${(forecastData?.stats.nextMonthRevenue ?? 0).toLocaleString("en-IN")}`
                    )
                  }
                  icon={TrendingUp}
                  color="blue"
                />
                <StatCard
                  title="Historical Monthly Trend"
                  value={
                    isForecastLoading ? (
                      <Skeleton className="mt-1 h-7 w-20 rounded" />
                    ) : (
                      `${(forecastData?.stats.trend ?? 0) >= 0 ? "+" : ""}${forecastData?.stats.trend ?? 0}%`
                    )
                  }
                  icon={BarChart3}
                  color="purple"
                />
                <StatCard
                  title="Prediction Confidence"
                  value={
                    isForecastLoading ? (
                      <Skeleton className="mt-1 h-7 w-24 rounded" />
                    ) : (
                      `${forecastData?.stats.confidence ?? 50}% R² Score`
                    )
                  }
                  icon={CheckCircle2}
                  color="green"
                />
              </div>

              {/* Sales Forecast Chart */}
              <div className="space-y-6 rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
                <div>
                  <h3 className="flex items-center space-x-2 text-xl font-bold text-gray-900">
                    <TrendingUp className="h-6 w-6 text-blue-600" />
                    <span>Sales Trend & Projection Curve</span>
                  </h3>
                  <p className="mt-1 text-xs text-gray-400">
                    12-Month Trailing Historical Sales (Solid) vs 3-Month Future
                    Projections (Dotted).
                  </p>
                </div>

                <div className="h-[400px] w-full pt-4">
                  {isForecastLoading ? (
                    <Skeleton className="h-full w-full rounded-2xl" />
                  ) : !forecastData ||
                    (forecastData.history.length === 0 &&
                      forecastData.forecast.length === 0) ? (
                    <div className="flex h-full items-center justify-center text-gray-400">
                      No sales data available for projection in this scope.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={[
                          ...forecastData.history.map((h, idx) => ({
                            period: h.period,
                            Actual: h.revenue,
                            Forecast:
                              idx === forecastData.history.length - 1
                                ? h.revenue
                                : null,
                            Optimistic:
                              idx === forecastData.history.length - 1
                                ? h.revenue
                                : null,
                            Pessimistic:
                              idx === forecastData.history.length - 1
                                ? h.revenue
                                : null,
                          })),
                          ...forecastData.forecast.map((f) => ({
                            period: f.period,
                            Actual: null,
                            Forecast: f.revenue,
                            Optimistic: f.optimistic,
                            Pessimistic: f.pessimistic,
                          })),
                        ]}
                        margin={{ top: 10, right: 30, left: 20, bottom: 5 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis
                          dataKey="period"
                          stroke="#94a3b8"
                          fontSize={11}
                        />
                        <YAxis
                          stroke="#94a3b8"
                          fontSize={11}
                          tickFormatter={(v) =>
                            `₹${v >= 1000 ? v / 1000 + "k" : v}`
                          }
                        />
                        <ChartTooltip
                          formatter={(value: unknown, name: unknown) => {
                            const numVal =
                              typeof value === "number" ||
                              typeof value === "string"
                                ? Number(value)
                                : null;
                            return [
                              numVal ? `₹${numVal.toLocaleString("en-IN")}` : "N/A",
                              String(name),
                            ];
                          }}
                          contentStyle={{
                            backgroundColor: "rgba(255, 255, 255, 0.95)",
                            borderRadius: "16px",
                            border: "1px solid #e2e8f0",
                            boxShadow: "0 10px 15px -3px rgba(0,0,0,0.05)",
                          }}
                        />
                        <ChartLegend
                          wrapperStyle={{ fontSize: 11, paddingTop: 10 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="Actual"
                          stroke="#2563eb"
                          strokeWidth={3}
                          dot={{ r: 4, strokeWidth: 1 }}
                          activeDot={{ r: 6 }}
                          name="Actual Sales"
                        />
                        <Line
                          type="monotone"
                          dataKey="Forecast"
                          stroke="#4f46e5"
                          strokeWidth={3}
                          strokeDasharray="5 5"
                          dot={{ r: 4, strokeWidth: 1 }}
                          name="Projected Forecast"
                        />
                        <Line
                          type="monotone"
                          dataKey="Optimistic"
                          stroke="#10b981"
                          strokeWidth={1.5}
                          strokeDasharray="3 3"
                          dot={false}
                          name="Optimistic (+95%)"
                        />
                        <Line
                          type="monotone"
                          dataKey="Pessimistic"
                          stroke="#f43f5e"
                          strokeWidth={1.5}
                          strokeDasharray="3 3"
                          dot={false}
                          name="Pessimistic (-95%)"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              {/* Projections breakdown list */}
              <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
                <div className="border-b border-gray-50 bg-gray-50/50 p-6">
                  <h3 className="flex items-center space-x-2 font-bold text-gray-900">
                    <CheckCircle2 className="h-5 w-5 text-indigo-600" />
                    <span>Forecast Projection Range Breakdown</span>
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 text-xs font-bold tracking-wider text-gray-500 uppercase">
                      <tr>
                        <th className="px-6 py-4">Projection Period</th>
                        <th className="px-6 py-4">Pessimistic Lower Bound</th>
                        <th className="px-6 py-4">Expected Forecast</th>
                        <th className="px-6 py-4">Optimistic Upper Bound</th>
                        <th className="px-6 py-4">Accuracy Confidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {isForecastLoading ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-6 py-8 text-center text-gray-400"
                          >
                            Loading forecast table...
                          </td>
                        </tr>
                      ) : !forecastData ||
                        forecastData.forecast.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-6 py-8 text-center text-gray-400"
                          >
                            No projections available.
                          </td>
                        </tr>
                      ) : (
                        forecastData.forecast.map((f, idx) => (
                          <tr
                            key={f.period}
                            className="transition-colors hover:bg-gray-50/50"
                          >
                            <td className="px-6 py-4 font-semibold text-gray-900">
                              {f.period}
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-red-600">
                              ₹{f.pessimistic.toLocaleString("en-IN")}
                            </td>
                            <td className="px-6 py-4 text-sm font-bold text-indigo-600">
                              ₹{f.revenue.toLocaleString("en-IN")}
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-green-600">
                              ₹{f.optimistic.toLocaleString("en-IN")}
                            </td>
                            <td className="px-6 py-4">
                              <span
                                className={cn(
                                  "rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase",
                                  idx === 0
                                    ? "bg-green-100 text-green-700"
                                    : idx === 1
                                      ? "bg-yellow-100 text-yellow-700"
                                      : "bg-orange-100 text-orange-700",
                                )}
                              >
                                {idx === 0
                                  ? "High Confidence"
                                  : idx === 1
                                    ? "Moderate"
                                    : "Speculative"}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Configuration Grid */}
              <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Timeframe Selection */}
                <div className="space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                  <div className="flex items-center space-x-2 font-semibold text-blue-600">
                    <Calendar className="h-5 w-5" />
                    <span>Timeframe</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {PRESETS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPreset(p.value)}
                        className={cn(
                          "rounded-xl px-4 py-2 text-sm font-medium transition-all",
                          preset === p.value
                            ? "bg-blue-600 text-white shadow-md shadow-blue-100"
                            : "bg-gray-50 text-gray-600 hover:bg-gray-100",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  {preset === "month" && (
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <input
                        type="month"
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-800"
                      />
                      {availableMonths.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSelectedMonth(m)}
                          className={cn(
                            "rounded-full px-2.5 py-1 text-xs font-semibold transition-all",
                            selectedMonth === m
                              ? "bg-blue-600 text-white"
                              : "bg-gray-100 text-gray-600 hover:bg-gray-200",
                          )}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  )}
                  {preset === "range" && (
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-gray-400 uppercase">
                          From Date
                        </label>
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-800"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-gray-400 uppercase">
                          To Date
                        </label>
                        <input
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-800"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Scope Selection */}
                <div className="space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                  <div className="flex items-center space-x-2 font-semibold text-purple-600">
                    <Layers className="h-5 w-5" />
                    <span>Reporting Scope</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SCOPES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => setScope(s.value)}
                        className={cn(
                          "flex items-center space-x-2 rounded-xl px-4 py-2 text-sm font-medium transition-all",
                          scope === s.value
                            ? "bg-purple-600 text-white shadow-md shadow-purple-100"
                            : "bg-gray-50 text-gray-600 hover:bg-gray-100",
                        )}
                      >
                        <s.icon className="h-4 w-4" />
                        <span>{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Target / Branch Selection */}
                <div className="space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                  <div className="flex items-center space-x-2 font-semibold text-green-600">
                    <Users className="h-5 w-5" />
                    <span>
                      {scope === "branch" ? "Branch Filter" : "Target Entity"}
                    </span>
                  </div>
                  {scope === "branch" ? (
                    <Select
                      value={branchId !== null ? String(branchId) : "__ALL__"}
                      onValueChange={(v) =>
                        setBranchId(v === "__ALL__" ? null : Number(v))
                      }
                    >
                      <SelectTrigger className="w-full rounded-xl border-slate-200 bg-white">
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
                  ) : (
                    <TargetUserSelect
                      targetId={targetId}
                      setTargetId={setTargetId}
                      selectableUsers={selectableUsers}
                    />
                  )}
                </div>
              </div>

              {/* Summary Stats (non-individual scopes) */}
              {scope !== "individual" && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                <StatCard
                  title="Total Revenue"
                  value={`₹${(reportData?.summary.revenue ?? 0).toLocaleString("en-IN")}`}
                  icon={TrendingUp}
                  color="blue"
                />
                <StatCard
                  title="Collected & Advances"
                  value={`₹${(reportData?.summary.collected ?? 0).toLocaleString("en-IN")}`}
                  icon={Wallet}
                  color="green"
                />
                <StatCard
                  title="Pending Balance"
                  value={`₹${(reportData?.summary.balance ?? 0).toLocaleString("en-IN")}`}
                  icon={Wallet}
                  color="red"
                />
                <StatCard
                  title="Sales Orders"
                  value={reportData?.summary.orders ?? 0}
                  icon={CheckCircle2}
                  color="green"
                />
                <StatCard
                  title="Replacements"
                  value={reportData?.summary.replacements ?? 0}
                  icon={Layers}
                  color="purple"
                />
                <StatCard
                  title="PMD / Field Visits"
                  value={`${reportData?.summary.pmd ?? 0} PMD • ${reportData?.summary.visits ?? 0} GPS`}
                  icon={Clock}
                  color="blue"
                />
              </div>
              )}

              {/* Individual Report — Crystal/Excel EMPLOYEE INDIVIDUAL PERFORMANCE REPORT */}
              {scope === "individual" && reportData?.individualReport && (() => {
                const rep = reportData.individualReport;
                const fmtDate = (d: Date | string | null | undefined) =>
                  d
                    ? new Date(d).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";
                const fmtMon = (ym: string) => {
                  const [y, m] = ym.split("-");
                  const names = [
                    "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
                    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
                  ];
                  const idx = Number(m) - 1;
                  return idx >= 0 && idx < 12 && y ? `${names[idx]}${y}` : ym;
                };
                const periodLabel = `${fmtMon(rep.dateRange.start.slice(0, 7))} to ${fmtMon(rep.dateRange.end.slice(0, 7))}`;
                const dashOrNum = (v: number, decimals = 0) =>
                  v === 0 ? "-" : decimals > 0 ? v.toFixed(decimals) : Math.round(v).toString();

                const renderMetricCells = (
                  d: typeof rep.grandTotal,
                  textColorClass = "text-slate-900",
                ) => (
                  <>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.personalPmd, 1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.personalPoints, 1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.personalCust)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.groups, d.groups % 1 === 0 ? 0 : 1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {Math.round(d.groupPoints)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-right font-mono ${textColorClass}`}>
                      {Math.round(d.revenue)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {Math.round(d.avgSellingPricePP)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {d.avgPmdPG.toFixed(2)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {d.pointsPG.toFixed(1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.plantsPG, 1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.growminPG, 1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {dashOrNum(d.othersPG, 1)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {d.dc.toFixed(2)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {d.pc.toFixed(2)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {Math.round(d.prodDemos)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {Math.round(d.prodPoints)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-center font-mono ${textColorClass}`}>
                      {Math.round(d.prodCust)}
                    </td>
                    <td className={`border border-slate-400 px-1.5 py-1.5 text-right font-mono ${textColorClass}`}>
                      {Math.round(d.prodRevenue)}
                    </td>
                  </>
                );

                return (
                  <div className="overflow-hidden rounded-2xl border border-slate-400 bg-white shadow-sm">
                    {/* Top Action Bar (hidden when printing) */}
                    <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-emerald-800 px-5 py-3 text-white">
                      <div className="flex items-center gap-2 text-sm font-bold tracking-wide">
                        <BarChart3 className="h-4 w-4 text-emerald-200" />
                        <span>EMPLOYEE INDIVIDUAL PERFORMANCE REPORT</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="flex items-center gap-1.5 rounded-lg bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Print Report</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const safeName = rep.profile.name.replace(
                              /[^a-zA-Z0-9_-]+/g,
                              "_",
                            );
                            void generateIndividualReportXLSX(
                              rep,
                              `Individual_Report_${safeName}_${rep.dateRange.start}_to_${rep.dateRange.end}`,
                            );
                          }}
                          className="flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download Excel (.xlsx)</span>
                        </button>
                      </div>
                    </div>

                    {/* Report Sheet Content */}
                    <div className="p-4 sm:p-6">
                      {/* Title & Timestamp */}
                      <div className="mb-2 flex items-end justify-between">
                        <div className="w-28" />
                        <h2 className="text-center text-sm font-extrabold tracking-wide text-slate-900 uppercase sm:text-base">
                          EMPLOYEE INDIVIDUAL PERFORMANCE REPORT
                        </h2>
                        <div className="text-right text-[10px] leading-tight text-slate-600">
                          <div className="font-semibold">Page 1 of 1</div>
                          <div>{new Date().toLocaleString("en-GB")}</div>
                        </div>
                      </div>

                      {/* Boxed Profile Header Block */}
                      <div className="mb-3 grid grid-cols-1 border border-slate-700 md:grid-cols-12">
                        {/* Left Photo Box */}
                        <div className="flex items-center justify-center border-b border-slate-700 p-2 md:col-span-2 md:border-r md:border-b-0">
                          {rep.profile.profilePhoto ? (
                            <img
                              src={rep.profile.profilePhoto}
                              alt={rep.profile.name}
                              className="h-24 w-20 border border-slate-400 object-cover"
                            />
                          ) : (
                            <div className="flex h-24 w-20 items-center justify-center border border-slate-400 bg-slate-100 text-xl font-bold text-slate-700">
                              {rep.profile.name
                                .split(" ")
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join("")}
                            </div>
                          )}
                        </div>

                        {/* Center 3x3 Info Grid */}
                        <div className="grid grid-cols-1 text-[11px] sm:grid-cols-3 md:col-span-8">
                          <div className="border-b border-dashed border-slate-400 px-2.5 py-1.5 sm:border-r">
                            <div className="text-[10px] text-slate-500">Name</div>
                            <div className="font-bold text-slate-900">
                              {rep.profile.employeeCode
                                ? `${rep.profile.employeeCode} - ${rep.profile.name.toUpperCase()}`
                                : rep.profile.name.toUpperCase()}
                            </div>
                          </div>
                          <div className="border-b border-dashed border-slate-400 px-2.5 py-1.5 sm:border-r">
                            <div className="text-[10px] text-slate-500">
                              Father name
                            </div>
                            <div className="font-bold text-slate-900">
                              {(rep.profile.fatherName ?? "—").toUpperCase()}
                            </div>
                          </div>
                          <div className="border-b border-dashed border-slate-400 px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-500">
                              Designation
                            </div>
                            <div className="font-bold text-slate-900">
                              {rep.profile.designation.toUpperCase()}
                            </div>
                          </div>

                          <div className="border-b border-dashed border-slate-400 px-2.5 py-1.5 sm:border-r">
                            <div className="text-[10px] text-slate-500">
                              Company
                            </div>
                            <div className="font-bold text-slate-900">
                              {rep.profile.company.toUpperCase()}
                            </div>
                          </div>
                          <div className="border-b border-dashed border-slate-400 px-2.5 py-1.5 sm:border-r">
                            <div className="text-[10px] text-slate-500">
                              Branch
                            </div>
                            <div className="font-bold text-slate-900">
                              {rep.profile.branchName.toUpperCase()}
                            </div>
                          </div>
                          <div className="border-b border-dashed border-slate-400 px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-500">
                              Account Code
                            </div>
                            <div className="font-mono font-bold text-slate-900">
                              {rep.profile.employeeCode ?? "—"}
                            </div>
                          </div>

                          <div className="px-2.5 py-1.5 sm:border-r sm:border-dashed sm:border-slate-400">
                            <div className="text-[10px] text-slate-500">
                              Date Of Join
                            </div>
                            <div className="font-bold text-slate-900">
                              {fmtDate(rep.profile.joiningDate)}
                            </div>
                          </div>
                          <div className="px-2.5 py-1.5 sm:border-r sm:border-dashed sm:border-slate-400">
                            <div className="text-[10px] text-slate-500">
                              Date Of Birth
                            </div>
                            <div className="font-bold text-slate-900">
                              {fmtDate(rep.profile.dob)}
                            </div>
                          </div>
                          <div className="px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-500">
                              Last Promotion Date
                            </div>
                            <div className="font-bold text-slate-900">
                              {fmtDate(rep.profile.promotionDate)}
                            </div>
                          </div>
                        </div>

                        {/* Right Brand & Period Box */}
                        <div className="flex flex-col items-center justify-center border-t border-slate-700 p-2 text-center md:col-span-2 md:border-t-0 md:border-l">
                          <div className="text-sm font-extrabold tracking-tight text-emerald-800">
                            {rep.profile.company}
                          </div>
                          <div className="text-[9px] font-medium text-slate-500">
                            Performance Statement
                          </div>
                          <div className="mt-2 text-xs font-extrabold text-slate-900">
                            {periodLabel}
                          </div>
                        </div>
                      </div>

                      {/* 20-Column Crystal/Excel Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-white font-bold text-red-900">
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                SL.No.
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-2 py-1.5 text-center"
                              >
                                Month
                              </th>
                              <th
                                colSpan={3}
                                className="border border-slate-700 px-2 py-1 text-center"
                              >
                                Personal
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Groups
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Group Points
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-2 py-1.5 text-center"
                              >
                                Revenue
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Avg Selling Price P/P
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Avg PMD P/G
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Points P/G
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Plants P/G
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Growmin P/G
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-slate-700 px-1.5 py-1.5 text-center"
                              >
                                Others P/G
                              </th>
                              <th
                                colSpan={2}
                                className="border border-slate-700 px-2 py-1 text-center"
                              >
                                Ratios
                              </th>
                              <th
                                colSpan={4}
                                className="border border-slate-700 px-2 py-1 text-center"
                              >
                                Productivity Per Head
                              </th>
                            </tr>
                            <tr className="bg-white font-bold text-red-900">
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Pmd
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Points
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Cust.
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                DC
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                PC
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Demos
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Points
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Cust
                              </th>
                              <th className="border border-slate-700 px-1.5 py-1 text-center">
                                Revenue
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rep.months.map((m, idx) => (
                              <tr key={m.month} className="hover:bg-slate-50">
                                <td className="border border-slate-400 px-1.5 py-1.5 text-center font-mono text-sky-700">
                                  {idx + 1}
                                </td>
                                <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-semibold text-slate-900">
                                  {fmtMon(m.month)}
                                </td>
                                {renderMetricCells(m)}
                              </tr>
                            ))}
                            <tr className="bg-slate-50 font-bold">
                              <td className="border border-slate-700 px-1.5 py-1.5" />
                              <td className="border border-slate-700 px-2 py-1.5 text-center text-teal-700">
                                GRAND TOTAL
                              </td>
                              {renderMetricCells(rep.grandTotal, "text-teal-700")}
                            </tr>
                            <tr className="bg-slate-50 font-bold">
                              <td className="border border-slate-700 px-1.5 py-1.5" />
                              <td className="border border-slate-700 px-2 py-1.5 text-center text-teal-700">
                                GRAND AVG
                              </td>
                              {renderMetricCells(rep.grandAvg, "text-teal-700")}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Yearly Summary (for Lifetime) */}
              {preset === "all" &&
                reportData?.yearlyStats &&
                reportData.yearlyStats.length > 0 && (
                  <div className="space-y-6 rounded-3xl border border-gray-100 bg-white p-8 shadow-sm">
                    <h3 className="flex items-center space-x-2 text-xl font-bold text-gray-900">
                      <BarChart3 className="h-6 w-6 text-indigo-600" />
                      <span>Yearly Performance Snapshot</span>
                    </h3>
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                      {(reportData.yearlyStats as unknown as YearlyStat[]).map(
                        (year) => (
                          <div
                            key={year.year}
                            className="space-y-4 rounded-2xl border border-gray-100 bg-gray-50 p-6"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-2xl font-black text-gray-900">
                                {year.year}
                              </span>
                              <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-700">
                                Annual Summary
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <p className="text-[10px] font-bold tracking-widest text-gray-400 uppercase">
                                  Revenue
                                </p>
                                <p className="text-lg font-bold text-gray-900">
                                  ₹{year.revenue.toLocaleString("en-IN")}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold tracking-widest text-gray-400 uppercase">
                                  Orders
                                </p>
                                <p className="text-lg font-bold text-gray-900">
                                  {year.orders}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold tracking-widest text-gray-400 uppercase">
                                  Visits
                                </p>
                                <p className="text-lg font-bold text-gray-900">
                                  {year.visits}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold tracking-widest text-gray-400 uppercase">
                                  Growth
                                </p>
                                <p
                                  className={cn(
                                    "text-lg font-bold",
                                    year.growthPct == null
                                      ? "text-gray-500"
                                      : year.growthPct >= 0
                                        ? "text-green-600"
                                        : "text-red-600",
                                  )}
                                >
                                  {year.growthPct == null
                                    ? "Base"
                                    : `${year.growthPct >= 0 ? "+" : ""}${year.growthPct.toFixed(1)}%`}
                                </p>
                              </div>
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  </div>
                )}

              {/* Actions & Preview */}
              <div
                className={cn(
                  "overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm",
                  scope === "individual" && previewTab !== "location" && "no-print",
                )}
              >
                <style
                  dangerouslySetInnerHTML={{
                    __html: `
                  @media print {
                    aside, header, nav, .no-print, button, select, 
                    .flex.space-x-2.border-b, .grid-cols-1.gap-6,
                    .bg-gray-50\\/50, .border-b.border-gray-50, .no-print-tab {
                      display: none !important;
                    }
                    body {
                      background: white !important;
                      color: black !important;
                    }
                    main {
                      padding: 0 !important;
                      margin: 0 !important;
                      width: 100% !important;
                      max-width: 100% !important;
                    }
                    .shadow-sm, .rounded-3xl, .rounded-2xl {
                      border: none !important;
                      box-shadow: none !important;
                      border-radius: 0 !important;
                    }
                    .overflow-x-auto {
                      overflow: visible !important;
                    }
                    table {
                      width: 100% !important;
                      border-collapse: collapse !important;
                    }
                    th, td {
                      border-bottom: 1px solid #cbd5e1 !important;
                      padding: 8px 12px !important;
                    }
                  }
                `,
                  }}
                />

                <div className="no-print flex flex-col gap-4 border-b border-gray-50 bg-gray-50/50 p-6 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-wrap items-center gap-4">
                    <h3 className="flex items-center space-x-2 font-bold text-gray-900">
                      <Layers className="h-5 w-5 text-blue-600" />
                      <span>Data Preview</span>
                    </h3>
                    <div className="no-print-tab flex rounded-xl bg-gray-100/80 p-1">
                      <button
                        onClick={() => setPreviewTab("sales")}
                        className={cn(
                          "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all",
                          previewTab === "sales"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500 hover:text-gray-900",
                        )}
                      >
                        Sales Records
                      </button>
                      <button
                        onClick={() => setPreviewTab("location")}
                        className={cn(
                          "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all",
                          previewTab === "location"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500 hover:text-gray-900",
                        )}
                      >
                        Location Logs
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleDownloadSales}
                      disabled={!reportData?.sales.length}
                      className="flex items-center space-x-2 rounded-xl bg-blue-100 px-5 py-2 text-sm font-bold text-blue-700 transition-all hover:bg-blue-200 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4" />
                      <span>Export Sales XLSX</span>
                    </button>
                    <button
                      onClick={handleDownloadSalesPDF}
                      disabled={!reportData?.sales.length}
                      id="export-sales-pdf"
                      className="flex items-center space-x-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white transition-all hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4" />
                      <span>Export Sales PDF</span>
                    </button>
                    <button
                      onClick={handleDownloadAttendance}
                      disabled={!reportData?.attendance.length}
                      className="flex items-center space-x-2 rounded-xl bg-purple-100 px-5 py-2 text-sm font-bold text-purple-700 transition-all hover:bg-purple-200 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4" />
                      <span>Export Attendance XLSX</span>
                    </button>
                    <button
                      onClick={handleDownloadAttendancePDF}
                      disabled={!reportData?.attendance.length}
                      id="export-attendance-pdf"
                      className="flex items-center space-x-2 rounded-xl bg-purple-600 px-5 py-2 text-sm font-bold text-white transition-all hover:bg-purple-700 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4" />
                      <span>Export Attendance PDF</span>
                    </button>
                    {previewTab === "location" && (
                      <button
                        type="button"
                        onClick={() => window.print()}
                        disabled={!reportData?.attendance.length}
                        className="flex items-center space-x-2 rounded-xl bg-slate-800 px-5 py-2 text-sm font-bold text-white transition-all hover:bg-slate-900 disabled:opacity-50"
                      >
                        <Printer className="h-4 w-4" />
                        <span>Print Location Logs</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-0">
                  <div className="overflow-x-auto">
                    {previewTab === "sales" ? (
                      <table className="w-full text-left">
                        <thead className="bg-gray-50 text-xs font-bold tracking-wider text-gray-500 uppercase">
                          <tr>
                            <th className="px-4 py-4">Order #</th>
                            <th className="px-4 py-4">Type</th>
                            <th className="px-4 py-4">Branch</th>
                            <th className="px-4 py-4">Employee</th>
                            <th className="px-4 py-4">Customer</th>
                            <th className="px-4 py-4 text-right">Invoice</th>
                            <th className="px-4 py-4 text-right">Collected</th>
                            <th className="px-4 py-4 text-right">Balance</th>
                            <th className="px-4 py-4">Status</th>
                            <th className="px-4 py-4">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {isLoading ? (
                            <tr>
                              <td
                                colSpan={10}
                                className="px-6 py-12 text-center text-gray-400"
                              >
                                Loading intelligence data...
                              </td>
                            </tr>
                          ) : reportData?.sales.length === 0 ? (
                            <tr>
                              <td
                                colSpan={10}
                                className="px-6 py-12 text-center text-gray-400"
                              >
                                No data found for this selection.
                              </td>
                            </tr>
                          ) : (
                            reportData?.sales.slice(0, 15).map((s) => {
                              const collectedAmt =
                                (parseFloat(s.receivedAmount ?? "0") || 0) +
                                (parseFloat(s.advancePaymentAmount ?? "0") || 0);
                              return (
                                <tr
                                  key={s.orderNumber}
                                  className="transition-colors hover:bg-gray-50/50"
                                >
                                  <td className="px-4 py-4 font-mono text-xs font-medium text-blue-600">
                                    {s.orderNumber}
                                  </td>
                                  <td className="px-4 py-4 text-xs font-semibold text-gray-600">
                                    {s.registerType ?? "Sale"}
                                  </td>
                                  <td className="px-4 py-4 text-xs text-gray-600">
                                    {s.branchName}
                                  </td>
                                  <td className="px-4 py-4 text-sm font-medium">
                                    {s.userName}
                                  </td>
                                  <td className="px-4 py-4 text-sm text-gray-600">
                                    {s.customerName ?? "—"}
                                  </td>
                                  <td className="px-4 py-4 text-right text-sm font-bold">
                                    ₹
                                    {parseFloat(s.invoiceAmount).toLocaleString(
                                      "en-IN",
                                    )}
                                  </td>
                                  <td className="px-4 py-4 text-right text-sm font-medium text-emerald-700">
                                    ₹{collectedAmt.toLocaleString("en-IN")}
                                  </td>
                                  <td className="px-4 py-4 text-right text-sm font-medium text-red-600">
                                    ₹
                                    {parseFloat(s.balanceAmount).toLocaleString(
                                      "en-IN",
                                    )}
                                  </td>
                                  <td className="px-4 py-4">
                                    <span
                                      className={cn(
                                        "rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase",
                                        s.status === "Approved"
                                          ? "bg-green-100 text-green-700"
                                          : "bg-yellow-100 text-yellow-700",
                                      )}
                                    >
                                      {s.status}
                                    </span>
                                  </td>
                                  <td className="px-4 py-4 text-xs text-gray-400">
                                    {new Date(s.date).toLocaleDateString()}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                          {reportData?.sales &&
                            reportData.sales.length > 15 && (
                              <tr className="no-print">
                                <td
                                  colSpan={10}
                                  className="px-6 py-4 text-center text-xs text-gray-400 italic"
                                >
                                  Previewing first 15 records. Download full
                                  XLSX for complete data.
                                </td>
                              </tr>
                            )}
                        </tbody>
                      </table>
                    ) : (
                      <div className="flex w-full flex-col gap-8 p-4">
                        {isLoading ? (
                          <div className="py-12 text-center text-gray-400">
                            Loading location logs...
                          </div>
                        ) : !reportData?.attendance ||
                          reportData.attendance.length === 0 ? (
                          <div className="py-12 text-center text-gray-400">
                            No location logs found for this selection.
                          </div>
                        ) : (
                          Object.entries(
                            reportData.attendance.reduce(
                              (acc, log) => {
                                const userAcc =
                                  acc[log.userName] ??
                                  (acc[log.userName] = { dates: {}, logs: [] });
                                const dateAcc =
                                  userAcc.dates[log.date] ??
                                  (userAcc.dates[log.date] = {});
                                const entryText = `${log.locationName} (${parseFloat(String(log.latitude)).toFixed(4)}, ${parseFloat(String(log.longitude)).toFixed(4)}) @ ${log.timeIst ?? ""}`;
                                dateAcc[log.slab] = dateAcc[log.slab]
                                  ? `${dateAcc[log.slab]} | ${entryText}`
                                  : entryText;
                                userAcc.logs.push(log);
                                return acc;
                              },
                              {} as Record<
                                string,
                                {
                                  dates: Record<string, Record<string, string>>;
                                  logs: NonNullable<typeof reportData>["attendance"];
                                }
                              >,
                            ),
                          ).map(([employeeName, group]) => (
                            <div
                              key={employeeName}
                              className="mb-4 break-inside-avoid overflow-hidden rounded-xl border border-gray-300"
                            >
                              <div className="border-b border-gray-300 bg-gray-100 px-6 py-3 text-base font-bold text-gray-900">
                                Employee Name: {employeeName}
                              </div>
                              <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-gray-50 font-bold tracking-wider text-gray-600 uppercase">
                                  <tr>
                                    <th className="border-b border-gray-300 px-4 py-3">
                                      Date
                                    </th>
                                    <th className="border-b border-gray-300 px-4 py-3">
                                      00:00–10:00 am
                                    </th>
                                    <th className="border-b border-gray-300 px-4 py-3">
                                      10:00–2:00 pm
                                    </th>
                                    <th className="border-b border-gray-300 px-4 py-3">
                                      2:00–6:00 pm
                                    </th>
                                    <th className="border-b border-gray-300 px-4 py-3">
                                      6:00–9:00 pm
                                    </th>
                                    <th className="border-b border-gray-300 px-4 py-3">
                                      9:00–12:00 am
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                  {Object.entries(group.dates).map(
                                    ([date, slabs]) => (
                                      <tr
                                        key={date}
                                        className="transition-colors hover:bg-gray-50/50"
                                      >
                                        <td className="px-4 py-3 font-semibold text-gray-900">
                                          {date}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">
                                          {slabs["00:00-10:00"] ?? "-"}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">
                                          {slabs["10:00-14:00"] ?? "-"}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">
                                          {slabs["14:00-18:00"] ?? "-"}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">
                                          {slabs["18:00-21:00"] ?? "-"}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">
                                          {slabs["21:00-24:00"] ?? "-"}
                                        </td>
                                      </tr>
                                    ),
                                  )}
                                </tbody>
                              </table>

                              {/* Detailed Chronological Checkpoints */}
                              <div className="border-t border-gray-300 bg-slate-50 px-4 py-2 text-[11px] font-bold text-slate-600 uppercase">
                                Chronological Neon Location Checkpoints
                              </div>
                              <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-white font-semibold text-slate-500">
                                  <tr>
                                    <th className="border-y border-gray-200 px-4 py-2">
                                      Date
                                    </th>
                                    <th className="border-y border-gray-200 px-4 py-2">
                                      IST Time
                                    </th>
                                    <th className="border-y border-gray-200 px-4 py-2">
                                      Interval
                                    </th>
                                    <th className="border-y border-gray-200 px-4 py-2">
                                      Location Text
                                    </th>
                                    <th className="border-y border-gray-200 px-4 py-2 text-right">
                                      Latitude
                                    </th>
                                    <th className="border-y border-gray-200 px-4 py-2 text-right">
                                      Longitude
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  {group.logs.map((l) => (
                                    <tr key={l.id}>
                                      <td className="px-4 py-2 font-mono text-slate-700">
                                        {l.date}
                                      </td>
                                      <td className="px-4 py-2 font-mono font-semibold text-blue-700">
                                        {l.timeIst ??
                                          new Date(
                                            l.recordedAt,
                                          ).toLocaleTimeString("en-IN", {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })}
                                      </td>
                                      <td className="px-4 py-2 font-mono text-slate-500">
                                        {l.slab}
                                      </td>
                                      <td className="px-4 py-2 font-medium text-slate-900">
                                        {l.locationName}
                                      </td>
                                      <td className="px-4 py-2 text-right font-mono text-slate-600">
                                        {l.latitude}
                                      </td>
                                      <td className="px-4 py-2 text-right font-mono text-slate-600">
                                        {l.longitude}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </FeatureGate>
    </DashboardLayout>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
}: {
  title: string;
  value: React.ReactNode;
  icon: LucideIcon;
  color: string;
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    red: "bg-red-50 text-red-600",
    green: "bg-green-50 text-green-600",
    purple: "bg-purple-50 text-purple-600",
  };

  return (
    <div className="flex items-center space-x-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
      <div
        className={cn("rounded-xl p-3", colors[color as keyof typeof colors])}
      >
        <Icon className="h-6 w-6" />
      </div>
      <div>
        <p className="text-xs font-bold tracking-wider text-gray-400 uppercase">
          {title}
        </p>
        <div className="text-2xl font-bold text-gray-900 tabular-nums">{value}</div>
      </div>
    </div>
  );
}

function TargetUserSelect({
  targetId,
  setTargetId,
  selectableUsers,
}: {
  targetId: string | null;
  setTargetId: (val: string | null) => void;
  selectableUsers?: Array<{
    id: string;
    firstName: string;
    lastName: string | null;
    role: string;
    employeeCode: string | null;
  }>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const selectedUser = selectableUsers?.find((u) => u.id === targetId);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={isOpen}
          className="h-10 w-full justify-between rounded-xl border-slate-200 bg-white px-3 text-sm font-medium text-slate-800"
        >
          <span className="truncate">
            {selectedUser
              ? `${selectedUser.firstName} ${selectedUser.lastName ?? ""}`.trim()
              : "Current User (Self)"}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0">
        <Command>
          <CommandInput placeholder="Search by name or employee code..." />
          <CommandList>
            <CommandEmpty>No users found.</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="__SELF__ Current User Self"
                onSelect={() => {
                  setTargetId(null);
                  setIsOpen(false);
                }}
                className="cursor-pointer justify-between"
              >
                <span className="font-semibold text-slate-700">Current User (Self)</span>
                <Check className={cn("h-4 w-4 text-[#2563EB]", targetId === null ? "opacity-100" : "opacity-0")} />
              </CommandItem>
              {selectableUsers?.map((u) => (
                <CommandItem
                  key={u.id}
                  value={`${u.firstName} ${u.lastName ?? ""} ${u.employeeCode ?? ""} ${u.role}`}
                  onSelect={() => {
                    setTargetId(u.id);
                    setIsOpen(false);
                  }}
                  className="cursor-pointer justify-between"
                >
                  <div className="min-w-0 truncate">
                    <div className="truncate font-medium text-slate-800">
                      {u.firstName} {u.lastName} <span className="text-xs font-normal text-slate-500">({u.role})</span>
                    </div>
                    {u.employeeCode && (
                      <div className="text-[11px] font-mono text-slate-400">Code: {u.employeeCode}</div>
                    )}
                  </div>
                  <Check className={cn("h-4 w-4 shrink-0 text-[#2563EB]", targetId === u.id ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
