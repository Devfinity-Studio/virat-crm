"use client";

import { FeatureGate } from "@/app/_components/auth/FeatureGate";

import { DashboardLayout } from "@/app/_components/layout/DashboardLayout";
import { OrgFlowchart } from "@/app/_components/workforce/OrgFlowchart";
import { Network, LayoutGrid, GitBranch } from "lucide-react";
import { useState } from "react";
import { OrgTree } from "@/app/_components/workforce/OrgTree";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function OrgChartPage() {
  const [activeTab, setActiveTab] = useState("flowchart");

  return (
    <DashboardLayout>
      <FeatureGate featureKey="org-chart">
        <div className="flex flex-col space-y-8">
          <div>
            <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight text-gray-900">
              <Network className="h-8 w-8 text-indigo-600" />
              <span>Organization Hierarchy</span>
            </h1>
            <p className="mt-2 text-lg text-gray-500">
              Visualize reporting lines and team structures.
            </p>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="rounded-xl">
              <TabsTrigger value="hierarchy" className="gap-2">
                <LayoutGrid className="h-4 w-4" />
                Tree View
              </TabsTrigger>
              <TabsTrigger value="flowchart" className="gap-2">
                <GitBranch className="h-4 w-4" />
                Map View
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="animate-in fade-in slide-in-from-bottom-4 min-h-[600px] rounded-3xl border border-gray-100 bg-white p-6 shadow-sm duration-500">
            {activeTab === "hierarchy" ? <OrgTree /> : <OrgFlowchart />}
          </div>
        </div>
      </FeatureGate>
    </DashboardLayout>
  );
}
