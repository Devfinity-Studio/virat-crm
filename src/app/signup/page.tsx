"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  UserPlus,
  User,
  Key,
  AlertCircle,
  Loader2,
  ArrowRight,
  X,
  FileText,
  Hash,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  GenericUploader,
  type UploadedFile,
} from "@/app/_components/ui/GenericUploader";
import { api } from "@/trpc/react";
import { toast } from "sonner";

const REQUIRED_DOCS = [
  "10th marksheet",
  "12th marksheet",
  "character certificate",
  "stamp papers",
  "requirement form",
] as const;

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];

export default function SignupPage() {
  const router = useRouter();
  const [isManualCode, setIsManualCode] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [debouncedCode, setDebouncedCode] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    fatherName: "",
    email: "",
    phone: "",
    password: "",
    role: "Employee",
    joiningRole: "Employee",
    joiningDate: new Date().toISOString().split("T")[0] ?? "",
    dob: "",
    bloodGroup: "",
    branchId: undefined as number | undefined,
    managerIds: [] as string[],
    profilePhoto: "",
    documents: {} as Record<string, UploadedFile>,
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCode(manualCode.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [manualCode]);

  const { data: options } = api.users.getPublicSignupOptions.useQuery();

  useEffect(() => {
    if (options?.branches && options.branches.length > 0 && formData.branchId === undefined) {
      const firstBranch = options.branches[0];
      if (firstBranch) {
        setFormData((prev) => ({ ...prev, branchId: firstBranch.id }));
      }
    }
  }, [options?.branches, formData.branchId]);

  const { data: codeCheck, isLoading: isCheckingCode } =
    api.users.checkSignupEmployeeCodeAvailable.useQuery(
      { employeeCode: debouncedCode },
      { enabled: isManualCode && debouncedCode.length >= 2 },
    );

  const signup = api.users.signup.useMutation({
    onSuccess: () => {
      toast.success("Submitted for Admin approval!");
      router.push("/login?signup=pending");
    },
    onError: (err) => {
      const msg = err.message || "Signup submission failed";
      setError(msg);
      toast.error(msg);
    },
  });

  const handleDocumentUpload = (type: string, file: UploadedFile) => {
    setFormData((prev) => ({
      ...prev,
      documents: { ...prev.documents, [type]: file },
    }));
  };

  const removeDocument = (type: string) => {
    setFormData((prev) => {
      const nextDocs = { ...prev.documents };
      delete nextDocs[type];
      return { ...prev, documents: nextDocs };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!formData.bloodGroup) {
      setError("Please select a blood group.");
      return;
    }
    if (formData.branchId === undefined) {
      setError("Please select a branch.");
      return;
    }

    const uploadedDocs = Object.keys(formData.documents);
    if (!REQUIRED_DOCS.every((d) => uploadedDocs.includes(d))) {
      setError("Please upload all 5 required onboarding documents.");
      return;
    }

    if (isManualCode) {
      const cleanCode = manualCode.trim();
      if (cleanCode.length < 2) {
        setError("Employee Code must be at least 2 characters long.");
        return;
      }
      if (cleanCode !== debouncedCode || isCheckingCode) {
        setError("Please wait while Employee Code availability is verified.");
        return;
      }
      if (codeCheck && !codeCheck.available) {
        setError(
          codeCheck.reason ??
            `E-Code "${cleanCode}" is already in use or pending.`,
        );
        return;
      }
    }

    if (!termsAccepted) {
      setError("You must agree to the Terms of Service and Privacy Policy.");
      return;
    }
    if (!ageConfirmed) {
      setError("You must confirm you are 18 years of age or older.");
      return;
    }

    signup.mutate({
      firstName: formData.firstName.trim(),
      lastName: formData.lastName.trim(),
      fatherName: formData.fatherName.trim() || undefined,
      email: formData.email.trim(),
      phone: formData.phone.trim() || undefined,
      password: formData.password,
      role: formData.role,
      joiningRole: formData.role,
      joiningDate: formData.joiningDate
        ? new Date(formData.joiningDate)
        : undefined,
      dob: formData.dob ? new Date(formData.dob) : undefined,
      bloodGroup: formData.bloodGroup,
      branchId: formData.branchId,
      managerIds: formData.managerIds,
      employeeCode: isManualCode ? manualCode.trim() : undefined,
      profilePhoto: formData.profilePhoto || undefined,
      documents: Object.entries(formData.documents).map(([docName, f]) => ({
        name: docName,
        url: f.url,
        key: f.key,
        mimeType: f.mimeType,
        size: f.size,
      })),
    });
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 p-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-4xl"
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl">
          <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 sm:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900">
                    Employee Onboarding Registration
                  </h1>
                  <p className="text-xs text-slate-500">
                    Complete all details and documents below. An Admin will review
                    and approve your account before you can sign in.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                asChild
                className="shrink-0 rounded-xl border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 hover:text-blue-700"
              >
                <Link href="/login">Already Registered? Log In</Link>
              </Button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6 p-6 sm:p-8">
            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
              {/* Profile Photo */}
              <div className="space-y-3 md:col-span-3">
                <Label>Profile Photo</Label>
                <div className="flex flex-col items-center gap-3">
                  <div className="relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 border-slate-100 bg-slate-50">
                    {formData.profilePhoto ? (
                      <img
                        src={formData.profilePhoto}
                        alt="Profile Preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <User className="h-12 w-12 text-slate-300" />
                    )}
                    {formData.profilePhoto && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, profilePhoto: "" })
                        }
                        className="absolute top-1 right-1 rounded-full bg-white p-1 shadow-sm hover:bg-slate-100"
                      >
                        <X className="h-4 w-4 text-slate-600" />
                      </button>
                    )}
                  </div>
                  {!formData.profilePhoto && (
                    <GenericUploader
                      publicSignup
                      label="Upload Photo"
                      accept="image/jpeg,image/png,image/webp"
                      onUploadComplete={(f) =>
                        setFormData({ ...formData, profilePhoto: f.url })
                      }
                    />
                  )}
                </div>
              </div>

              {/* Employee Details */}
              <div className="space-y-4 md:col-span-9">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>First Name</Label>
                    <Input
                      value={formData.firstName}
                      onChange={(e) =>
                        setFormData({ ...formData, firstName: e.target.value })
                      }
                      required
                      className="bg-slate-50/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Last Name</Label>
                    <Input
                      value={formData.lastName}
                      onChange={(e) =>
                        setFormData({ ...formData, lastName: e.target.value })
                      }
                      required
                      className="bg-slate-50/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Email Address</Label>
                    <Input
                      type="email"
                      value={formData.email}
                      onChange={(e) =>
                        setFormData({ ...formData, email: e.target.value })
                      }
                      required
                      className="bg-slate-50/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Phone Number (For SMS)</Label>
                    <Input
                      type="tel"
                      placeholder="+91 9876543210"
                      value={formData.phone}
                      onChange={(e) =>
                        setFormData({ ...formData, phone: e.target.value })
                      }
                      required
                      minLength={6}
                      className="bg-slate-50/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Father&apos;s Name</Label>
                    <Input
                      value={formData.fatherName}
                      onChange={(e) =>
                        setFormData({ ...formData, fatherName: e.target.value })
                      }
                      className="bg-slate-50/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Password</Label>
                    <div className="relative">
                      <Key className="absolute top-3 left-3 h-4 w-4 text-slate-400" />
                      <Input
                        type="password"
                        minLength={6}
                        className="bg-slate-50/50 pl-9"
                        value={formData.password}
                        onChange={(e) =>
                          setFormData({ ...formData, password: e.target.value })
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Date of Joining</Label>
                    <Input
                      type="date"
                      value={formData.joiningDate}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          joiningDate: e.target.value,
                        })
                      }
                      required
                      className="bg-slate-50/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Date of Birth</Label>
                    <Input
                      type="date"
                      value={formData.dob}
                      onChange={(e) =>
                        setFormData({ ...formData, dob: e.target.value })
                      }
                      className="bg-slate-50/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Blood Group</Label>
                    <Select
                      value={formData.bloodGroup}
                      onValueChange={(v) =>
                        setFormData({ ...formData, bloodGroup: v })
                      }
                    >
                      <SelectTrigger className="bg-slate-50/50">
                        <SelectValue placeholder="Select Blood Group" />
                      </SelectTrigger>
                      <SelectContent>
                        {BLOOD_GROUPS.map((bg) => (
                          <SelectItem key={bg} value={bg}>
                            {bg}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Role</Label>
                    <Select
                      value={formData.role}
                      onValueChange={(v) =>
                        setFormData({ ...formData, role: v, joiningRole: v })
                      }
                    >
                      <SelectTrigger className="bg-slate-50/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(options?.roles ?? [{ name: "Employee" }]).map((r) => (
                          <SelectItem key={r.name} value={r.name}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Branch</Label>
                    <Select
                      value={formData.branchId?.toString()}
                      onValueChange={(v) =>
                        setFormData({
                          ...formData,
                          branchId: parseInt(v, 10),
                        })
                      }
                    >
                      <SelectTrigger className="bg-slate-50/50">
                        <SelectValue placeholder="Select Branch" />
                      </SelectTrigger>
                      <SelectContent>
                        {options?.branches.map((b) => (
                          <SelectItem key={b.id} value={b.id.toString()}>
                            {b.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Reporting Managers */}
                <div className="space-y-1.5">
                  <Label>Reporting Managers</Label>
                  <div className="flex max-h-36 flex-col gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    {options?.managers && options.managers.length > 0 ? (
                      options.managers.map((m) => (
                        <label
                          key={m.id}
                          className="flex cursor-pointer items-center gap-2.5 py-0.5"
                        >
                          <Checkbox
                            checked={formData.managerIds.includes(m.id)}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setFormData({
                                  ...formData,
                                  managerIds: [...formData.managerIds, m.id],
                                });
                              } else {
                                setFormData({
                                  ...formData,
                                  managerIds: formData.managerIds.filter(
                                    (id) => id !== m.id,
                                  ),
                                });
                              }
                            }}
                          />
                          <span className="text-sm font-medium text-slate-700">
                            {m.firstName} {m.lastName}
                          </span>
                        </label>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400">
                        No managers loaded yet
                      </p>
                    )}
                  </div>
                </div>

                {/* Employee Code Configuration */}
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <Label className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                        <Hash className="h-4 w-4 text-indigo-600" />
                        Employee Code (E-Code)
                      </Label>
                      <p className="text-xs text-slate-500">
                        {isManualCode
                          ? "Enter a requested employee code."
                          : "Auto-assigned sequentially when an Admin approves your account."}
                      </p>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 select-none">
                      <Checkbox
                        checked={isManualCode}
                        onCheckedChange={(checked) => {
                          const on = Boolean(checked);
                          setIsManualCode(on);
                          if (!on) {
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

                  {!isManualCode ? (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                      <Sparkles className="h-4 w-4 shrink-0 text-amber-500" />
                      <span>Status:</span>
                      <Badge
                        variant="outline"
                        className="border-indigo-200 bg-indigo-50/50 font-mono font-semibold text-indigo-700"
                      >
                        Auto-assigned on approval
                      </Badge>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Input
                        value={manualCode}
                        onChange={(e) =>
                          setManualCode(e.target.value.toUpperCase())
                        }
                        placeholder="e.g. EMP001"
                        className="bg-white font-mono text-sm uppercase"
                      />
                      {debouncedCode.length >= 2 && (
                        <div className="text-xs">
                          {isCheckingCode ? (
                            <span className="text-slate-500">
                              Checking availability...
                            </span>
                          ) : codeCheck?.available ? (
                            <span className="flex items-center gap-1 font-medium text-emerald-600">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Code available
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 font-medium text-rose-600">
                              <AlertCircle className="h-3.5 w-3.5" />
                              {codeCheck?.reason ??
                                "Code already in use or pending approval"}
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

            {/* Required Onboarding Documents */}
            <div className="space-y-3">
              <div>
                <Label className="flex items-center gap-1.5 text-base font-semibold text-slate-900">
                  Employee Documents (PDF)
                  <span className="text-xs text-red-500">*All 5 Required</span>
                </Label>
                <p className="text-xs text-slate-500">
                  Upload PDF scans of all 5 onboarding documents for Admin
                  verification.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {REQUIRED_DOCS.map((docType) => {
                  const doc = formData.documents[docType];
                  return (
                    <div
                      key={docType}
                      className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <Label className="font-semibold text-slate-700 capitalize">
                          {docType}
                        </Label>
                        {doc && (
                          <Button
                            variant="ghost"
                            size="icon"
                            type="button"
                            onClick={() => removeDocument(docType)}
                            className="h-6 w-6 text-red-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      {doc ? (
                        <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-100 bg-white p-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-600">
                            <FileText className="h-4 w-4" />
                          </div>
                          <span className="truncate text-xs font-medium text-slate-900">
                            {doc.name}
                          </span>
                        </div>
                      ) : (
                        <GenericUploader
                          publicSignup
                          label={`Upload ${docType}`}
                          accept="application/pdf,image/jpeg,image/png"
                          onUploadComplete={(f) =>
                            handleDocumentUpload(docType, f)
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Agreements */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-600">
              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={termsAccepted}
                  onCheckedChange={(c) => setTermsAccepted(Boolean(c))}
                />
                <span>
                  I agree to the{" "}
                  <Link
                    href="/terms-of-service"
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Terms of Service
                  </Link>{" "}
                  and{" "}
                  <Link
                    href="/privacy-policy"
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={ageConfirmed}
                  onCheckedChange={(c) => setAgeConfirmed(Boolean(c))}
                />
                <span>I confirm that I am 18 years of age or older.</span>
              </label>
            </div>

            <div className="flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                asChild
                className="w-full rounded-xl border-slate-200 sm:w-auto"
              >
                <Link href="/login">Back to Log In</Link>
              </Button>

              <Button
                type="submit"
                disabled={
                  signup.isPending ||
                  (isManualCode &&
                    debouncedCode.length >= 2 &&
                    Boolean(codeCheck && !codeCheck.available))
                }
                className="w-full bg-emerald-600 text-white hover:bg-emerald-700 sm:w-auto"
              >
                {signup.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Submitting for Approval...
                  </>
                ) : (
                  <>
                    Submit for Admin Approval
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
