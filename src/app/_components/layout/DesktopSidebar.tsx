"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  ShoppingBag,
  Users,
  User,
  MapPin,
  BarChart3,
  Network,
  ShieldCheck,
  Contact,
  Download,
  Upload,
  RefreshCcw,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronUp,
  Package,
  Wallet,
  Boxes,
  ClipboardList,
  Route,
  UserCheck,
  Building2,
  Terminal,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

export function DesktopSidebar({ isMobile = false }: { isMobile?: boolean }) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const [expandedCategories, setExpandedCategories] = useState<
    Record<string, boolean>
  >({
    Overview: true,
    "Sales & Customers": true,
    "Catalog & Stock": true,
    "Field & Reports": true,
    "Admin & Account": true,
  });
  const { data: user, isLoading: userLoading } = api.users.getMe.useQuery(
    undefined,
    { staleTime: 5 * 60_000 },
  );
  const { data: rolePermissions, isLoading: permissionsLoading } =
    api.permissions.getForRole.useQuery(
      { role: user?.role ?? "Employee" },
      { enabled: !!user?.role, staleTime: 5 * 60_000 },
    );

  const isAdmin = mounted ? user?.permissions.isAdmin : false;
  const isManager = mounted ? user?.permissions.isManager : false;

  const getIsFeatureEnabled = (key: string) => {
    if (!mounted || userLoading || permissionsLoading) return true; // Match SSR default until mounted & loaded

    // Developer role bypasses ALL feature locks
    if (user?.role === "Developer") return true;

    // Check if the feature is globally disabled by the Developer
    if (user?.disabledFeaturesGlobal?.includes(key)) return false;

    const p = rolePermissions?.find((p) => p.featureKey === key);
    if (p) return p.isEnabled;
    return user?.role === "Admin"; // Default for Admins
  };

  const linkCategories = [
    {
      title: "Overview",
      links: [
        {
          href: "/",
          label: "Dashboard",
          icon: Home,
          hidden: !getIsFeatureEnabled("dashboard"),
        },
      ],
    },
    {
      title: "Sales & Customers",
      links: [
        {
          href: "/crm",
          label: "Customers",
          icon: Contact,
          hidden: !getIsFeatureEnabled("crm"),
        },
        {
          href: "/sales",
          label: "Sales Invoices",
          icon: ShoppingBag,
          hidden: !getIsFeatureEnabled("sales"),
        },
        {
          href: "/advances",
          label: "Advance Bookings",
          icon: Wallet,
          hidden: !getIsFeatureEnabled("sales"),
        },
        {
          href: "/replacements",
          label: "Replacements",
          icon: RefreshCcw,
          hidden: !getIsFeatureEnabled("sales"),
        },
      ],
    },
    {
      title: "Catalog & Stock",
      links: [
        {
          href: "/inventory",
          label: "Branch Stock",
          icon: Boxes,
          hidden: !getIsFeatureEnabled("inventory"),
        },
        {
          href: "/products",
          label: "Products & BOM",
          icon: Package,
          hidden:
            !getIsFeatureEnabled("sales") && !getIsFeatureEnabled("inventory"),
        },
      ],
    },
    {
      title: "Field & Reports",
      links: [
        {
          href: "/reports",
          label: "Daily Activity Log",
          icon: ClipboardList,
          hidden: !getIsFeatureEnabled("reports"),
        },
        {
          href: "/reports/mileage",
          label: "Mileage & Travel",
          icon: Route,
          hidden: !getIsFeatureEnabled("reports"),
        },
        {
          href: "/reports/field-support",
          label: "Field Support Log",
          icon: UserCheck,
          hidden:
            !getIsFeatureEnabled("field-support") || !(isManager || isAdmin),
        },
        {
          href: "/admin/reports",
          label: "Performance & BPS",
          icon: BarChart3,
          hidden:
            !getIsFeatureEnabled("reports") || !(isManager ?? isAdmin ?? false),
        },
        {
          href: "/admin/live-map",
          label: "Live Team Map",
          icon: MapPin,
          hidden:
            !getIsFeatureEnabled("live-map") ||
            !(isManager ?? isAdmin ?? false),
        },
      ],
    },
    {
      title: "Admin & Account",
      links: [
        {
          href: "/admin/org-chart",
          label: "Team Hierarchy",
          icon: Network,
          hidden:
            !getIsFeatureEnabled("org-chart") ||
            !(isManager ?? isAdmin ?? false),
        },
        {
          href: "/admin/users",
          label: "Employees & Signups",
          icon: Users,
          hidden: !isAdmin,
        },
        {
          href: "/admin/feature-access",
          label: "Role Permissions",
          icon: ShieldCheck,
          hidden: !isAdmin,
        },
        {
          href: "/admin/manage",
          label: "Branches & E-Codes",
          icon: Building2,
          hidden: !isAdmin,
        },
        {
          href: "/admin/exports",
          label: "Export Data",
          icon: Download,
          hidden: !isAdmin,
        },
        {
          href: "/admin/imports",
          label: "Import Products",
          icon: Upload,
          hidden: !isAdmin,
        },
        {
          href: "/admin/developer",
          label: "Developer Console",
          icon: Terminal,
          hidden: !mounted || user?.role !== "Developer",
        },
        { href: "/profile", label: "My Profile", icon: User },
      ],
    },
  ];

  return (
    <div
      className={cn(
        "flex flex-col sticky top-0 h-screen transition-all duration-300 ease-in-out bg-white",
        !isMobile && "hidden border-r border-slate-200 md:flex",
        isCollapsed ? "w-20" : "w-64"
      )}
    >
      <div className={cn("flex h-16 items-center border-b border-slate-200 px-4", isCollapsed ? "justify-center" : "justify-between")}>
        {!isCollapsed && (
          <div className="flex items-center gap-2.5">
            <img src="/logo-removebg-preview.png" alt="Virat Bio" className="h-7 w-7 object-contain" />
            <div className="leading-tight">
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900">
                Virat CRM
              </h1>
              <p className="text-[10px] font-semibold text-slate-400">VBPL Enterprise</p>
            </div>
          </div>
        )}
        <button 
          onClick={() => setIsCollapsed(!isCollapsed)}
          aria-label="Toggle sidebar"
          className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 transition-colors"
        >
          {isCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </button>
      </div>
      <div className="no-scrollbar h-[calc(100vh-64px)] overflow-y-auto p-4">
        <nav className="space-y-4">
          {linkCategories.map((category, index) => {
            const visibleLinks = category.links.filter((l) => !l.hidden);
            if (visibleLinks.length === 0) return null;

            return (
              <div key={category.title} className="space-y-1">
                {!isCollapsed && (
                  <button 
                    onClick={() => setExpandedCategories(prev => ({...prev, [category.title]: !prev[category.title]}))}
                    className="w-full flex items-center justify-between px-5 text-[11px] font-bold tracking-widest text-slate-400 uppercase mb-3 mt-4 hover:text-slate-600 transition-colors"
                  >
                    <span>{category.title}</span>
                    {expandedCategories[category.title] ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                )}
                {isCollapsed && index > 0 && (
                   <div className="mx-4 my-2 border-t border-slate-200" />
                )}
                {(isCollapsed || expandedCategories[category.title]) && visibleLinks.map((link) => {
                  const isActive =
                    pathname === link.href ||
                    (link.href !== "/" && pathname.startsWith(link.href));
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      title={isCollapsed ? link.label : undefined}
                      className={cn(
                        "flex items-center rounded-xl py-2.5 transition-all duration-200",
                        isCollapsed ? "justify-center px-2" : "px-3.5 space-x-3",
                        isActive
                          ? "bg-[#2563EB] font-semibold text-white shadow-sm shadow-blue-600/20"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4.5 w-4.5 transition-transform duration-300",
                          isActive ? "scale-110 stroke-[2.5px]" : "stroke-[2px]",
                          isCollapsed && "h-5 w-5"
                        )}
                      />
                      {!isCollapsed && <span className="tracking-wide text-sm">{link.label}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
