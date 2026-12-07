"use client";

import { useState } from "react";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CheckCircle2,
  XCircle,
  FileText,
  ExternalLink,
  Loader2,
  User,
  Clock,
} from "lucide-react";

export function PendingApprovalsTab() {
  const utils = api.useUtils();
  const { data: pendingList = [], isLoading } =
    api.users.getPendingSignups.useQuery({ status: "Pending" });
  const { data: branches = [] } = api.inventory.getBranches.useQuery();
  const { data: roles = [] } = api.roles.getAll.useQuery();

  const [overrides, setOverrides] = useState<
    Record<
      string,
      { role?: string; branchId?: number; employeeCode?: string; rejectReason?: string }
    >
  >({});

  const approveMutation = api.users.approveSignupRequest.useMutation({
    onSuccess: (res) => {
      toast.success(
        `Approved! Login saved with E-Code ${res.employeeCode}.`,
      );
      void utils.users.getPendingSignups.invalidate();
      void utils.users.getAllUsers.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const rejectMutation = api.users.rejectSignupRequest.useMutation({
    onSuccess: () => {
      toast.success("Signup request rejected.");
      void utils.users.getPendingSignups.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading pending employee signups...
      </div>
    );
  }

  if (pendingList.length === 0) {
    return (
      <Card className="border-slate-200/70 bg-white">
        <CardContent className="flex flex-col items-center justify-center py-14 text-center">
          <Clock className="mb-3 h-10 w-10 text-slate-300" />
          <p className="text-base font-semibold text-slate-800">
            No Pending Signup Requests
          </p>
          <p className="mt-1 text-xs text-slate-500">
            New employee registrations submitted from /signup will appear here
            for your approval.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {pendingList.map((req) => {
        const currentOverride = overrides[req.id] ?? {};
        const selectedRole = currentOverride.role ?? req.requestedRole;
        const selectedBranchId = currentOverride.branchId ?? req.branchId;
        const selectedCode =
          currentOverride.employeeCode ?? req.requestedEmployeeCode ?? "";

        return (
          <Card key={req.id} className="border-slate-200 bg-white shadow-sm">
            <CardHeader className="border-b border-slate-100 bg-slate-50/60 pb-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                    {req.profilePhoto ? (
                      <img
                        src={req.profilePhoto}
                        alt={req.firstName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <User className="h-6 w-6 text-slate-400" />
                    )}
                  </div>
                  <div>
                    <CardTitle className="text-base text-slate-900">
                      {req.firstName} {req.lastName}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {req.email} • Submitted{" "}
                      {new Date(req.createdAt).toLocaleDateString()}
                    </CardDescription>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className="w-fit border-amber-200 bg-amber-50 text-amber-800"
                >
                  Pending Approval
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-5 pt-5">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-slate-400">Father&apos;s Name</span>
                  <p className="font-medium text-slate-800">
                    {req.fatherName || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Blood Group</span>
                  <p className="font-medium text-slate-800">{req.bloodGroup}</p>
                </div>
                <div>
                  <span className="text-slate-400">Date of Birth</span>
                  <p className="font-medium text-slate-800">
                    {req.dob ? String(req.dob) : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Reporting Managers</span>
                  <p className="font-medium text-slate-800">
                    {req.managerNames.length > 0
                      ? req.managerNames.join(", ")
                      : "None"}
                  </p>
                </div>
              </div>

              {/* Admin override controls prior to saving login */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Role</Label>
                  <Select
                    value={selectedRole}
                    onValueChange={(v) =>
                      setOverrides((prev) => ({
                        ...prev,
                        [req.id]: { ...prev[req.id], role: v },
                      }))
                    }
                  >
                    <SelectTrigger className="h-9 bg-white text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => (
                        <SelectItem key={r.name} value={r.name}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Branch</Label>
                  <Select
                    value={selectedBranchId.toString()}
                    onValueChange={(v) =>
                      setOverrides((prev) => ({
                        ...prev,
                        [req.id]: {
                          ...prev[req.id],
                          branchId: parseInt(v, 10),
                        },
                      }))
                    }
                  >
                    <SelectTrigger className="h-9 bg-white text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id.toString()}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">
                    Employee Code (blank = auto)
                  </Label>
                  <Input
                    value={selectedCode}
                    placeholder="Auto-assign"
                    onChange={(e) =>
                      setOverrides((prev) => ({
                        ...prev,
                        [req.id]: {
                          ...prev[req.id],
                          employeeCode: e.target.value.toUpperCase(),
                        },
                      }))
                    }
                    className="h-9 bg-white font-mono text-xs uppercase"
                  />
                </div>
              </div>

              {/* Uploaded Documents */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Uploaded Onboarding Documents ({req.documents.length})
                </Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {req.documents.map((doc) => (
                    <a
                      key={doc.key || doc.name}
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700"
                    >
                      <span className="flex items-center gap-2 truncate capitalize">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                        {doc.name}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                    </a>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-end gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
                <Input
                  placeholder="Optional rejection reason..."
                  value={currentOverride.rejectReason ?? ""}
                  onChange={(e) =>
                    setOverrides((prev) => ({
                      ...prev,
                      [req.id]: {
                        ...prev[req.id],
                        rejectReason: e.target.value,
                      },
                    }))
                  }
                  className="h-9 text-xs sm:max-w-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    rejectMutation.isPending || approveMutation.isPending
                  }
                  onClick={() =>
                    rejectMutation.mutate({
                      requestId: req.id,
                      reason: currentOverride.rejectReason,
                    })
                  }
                  className="border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  <XCircle className="mr-1.5 h-4 w-4" />
                  Reject
                </Button>
                <Button
                  type="button"
                  disabled={
                    approveMutation.isPending || rejectMutation.isPending
                  }
                  onClick={() =>
                    approveMutation.mutate({
                      requestId: req.id,
                      role: selectedRole,
                      branchId: selectedBranchId,
                      employeeCode: selectedCode.trim() || undefined,
                    })
                  }
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {approveMutation.isPending ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  )}
                  Approve & Save Login
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
