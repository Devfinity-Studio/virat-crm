"use client";

import { useState, useEffect } from "react";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Key, User, FileText, X, FileCheck, CheckCircle2, AlertCircle, Loader2, Hash, Sparkles } from "lucide-react";
import { GenericUploader, type UploadedFile } from "@/app/_components/ui/GenericUploader";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function AddUserForm({ onSuccess }: { onSuccess: () => void }) {
  const [successData, setSuccessData] = useState<{name: string, employeeCode: string} | null>(null);
  const [skipDocuments, setSkipDocuments] = useState(false);
  const [isManualCode, setIsManualCode] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [debouncedCode, setDebouncedCode] = useState("");
  const [employeeType, setEmployeeType] = useState<"new" | "existing">("new");

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedCode(manualCode.trim());
    }, 300);
    return () => clearTimeout(handler);
  }, [manualCode]);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    fatherName: "",
    email: "",
    phone: "",
    password: "",
    role: "Employee",
    joiningRole: "Employee",
    joiningDate: new Date().toISOString().split("T")[0],
    dob: "",
    bloodGroup: "",
    branchId: undefined as number | undefined,
    managerIds: [] as string[],
    profilePhoto: "",
    documents: {} as Record<string, UploadedFile>,
  });
  
  const { data: currentUser } = api.users.getMe.useQuery();
  const { data: userPermissions } = api.permissions.getForRole.useQuery(
    { role: currentUser?.role ?? "" },
    { enabled: !!currentUser?.role },
  );

  const canAddWithoutDocs =
    currentUser?.role === "Developer" ||
    (currentUser?.role === "Admin" &&
      (userPermissions?.find((p) => p.featureKey === "add-employee-without-docs")?.isEnabled ?? true)) ||
    !!userPermissions?.find((p) => p.featureKey === "add-employee-without-docs" && p.isEnabled);


  const { data: branches } = api.inventory.getBranches.useQuery();
  const { data: managers } = api.hierarchy.getManagers.useQuery();
  const { data: roles } = api.roles.getAll.useQuery();

  // Preview next auto-generated code for currently selected role
  const { data: autoCodeData, isLoading: autoCodeLoading } =
    api.users.getNextEmployeeCode.useQuery(
      { role: formData.role },
      { enabled: !isManualCode && !!formData.role },
    );

  // Live conflict check for manual employee code
  const { data: codeCheck, isLoading: isCheckingCode } =
    api.users.checkEmployeeCodeAvailable.useQuery(
      { employeeCode: debouncedCode },
      { enabled: isManualCode && debouncedCode.length > 0 },
    );

  const mutation = api.users.createUser.useMutation({
    onSuccess: (data) => {
      if (data) { setSuccessData({ name: `${data.firstName} ${data.lastName}`, employeeCode: data.employeeCode }); }
      onSuccess();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const requiredDocs = ["10th marksheet", "12th marksheet", "character certificate", "stamp papers", "requirement form"];
    const uploadedDocs = Object.keys(formData.documents);
    if (!skipDocuments && !canAddWithoutDocs) {
      if (!requiredDocs.every(d => uploadedDocs.includes(d))) {
        toast.error("Please upload all 5 required documents");
        return;
      }
    }
    if (!formData.bloodGroup) {
      toast.error("Please select a blood group");
      return;
    }
    if (formData.branchId === undefined) {
      toast.error("Please select a branch");
      return;
    }

    if (isManualCode) {
      const cleanCode = manualCode.trim();
      if (!cleanCode) {
        toast.error("Please enter a manual Employee Code or disable manual code to auto-generate.");
        return;
      }
      if (cleanCode.length < 2) {
        toast.error("Employee Code must be at least 2 characters long.");
        return;
      }
      if (isCheckingCode) {
        toast.error("Please wait while the Employee Code availability is being verified.");
        return;
      }
      if (codeCheck && !codeCheck.available) {
        toast.error(codeCheck.message || `E-Code "${cleanCode}" is already in use.`);
        return;
      }
    }

    mutation.mutate({
      ...formData,
      phone: formData.phone.trim() || undefined,
      password: employeeType === "new" ? "ViratEmployee" : formData.password,
      branchId: formData.branchId,
      joiningDate: formData.joiningDate ? new Date(formData.joiningDate) : undefined,
      dob: formData.dob ? new Date(formData.dob) : undefined,
      bloodGroup: formData.bloodGroup,
      profilePhoto: formData.profilePhoto || undefined,
      documents: Object.keys(formData.documents).map(k => ({ url: formData.documents[k]?.url ?? "", key: formData.documents[k]?.key ?? "", mimeType: formData.documents[k]?.mimeType, size: formData.documents[k]?.size, name: k })),
      employeeCode: isManualCode ? manualCode.trim() : undefined,
    });
  };

  const handleDocumentUpload = (type: string, file: UploadedFile) => {
    setFormData(prev => ({
      ...prev,
      documents: { ...prev.documents, [type]: file }
    }));
  };

  const removeDocument = (type: string) => {
    setFormData(prev => {
      const newDocs = { ...prev.documents };
      delete newDocs[type];
      return { ...prev, documents: newDocs };
    });
  };

  return (
    <>
    <Card className="border-slate-200/60 shadow-sm">
      <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
        <CardTitle className="text-lg text-slate-800">Employee Details</CardTitle>
        <CardDescription>
          Enter information to create a new system user
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            
            {/* Left side: Profile Photo */}
            <div className="md:col-span-3 space-y-4">
              <Label>Profile Photo</Label>
              <div className="flex flex-col items-center justify-center gap-4">
                <div className="h-32 w-32 rounded-full overflow-hidden border-4 border-slate-100 bg-slate-50 flex items-center justify-center relative">
                  {formData.profilePhoto ? (
                    <img src={formData.profilePhoto} alt="Profile" className="h-full w-full object-cover" />
                  ) : (
                    <User className="h-12 w-12 text-slate-300" />
                  )}
                  {formData.profilePhoto && (
                    <button 
                      type="button"
                      onClick={() => setFormData({...formData, profilePhoto: ""})}
                      className="absolute top-1 right-1 bg-white rounded-full shadow-sm p-1 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4 text-slate-600" />
                    </button>
                  )}
                </div>
                {!formData.profilePhoto && (
                  <GenericUploader 
                    label="Upload Photo" 
                    accept="image/*"
                    onUploadComplete={(f) => setFormData({...formData, profilePhoto: f.url})} 
                  />
                )}
              </div>
            </div>

            {/* Right side: Form Details */}
            <div className="md:col-span-9 space-y-6">
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>First Name</Label>
                  <Input
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    required
                    className="bg-slate-50/50"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Last Name</Label>
                  <Input
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    required
                    className="bg-slate-50/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>Email Address</Label>
                  <Input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    required
                    className="bg-slate-50/50"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Phone Number (For SMS)</Label>
                  <Input
                    type="tel"
                    placeholder="+91 9876543210"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    required
                    minLength={6}
                    className="bg-slate-50/50"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Father's Name</Label>
                  <Input
                    value={formData.fatherName}
                    onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })}
                    className="bg-slate-50/50"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <Label className="text-xs font-semibold text-slate-700">
                  Employee Onboarding Type
                </Label>
                <div className="flex flex-wrap gap-6 pt-1">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                    <input
                      type="radio"
                      name="employeeType"
                      value="new"
                      checked={employeeType === "new"}
                      onChange={() => setEmployeeType("new")}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span>New Employee</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                    <input
                      type="radio"
                      name="employeeType"
                      value="existing"
                      checked={employeeType === "existing"}
                      onChange={() => setEmployeeType("existing")}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span>Existing Employee</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {employeeType === "existing" && (
                  <div className="space-y-2">
                    <Label>Initial Password</Label>
                    <div className="relative">
                      <Key className="text-slate-400 absolute top-3 left-3 h-4 w-4" />
                      <Input
                        type="password"
                        className="pl-9 bg-slate-50/50"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        required
                        minLength={6}
                      />
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <Label>Date of Joining</Label>
                  <Input
                    type="date"
                    value={formData.joiningDate}
                    onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                    required
                    className="bg-slate-50/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Blood Group</Label>
                  <Select
                    value={formData.bloodGroup}
                    onValueChange={(v: string) => setFormData({ ...formData, bloodGroup: v })}
                  >
                    <SelectTrigger className="bg-slate-50/50">
                      <SelectValue placeholder="Select Blood Group" />
                    </SelectTrigger>
                    <SelectContent>
                      {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map(bg => (
                        <SelectItem key={bg} value={bg}>{bg}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Role</Label>
                  <Select
                    value={formData.role}
                    onValueChange={(v: string) => setFormData({ ...formData, role: v })}
                  >
                    <SelectTrigger className="bg-slate-50/50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {roles?.map((r) => (
                        <SelectItem key={r.name} value={r.name}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Branch</Label>
                  <Select
                    value={formData.branchId?.toString()}
                    onValueChange={(v) => setFormData({ ...formData, branchId: parseInt(v) })}
                  >
                    <SelectTrigger className="bg-slate-50/50">
                      <SelectValue placeholder="Select Branch" />
                    </SelectTrigger>
                    <SelectContent>
                      {branches?.map((b) => (
                        <SelectItem key={b.id} value={b.id.toString()}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Reporting Managers</Label>
                  <div className="flex max-h-40 flex-col gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    {managers?.map((m) => (
                      <label key={m.id} className="flex cursor-pointer items-center gap-2.5 py-0.5">
                        <Checkbox
                          checked={formData.managerIds.includes(m.id)}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setFormData({ ...formData, managerIds: [...formData.managerIds, m.id] });
                            } else {
                              setFormData({ ...formData, managerIds: formData.managerIds.filter((id) => id !== m.id) });
                            }
                          }}
                        />
                        <span className="text-sm font-medium text-slate-700">
                          {m.firstName} {m.lastName}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* Employee Code (E-Code) Configuration */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <Label className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                      <Hash className="h-4 w-4 text-indigo-600" />
                      Employee Code (E-Code)
                    </Label>
                    <p className="text-xs text-slate-500">
                      {isManualCode
                        ? "Enter a custom employee code. It will be verified against all existing users in real time."
                        : "Automatically generated sequential code based on the selected role's code series."}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-xs hover:border-slate-300 transition-colors">
                      <Checkbox
                        checked={isManualCode}
                        onCheckedChange={(checked) => {
                          const isChecked = Boolean(checked);
                          setIsManualCode(isChecked);
                          if (!isChecked) {
                            setManualCode("");
                            setDebouncedCode("");
                          }
                        }}
                      />
                      <span className="text-xs font-semibold text-slate-700">
                        Manual E-Code
                      </span>
                    </label>
                  </div>
                </div>

                {!isManualCode ? (
                  <div className="flex items-center gap-2.5 text-xs text-slate-600 bg-white border border-slate-200/80 rounded-lg px-3.5 py-2.5">
                    <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>Auto-Generated Sequence:</span>
                    <Badge variant="outline" className="font-mono font-semibold bg-indigo-50/50 text-indigo-700 border-indigo-200">
                      {autoCodeLoading ? "Calculating..." : (autoCodeData || "Auto-assigned")}
                    </Badge>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <div className="relative">
                      <Input
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                        placeholder="e.g. EMP001, TECH-101, 10969"
                        className={`font-mono text-sm uppercase bg-white pr-10 ${
                          debouncedCode.length > 0 && codeCheck
                            ? codeCheck.available
                              ? "border-emerald-500 focus-visible:ring-emerald-500"
                              : "border-rose-500 focus-visible:ring-rose-500"
                            : "border-slate-200"
                        }`}
                        required={isManualCode}
                      />
                      <div className="absolute right-3 top-2.5 flex items-center">
                        {isCheckingCode && (
                          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                        )}
                        {!isCheckingCode && debouncedCode.length > 0 && codeCheck?.available && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        )}
                        {!isCheckingCode && debouncedCode.length > 0 && codeCheck && !codeCheck.available && (
                          <AlertCircle className="h-4 w-4 text-rose-600" />
                        )}
                      </div>
                    </div>

                    {/* Status helper feedback */}
                    {debouncedCode.length > 0 && (
                      <div className="text-xs">
                        {isCheckingCode ? (
                          <span className="text-slate-500 flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Checking availability against existing employee codes...
                          </span>
                        ) : codeCheck?.available ? (
                          <span className="text-emerald-600 font-medium flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {codeCheck.message}
                          </span>
                        ) : (
                          <span className="text-rose-600 font-medium flex items-center gap-1.5">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            {codeCheck?.message || `E-Code "${debouncedCode}" conflicts with an existing user.`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Documents Section */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <Label className="text-base text-slate-900 font-semibold flex items-center gap-1.5">
                  Employee Documents (PDFs)
                  {!canAddWithoutDocs && <span className="text-red-500 text-xs">*Required</span>}
                </Label>
                <p className="text-xs text-slate-500">
                  {canAddWithoutDocs
                    ? "Documents are optional for your role. You can upload them or skip."
                    : "All 5 employee verification documents are required for onboarding."}
                </p>
              </div>

              {canAddWithoutDocs && (
                <div className="flex items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <Switch
                      size="sm"
                      checked={skipDocuments}
                      onCheckedChange={(checked) => setSkipDocuments(checked)}
                    />
                    <span className="text-xs font-semibold text-indigo-950">
                      Add without documents
                    </span>
                  </label>
                  <Badge variant="outline" className="border-indigo-200 bg-white text-[10px] text-indigo-700 font-bold">
                    Switch Enabled
                  </Badge>
                </div>
              )}
            </div>

            {skipDocuments ? (
              <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/30 p-6 text-center">
                <FileCheck className="mx-auto h-8 w-8 text-indigo-600 mb-2" />
                <p className="text-sm font-semibold text-indigo-900">Document uploads bypassed</p>
                <p className="text-xs text-slate-500 mt-1">This employee will be created without mandatory document attachments.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-4">
                {["10th marksheet", "12th marksheet", "character certificate", "stamp papers", "requirement form"].map((docType) => {
                  const doc = formData.documents[docType];
                  return (
                    <div key={docType} className="flex flex-col gap-2 p-4 rounded-xl border border-slate-200 bg-slate-50/50 shadow-sm">
                      <div className="flex items-center justify-between">
                        <Label className="capitalize text-slate-700 font-semibold">{docType}</Label>
                        {doc && (
                          <Button variant="ghost" size="icon" type="button" onClick={() => removeDocument(docType)} className="h-6 w-6 text-red-500 hover:text-red-600 hover:bg-red-50">
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      {doc ? (
                         <div className="flex items-center gap-3 overflow-hidden mt-2 p-2 bg-white rounded-lg border border-slate-100">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-green-50 text-green-600">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="truncate">
                              <p className="text-xs font-medium text-slate-900 truncate" title={doc.url}>Uploaded successfully</p>
                            </div>
                         </div>
                      ) : (
                        <div className="mt-2">
                          <GenericUploader 
                            label={`Upload ${docType}`} 
                            accept="application/pdf"
                            onUploadComplete={(f) => handleDocumentUpload(docType, f)} 
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 flex justify-end">
            <Button
              type="submit"
              className="bg-slate-900 text-white hover:bg-slate-800"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Creating..." : "Create Employee Account"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <Dialog
      open={!!successData}
      onOpenChange={(open) => {
        if (!open) setSuccessData(null);
      }}
    >
      <DialogContent className="max-w-sm rounded-2xl p-8 text-center">
        <DialogHeader className="items-center text-center">
          <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-green-100">
            <CheckCircle2 className="h-10 w-10 text-green-600" />
          </div>
          <DialogTitle className="text-2xl font-bold text-slate-900">
            Success!
          </DialogTitle>
          <DialogDescription className="text-slate-500">
            New employee has been created.
          </DialogDescription>
        </DialogHeader>
        {successData && (
          <div className="my-4 space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <div>
              <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
                Name
              </p>
              <p className="text-lg font-bold text-slate-900">
                {successData.name}
              </p>
            </div>
            <div className="border-t border-slate-200 pt-2">
              <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
                Employee Code
              </p>
              <p className="text-2xl font-black tracking-wider text-indigo-600">
                {successData.employeeCode}
              </p>
            </div>
          </div>
        )}
        <Button
          onClick={() => setSuccessData(null)}
          className="h-12 w-full bg-[#2563EB] text-base font-bold text-white hover:bg-blue-700"
        >
          Continue
        </Button>
      </DialogContent>
    </Dialog>
    </>
  );
}