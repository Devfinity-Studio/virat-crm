"use client";

import { api } from "@/trpc/react";
import { DashboardLayout } from "@/app/_components/layout/DashboardLayout";
import { FeatureGate } from "@/app/_components/auth/FeatureGate";
import {
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCcw,
  LayoutDashboard,
  ShoppingBag,
  Users,
  MapPin,
  BarChart3,
  FileText,
  Network,
  Contact,
  Package,
  FileCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/app-skeletons";

const FEATURES = [
  {
    key: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    description: "Main overview and summary stats",
  },
  {
    key: "sales",
    label: "Sales Register",
    icon: ShoppingBag,
    description: "Log and view sales transactions",
  },
  {
    key: "crm",
    label: "Customer Master",
    icon: Contact,
    description: "Manage customers and financial balances",
  },
  {
    key: "reports",
    label: "Daily Reports",
    icon: FileText,
    description: "Submit and review daily activity narratives",
  },
  {
    key: "workforce",
    label: "Workforce",
    icon: Users,
    description: "Manage employee attendance and leaves",
  },
  {
    key: "field-support",
    label: "Field Support Reports",
    icon: FileText,
    description: "Submit and review field support records",
  },
  {
    key: "live-map",
    label: "Live Field View",
    icon: MapPin,
    description: "Real-time location tracking for managers",
  },
  {
    key: "analytics",
    label: "Intelligence Reports",
    icon: BarChart3,
    description: "Exportable XLSX performance reports",
  },
  {
    key: "documents",
    label: "Documents",
    icon: FileText,
    description: "Staff document storage and viewing",
  },
  {
    key: "org-chart",
    label: "Org Chart",
    icon: Network,
    description: "Visual team hierarchy and reporting lines",
  },
  {
    key: "inventory",
    label: "Inventory & Stock",
    icon: Package,
    description: "Manage products, stock levels, and transfers",
  },
  {
    key: "admin",
    label: "Admin Panel",
    icon: ShieldCheck,
    description: "Manage users, settings, and bulk operations",
  },
  {
    key: "add-employee-without-docs",
    label: "Add Employee Without Documents",
    icon: FileCheck,
    description: "Allow adding/registering employees without mandatory document uploads",
  },
];

export default function FeatureAccessPage() {
  const [isUpdating, setIsUpdating] = useState<string | null>(null);

  const { data: rolesData, isLoading: rolesLoading } = api.roles.getAll.useQuery(
    undefined,
    { staleTime: 5 * 60_000 },
  );
  const roles = rolesData?.map(r => r.name) || ["Admin", "Manager", "Employee"];

  const { data: permissions, isLoading: permissionsLoading, refetch } = api.permissions.getAll.useQuery();
  const toggleMutation = api.permissions.toggle.useMutation({
    onSuccess: () => {
      void refetch();
      setIsUpdating(null);
    },
  });

  const getPermission = (role: string, featureKey: string) => {
    // If not found, default to enabled for Admins, disabled for others?
    // User request said "enable or disable each and every feature", so let's check if it exists
    const p = permissions?.find(
      (p) => p.role === role && p.featureKey === featureKey,
    );
    if (p) return p.isEnabled;
    return role === "Admin"; // Default: Admins have everything, others don't
  };

  const handleToggle = async (
    role: string,
    featureKey: string,
    currentStatus: boolean,
  ) => {
    const id = `${role}-${featureKey}`;
    setIsUpdating(id);
    await toggleMutation.mutateAsync({
      role,
      featureKey,
      isEnabled: !currentStatus,
    });
  };

  return (
    <DashboardLayout>
      <FeatureGate featureKey="admin">
        <div className="flex flex-col space-y-8">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight text-gray-900">
              <ShieldCheck className="h-8 w-8 text-blue-600" />
              <span>Feature Access Control</span>
            </h1>
            <p className="mt-2 text-lg text-gray-500">
              Enable or disable core modules for specific user roles.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              void refetch();
            }}
            className="w-fit rounded-xl"
          >
            <RefreshCcw className="mr-2 h-4 w-4" />
            Refresh State
          </Button>
        </div>

        {/* Matrix Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          {rolesLoading || permissionsLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} cols={4} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/80">
                  <TableRow>
                    <TableHead className="w-1/3 px-6 py-4 text-sm font-bold text-slate-900">
                      Feature Module
                    </TableHead>
                    {roles.map((role) => (
                      <TableHead
                        key={role}
                        className="px-6 py-4 text-center text-sm font-bold text-slate-900"
                      >
                        {role}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {FEATURES.map((feature) => (
                    <TableRow key={feature.key} className="hover:bg-slate-50/40">
                      <TableCell className="px-6 py-4">
                        <div className="flex items-start space-x-3">
                          <div className="rounded-xl bg-blue-50 p-2 text-[#2563EB]">
                            <feature.icon className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-bold text-slate-900">
                              {feature.label}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {feature.description}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      {roles.map((role) => {
                        const isEnabled = getPermission(role, feature.key);
                        const id = `${role}-${feature.key}`;
                        const updating = isUpdating === id;

                        return (
                          <TableCell key={role} className="px-6 py-4 text-center">
                            <div className="flex justify-center">
                              <Switch
                                checked={isEnabled}
                                onCheckedChange={() =>
                                  handleToggle(role, feature.key, isEnabled)
                                }
                                disabled={
                                  updating ||
                                  (role === "Admin" && (feature.key === "dashboard" || feature.key === "admin"))
                                }
                                aria-label={`Toggle ${feature.label} for ${role}`}
                              />
                            </div>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {/* Legend / Info */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Alert className="rounded-2xl border-amber-200 bg-amber-50 p-5 text-amber-900">
            <Lock className="h-5 w-5 text-amber-600" />
            <AlertTitle className="font-bold text-amber-900">Security Warning</AlertTitle>
            <AlertDescription className="text-sm text-amber-700">
              Disabling a feature will hide it from the sidebar and block its
              core API routes for that specific role. Be careful when
              modifying Admin permissions.
            </AlertDescription>
          </Alert>
          <Alert className="rounded-2xl border-blue-200 bg-blue-50 p-5 text-blue-900">
            <RefreshCcw className="h-5 w-5 text-[#2563EB]" />
            <AlertTitle className="font-bold text-blue-900">Instant Activation</AlertTitle>
            <AlertDescription className="text-sm text-blue-700">
              Changes take effect immediately. Users may need to refresh their
              browser to see the updated navigation menu.
            </AlertDescription>
          </Alert>
        </div>
      </div>
      </FeatureGate>
    </DashboardLayout>
  );
}
