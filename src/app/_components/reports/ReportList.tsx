"use client";

import { api } from "@/trpc/react";
import { format } from "date-fns";
import {
  FileText,
  User,
  Calendar,
  ChevronRight,
  Search,
  ArrowRight,
  Filter,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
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
import { Skeleton } from "@/components/ui/skeleton";
import { Printer, Download } from "lucide-react";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import { PrintReportDialog } from "./PrintReportDialog";
import { TimeSlabHistory } from "./TimeSlabHistory";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";

interface ReportListProps {
  isManager?: boolean;
  isAdmin?: boolean;
}

export function ReportList({ isManager = false, isAdmin = false }: ReportListProps) {
  const [search, setSearch] = useState("");
  const [selectedReport, setSelectedReport] = useState<any>(null);

  const [printEmployeeId, setPrintEmployeeId] = useState<string>("");
  const [printEmployeeName, setPrintEmployeeName] = useState<string>("");
  const [defaultPrintDate, setDefaultPrintDate] = useState<string>("");
  const [isPrintDialogOpen, setIsPrintDialogOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleDownloadReports = async (rows: any[], fileBaseName: string) => {
    if (!rows || rows.length === 0) {
      toast.error("No daily reports available to download");
      return;
    }
    try {
      setIsDownloading(true);
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Daily Reports");
      ws.columns = [
        { header: "Report ID", key: "id", width: 12 },
        { header: "Report Date", key: "reportDate", width: 14 },
        { header: "Employee", key: "employee", width: 22 },
        { header: "E-Code", key: "employeeCode", width: 14 },
        { header: "Branch", key: "branch", width: 18 },
        { header: "Customer", key: "customer", width: 22 },
        { header: "Report Narrative", key: "content", width: 55 },
        { header: "Submitted At", key: "createdAt", width: 20 },
      ];
      const headerRow = ws.getRow(1);
      headerRow.font = { bold: true };
      headerRow.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFE2E8F0" },
        };
      });
      for (const r of rows) {
        ws.addRow({
          id: r.id,
          reportDate: r.reportDate
            ? format(new Date(r.reportDate), "yyyy-MM-dd")
            : "",
          employee: r.user
            ? `${r.user.firstName ?? ""} ${r.user.lastName ?? ""}`.trim()
            : "",
          employeeCode: r.user?.employeeCode ?? "",
          branch: r.branch?.name ?? "",
          customer: r.customer?.name ?? "",
          content: r.content ?? "",
          createdAt: r.createdAt
            ? format(new Date(r.createdAt), "yyyy-MM-dd hh:mm a")
            : "",
        });
      }
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      saveAs(blob, `${fileBaseName}.xlsx`);
      toast.success("Daily reports downloaded");
    } catch {
      toast.error("Failed to download daily reports");
    } finally {
      setIsDownloading(false);
    }
  };

  const { data: me } = api.users.getMe.useQuery();
  const { data: usersForPrint } = api.users.getUsersForDropdown.useQuery(undefined, {
    enabled: isManager || isAdmin,
  });
  
  const [scope, setScope] = useState<"all" | "individual" | "management" | "branch">(
    isAdmin ? "all" : isManager ? "branch" : "individual",
  );
  const [branchId, setBranchId] = useState<string>("");
  const [targetUserId, setTargetUserId] = useState<string>("");

  useEffect(() => {
    if (isAdmin) {
      setScope((prev) => (prev === "individual" ? "all" : prev));
    } else if (isManager) {
      setScope((prev) => (prev === "individual" ? "branch" : prev));
    }
  }, [isAdmin, isManager]);

  const { data: selectableUsers } = api.reports.getSelectableUsers.useQuery(undefined, {
    enabled: isManager || isAdmin,
  });

  const { data: branches } = api.users.getPublicBranches.useQuery(undefined, {
    enabled: isAdmin,
  });

  const { data: reports, isLoading } = api.dailyReports.listScopedReports.useQuery({
    scope: isManager || isAdmin ? scope : "individual",
    targetId: targetUserId ? targetUserId : undefined,
    branchId: branchId && branchId !== "all" ? parseInt(branchId) : undefined,
    search: search.trim() || undefined,
    limit: 100,
  });

  const filteredReports = reports?.filter((report) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const contentMatch = (report.content ?? "").toLowerCase().includes(q);
    const customerMatch = (report.customer?.name ?? "").toLowerCase().includes(q);
    const userName = `${report.user?.firstName ?? ""} ${report.user?.lastName ?? ""}`.trim().toLowerCase();
    const userMatch = userName.includes(q);
    const codeMatch = (report.user?.employeeCode ?? "").toLowerCase().includes(q);
    return contentMatch || customerMatch || userMatch || codeMatch;
  });

  const handlePrintReport = (report: any) => {
    const reportDateStr = new Date(report.reportDate).toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    });
    const empId = report.user?.id ?? report.userId;
    const empName = report.user
      ? `${report.user.firstName ?? ""} ${report.user.lastName ?? ""}`.trim()
      : "Employee";

    setPrintEmployeeId(empId);
    setPrintEmployeeName(empName || "Employee");
    setDefaultPrintDate(reportDateStr);
    setIsPrintDialogOpen(true);
  };

  return (
    <div className="space-y-6 pb-24">
      {/* Scope Selector for Managers & Admins */}
      {(isManager || isAdmin) && (
        <div className="flex flex-col gap-4">
          <div className="flex gap-2 p-1 bg-slate-100 rounded-xl overflow-hidden border-2 border-slate-200">
            {isAdmin ? (
              <>
                <Button
                  variant={scope === "all" ? "default" : "ghost"}
                  className={`flex-1 rounded-lg font-bold shadow-none ${scope === "all" ? "bg-white text-blue-600 hover:bg-white" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => {
                    setScope("all");
                    setBranchId("");
                    setTargetUserId("");
                  }}
                >
                  All Reports
                </Button>
                <Button
                  variant={scope === "branch" ? "default" : "ghost"}
                  className={`flex-1 rounded-lg font-bold shadow-none ${scope === "branch" ? "bg-white text-blue-600 hover:bg-white" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => {
                    setScope("branch");
                    setTargetUserId("");
                  }}
                >
                  Branch Reports
                </Button>
                <Button
                  variant={scope === "individual" ? "default" : "ghost"}
                  className={`flex-1 rounded-lg font-bold shadow-none ${scope === "individual" ? "bg-white text-blue-600 hover:bg-white" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => {
                    setScope("individual");
                    setBranchId("");
                    setTargetUserId("");
                  }}
                >
                  My Reports
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant={scope === "branch" ? "default" : "ghost"}
                  className={`flex-1 rounded-lg font-bold shadow-none ${scope === "branch" ? "bg-white text-blue-600 hover:bg-white" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => {
                    setScope("branch");
                    setTargetUserId("");
                  }}
                >
                  Branch Activity
                </Button>
                <Button
                  variant={scope === "individual" ? "default" : "ghost"}
                  className={`flex-1 rounded-lg font-bold shadow-none ${scope === "individual" ? "bg-white text-blue-600 hover:bg-white" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => {
                    setScope("individual");
                    setTargetUserId("");
                  }}
                >
                  My Reports
                </Button>
              </>
            )}
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            {/* Target User Selector for Admins/Managers */}
            {(isAdmin || isManager) && selectableUsers && selectableUsers.length > 0 && (
              <div className="flex items-center gap-2">
                <Select
                  value={targetUserId || "all"}
                  onValueChange={(val) => {
                    const nextId = val === "all" ? "" : val;
                    setTargetUserId(nextId);
                    if (nextId) {
                      setPrintEmployeeId(nextId);
                      const u =
                        usersForPrint?.find((x: any) => x.id === nextId) ??
                        selectableUsers?.find((x) => x.id === nextId);
                      if (u) setPrintEmployeeName(`${u.firstName} ${u.lastName}`);
                    }
                  }}
                >
                  <SelectTrigger className="w-[220px] rounded-xl border-2 border-slate-200 bg-white font-bold shadow-sm focus:ring-0">
                    <SelectValue placeholder="All Team Members" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-2 border-slate-200 max-h-72">
                    <SelectItem value="all" className="font-medium text-slate-500">
                      All Team Members
                    </SelectItem>
                    {selectableUsers.map((u) => (
                      <SelectItem key={u.id} value={u.id} className="font-medium">
                        {u.firstName} {u.lastName} ({u.employeeCode})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Branch Selector for Admins */}
            {isAdmin && (scope === "branch" || scope === "all") && (
              <div className="flex items-center gap-2">
                <Select value={branchId || "all"} onValueChange={(val) => setBranchId(val === "all" ? "" : val)}>
                  <SelectTrigger className="w-[200px] rounded-xl border-2 border-slate-200 bg-white font-bold shadow-sm focus:ring-0">
                    <SelectValue placeholder="All Branches" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-2 border-slate-200">
                    <SelectItem value="all" className="font-medium text-slate-500">
                      All Branches
                    </SelectItem>
                    {branches?.map((b) => (
                      <SelectItem key={b.id} value={b.id.toString()} className="font-medium">
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search Bar & Print Toolbar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1 flex items-center gap-3 rounded-xl border-2 border-slate-200 bg-white p-2 shadow-[0_4px_0_0_rgba(226,232,240,1)]">
          <div className="pl-3">
            <Search className="h-4 w-4 text-slate-400" />
          </div>
          <Input
            placeholder="Search by content, employee, or customer..."
            className="border-none bg-transparent text-sm focus-visible:ring-0 font-medium"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {(isManager || isAdmin) && (
          <div className="flex gap-2">
            <Select value={printEmployeeId} onValueChange={(val) => {
              setPrintEmployeeId(val);
              const u = usersForPrint?.find((x: any) => x.id === val);
              if (u) setPrintEmployeeName(`${u.firstName} ${u.lastName}`);
            }}>
              <SelectTrigger className="w-[200px] h-[52px] rounded-xl border-2 border-slate-200 bg-white shadow-[0_4px_0_0_rgba(226,232,240,1)] font-bold">
                <SelectValue placeholder="Select Employee to Print" />
              </SelectTrigger>
              <SelectContent>
                {usersForPrint?.map((u: any) => (
                  <SelectItem key={u.id} value={u.id}>{u.firstName} {u.lastName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              className="h-[52px] rounded-xl gap-2 font-bold shadow-[0_4px_0_0_rgba(15,23,42,1)]"
              onClick={() => {
                if (!printEmployeeId && targetUserId) {
                  setPrintEmployeeId(targetUserId);
                  const u =
                    usersForPrint?.find((x: any) => x.id === targetUserId) ??
                    selectableUsers?.find((x) => x.id === targetUserId);
                  if (u) setPrintEmployeeName(`${u.firstName} ${u.lastName}`);
                }
                setDefaultPrintDate(
                  new Date().toLocaleDateString("en-CA", {
                    timeZone: "Asia/Kolkata",
                  }),
                );
                setIsPrintDialogOpen(true);
              }}
            >
              <Printer className="h-4 w-4" />
              Print
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-[52px] rounded-xl gap-2 font-bold border-2 border-slate-200 bg-white shadow-[0_4px_0_0_rgba(226,232,240,1)] hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              disabled={isDownloading || !filteredReports?.length}
              onClick={() => {
                const targetRows = printEmployeeId
                  ? (filteredReports ?? []).filter(
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      (r: any) =>
                        (r.user?.id ?? r.userId) === printEmployeeId,
                    )
                  : (filteredReports ?? []);
                const today = new Date().toLocaleDateString("en-CA", {
                  timeZone: "Asia/Kolkata",
                });
                void handleDownloadReports(
                  targetRows,
                  `Daily_Reports_${today}`,
                );
              }}
              title="Download daily reports as Excel"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              Download
            </Button>
          </div>
        )}

        {!isManager && !isAdmin && me && (
          <div className="flex gap-2">
            <Button 
              className="h-[52px] rounded-xl gap-2 font-bold shadow-[0_4px_0_0_rgba(15,23,42,1)] bg-slate-900 text-white hover:bg-slate-800"
              onClick={() => {
                setPrintEmployeeId(me.id);
                setPrintEmployeeName(`${me.firstName ?? ""} ${me.lastName ?? ""}`.trim() || "My Report");
                setDefaultPrintDate(
                  new Date().toLocaleDateString("en-CA", {
                    timeZone: "Asia/Kolkata",
                  }),
                );
                setIsPrintDialogOpen(true);
              }}
            >
              <Printer className="h-4 w-4" />
              Print My Reports
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-[52px] rounded-xl gap-2 font-bold border-2 border-slate-200 bg-white shadow-[0_4px_0_0_rgba(226,232,240,1)] hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              disabled={isDownloading || !filteredReports?.length}
              onClick={() => {
                const today = new Date().toLocaleDateString("en-CA", {
                  timeZone: "Asia/Kolkata",
                });
                void handleDownloadReports(
                  filteredReports ?? [],
                  `My_Daily_Reports_${today}`,
                );
              }}
              title="Download my daily reports as Excel"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              Download
            </Button>
          </div>
        )}
      </div>

      <PrintReportDialog
        open={isPrintDialogOpen}
        onOpenChange={setIsPrintDialogOpen}
        employeeId={printEmployeeId}
        employeeName={printEmployeeName}
        employeeData={usersForPrint?.find((x: any) => x.id === printEmployeeId) ?? me}
        employees={isManager || isAdmin ? usersForPrint : undefined}
        onSelectEmployee={(emp) => {
          setPrintEmployeeId(emp.id);
          setPrintEmployeeName(`${emp.firstName} ${emp.lastName}`.trim());
        }}
        defaultDate={defaultPrintDate}
      />

      <div className="space-y-4">
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-32 w-full rounded-2xl border-2 border-slate-200" />
            ))}
          </div>
        ) : filteredReports && filteredReports.length > 0 ? (
          filteredReports.map((report) => {
            const isTeamReport = true; // Temporary since we don't have current user ID easily available here without another hook, scope check handles it

            return (
              <Card
                key={report.id}
                className={`group overflow-hidden rounded-2xl border-2 transition-all duration-200 hover:-translate-y-1 hover:shadow-md odd:bg-white even:bg-slate-50 ${
                  scope === "management" || scope === "branch" ? "border-indigo-200" : "border-slate-200"
                }`}
              >
                <CardContent className="p-0">
                  <div className="flex flex-col md:flex-row">
                    {/* Left: Metadata */}
                    <div className="flex flex-col justify-between border-b-2 border-slate-100 p-5 md:w-64 md:border-r-2 md:border-b-0">
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 text-sm font-black text-slate-800">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600">
                            <Calendar className="h-4 w-4" />
                          </div>
                          {format(new Date(report.reportDate), "MMM dd, yyyy")}
                        </div>

                        {(scope === "all" || scope === "management" || scope === "branch" || isAdmin || isManager) && report.user && (
                          <div className="flex flex-col gap-1 text-sm text-slate-700 bg-slate-100 p-2.5 rounded-xl font-bold border-2 border-slate-200/50">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <User className="h-4 w-4 text-indigo-500 shrink-0" />
                                <span className="truncate">
                                  {report.user.firstName} {report.user.lastName}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePrintReport(report);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-600 border border-slate-200 shadow-sm hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 active:scale-95 transition-all shrink-0"
                                title={`Print report for ${report.user.firstName} ${report.user.lastName}`}
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-500 pl-6">
                              {report.user.employeeCode && (
                                <span className="font-mono">{report.user.employeeCode}</span>
                              )}
                              {report.branch && (
                                <span className="font-semibold text-indigo-600">{report.branch.name}</span>
                              )}
                            </div>
                          </div>
                        )}

                        {report.customer && (
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="outline"
                              className="rounded-lg border-2 border-emerald-200 bg-emerald-50 px-3 py-1 font-bold text-emerald-700"
                            >
                              {report.customer.name}
                            </Badge>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 font-mono text-[11px] font-bold tracking-wider text-slate-400 uppercase md:mt-0">
                        ID: #{report.id}
                      </div>
                    </div>

                    {/* Right: Content */}
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="mb-3 flex items-center gap-2 text-blue-600">
                            <FileText className="h-4 w-4" />
                            <span className="text-[11px] font-black tracking-widest uppercase">
                              Report Narrative
                            </span>
                          </div>
                          <p className="line-clamp-4 text-sm font-medium leading-relaxed whitespace-pre-wrap text-slate-700 transition-all group-hover:line-clamp-none">
                            {report.content}
                          </p>
                        </div>
                        <div className="hidden md:block">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 border-2 border-slate-200 transition-colors group-hover:bg-blue-100 group-hover:border-blue-200 group-hover:text-blue-600">
                            <ChevronRight className="h-5 w-5" />
                          </div>
                        </div>
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-between border-t-2 border-slate-100 pt-4 gap-2">
                        <div className="text-[11px] font-bold text-slate-400 uppercase">
                          Submitted {format(new Date(report.createdAt), "hh:mm a")}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handlePrintReport(report)}
                            className="flex items-center gap-1.5 rounded-lg border-2 border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 transition-colors shadow-sm"
                            title="Print daily report for this employee"
                          >
                            <Printer className="h-3.5 w-3.5 text-blue-600" />
                            <span>Print Report</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => {
                              const emp = report.user
                                ? `${report.user.firstName ?? ""}_${report.user.lastName ?? ""}`.trim()
                                : "Employee";
                              const dt = report.reportDate
                                ? format(new Date(report.reportDate), "yyyy-MM-dd")
                                : "report";
                              void handleDownloadReports(
                                [report],
                                `Daily_Report_${emp}_${dt}`,
                              );
                            }}
                            className="flex items-center gap-1.5 rounded-lg border-2 border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 transition-colors shadow-sm disabled:opacity-50"
                            title="Download this daily report as Excel"
                          >
                            <Download className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Download</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedReport(report)}
                            className="flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-[11px] font-black tracking-tight text-blue-600 uppercase hover:bg-blue-100 transition-colors"
                          >
                            Full History <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        ) : (
          <div className="rounded-3xl border-4 border-dashed border-slate-200 bg-slate-50 p-12 text-center">
            <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-slate-100 bg-white shadow-sm">
              <FileText className="h-10 w-10 text-slate-300" />
            </div>
            <h3 className="text-xl font-black text-slate-800">
              No reports found
            </h3>
            <p className="mx-auto mt-2 max-w-xs text-sm font-medium text-slate-500">
              {search
                ? "No reports match your current search filters."
                : "No reports to display for the selected scope."}
            </p>
          </div>
        )}
      </div>

      <Dialog
        open={!!selectedReport}
        onOpenChange={(open) => !open && setSelectedReport(null)}
      >
        <DialogContent className="overflow-hidden bg-slate-50/50 sm:max-w-[600px] border-4 border-slate-200 rounded-3xl shadow-2xl">
          <DialogHeader className="bg-white p-6 border-b-2 border-slate-100">
            <DialogTitle className="flex items-center gap-3 text-xl font-black text-slate-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
                <Calendar className="h-5 w-5" />
              </div>
              History for{" "}
              {selectedReport &&
                format(new Date(selectedReport.reportDate), "MMM dd, yyyy")}
            </DialogTitle>
          </DialogHeader>
          <div className="p-6">
            {selectedReport && (
              <TimeSlabHistory
                userId={selectedReport.user.id}
                date={new Date(selectedReport.reportDate)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
