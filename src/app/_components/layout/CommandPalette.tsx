"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Home,
  ShoppingBag,
  Contact,
  Boxes,
  Package,
  ClipboardList,
  Route,
  UserCheck,
  BarChart3,
  MapPin,
  Network,
  Users,
  ShieldCheck,
  Building2,
  Download,
  Upload,
  Terminal,
  User,
  Wallet,
  RefreshCcw,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { api } from "@/trpc/react";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  const { data: user } = api.users.getMe.useQuery(undefined, {
    staleTime: 5 * 60_000,
  });
  const { data: rolePermissions } = api.permissions.getForRole.useQuery(
    { role: user?.role ?? "Employee" },
    { enabled: !!user?.role, staleTime: 5 * 60_000 },
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isAdmin = user?.permissions?.isAdmin;
  const isManager = user?.permissions?.isManager;

  const isEnabled = (key: string) => {
    if (!user) return false;
    if (user.role === "Developer") return true;
    if (user.disabledFeaturesGlobal?.includes(key)) return false;
    const perm = rolePermissions?.find((p) => p.featureKey === key);
    return perm ? perm.isEnabled : user.role === "Admin";
  };

  const groups = [
    {
      heading: "Operations",
      items: [
        { href: "/", label: "Dashboard Overview", icon: Home, show: isEnabled("dashboard") },
        { href: "/crm", label: "Customers (CRM)", icon: Contact, show: isEnabled("crm") },
        { href: "/sales", label: "Sales Invoices", icon: ShoppingBag, show: isEnabled("sales") },
        { href: "/sales/new", label: "Create New Sale", icon: ShoppingBag, show: isEnabled("sales") },
        { href: "/advances", label: "Advance Bookings", icon: Wallet, show: isEnabled("sales") },
        { href: "/replacements", label: "Replacements", icon: RefreshCcw, show: isEnabled("sales") },
        { href: "/inventory", label: "Branch Stock", icon: Boxes, show: isEnabled("inventory") },
        { href: "/products", label: "Products & BOM", icon: Package, show: isEnabled("sales") || isEnabled("inventory") },
      ],
    },
    {
      heading: "Field & Analytics",
      items: [
        { href: "/reports", label: "Daily Activity Log", icon: ClipboardList, show: isEnabled("reports") },
        { href: "/reports/mileage", label: "Mileage & Travel", icon: Route, show: isEnabled("reports") },
        { href: "/reports/field-support", label: "Field Support Log", icon: UserCheck, show: isEnabled("field-support") && !!(isManager || isAdmin) },
        { href: "/admin/reports", label: "Performance & BPS", icon: BarChart3, show: isEnabled("reports") && !!(isManager || isAdmin) },
        { href: "/admin/live-map", label: "Live Team Map", icon: MapPin, show: isEnabled("live-map") && !!(isManager || isAdmin) },
      ],
    },
    {
      heading: "Administration",
      items: [
        { href: "/admin/org-chart", label: "Team Hierarchy", icon: Network, show: isEnabled("org-chart") && !!(isManager || isAdmin) },
        { href: "/admin/users", label: "Employees & Signups", icon: Users, show: !!isAdmin },
        { href: "/admin/feature-access", label: "Role Permissions", icon: ShieldCheck, show: !!isAdmin },
        { href: "/admin/manage", label: "Branches & E-Codes", icon: Building2, show: !!isAdmin },
        { href: "/admin/exports", label: "Export Data", icon: Download, show: !!isAdmin },
        { href: "/admin/imports", label: "Import Products", icon: Upload, show: !!isAdmin },
        { href: "/admin/developer", label: "Developer Console", icon: Terminal, show: user?.role === "Developer" },
        { href: "/profile", label: "My Profile", icon: User, show: true },
      ],
    },
  ];

  const navigate = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="hidden h-9 w-56 items-center justify-between rounded-lg border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex lg:w-64"
      >
        <span className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5 text-slate-400" />
          <span>Quick jump...</span>
        </span>
        <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
          ⌘K
        </kbd>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search pages, actions, reports..." />
        <CommandList>
          <CommandEmpty>No matching page found.</CommandEmpty>
          {groups.map((group) => {
            const visible = group.items.filter((i) => i.show);
            if (visible.length === 0) return null;
            return (
              <CommandGroup key={group.heading} heading={group.heading}>
                {visible.map((item) => {
                  const Icon = item.icon;
                  return (
                    <CommandItem
                      key={item.href}
                      value={`${item.label} ${item.href}`}
                      onSelect={() => navigate(item.href)}
                      className="cursor-pointer gap-2.5"
                    >
                      <Icon className="h-4 w-4 text-slate-500" />
                      <span>{item.label}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            );
          })}
        </CommandList>
      </CommandDialog>
    </>
  );
}
