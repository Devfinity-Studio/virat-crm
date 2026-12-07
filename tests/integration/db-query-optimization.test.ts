import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Phase 61: DB Query Optimization & Zero-Neon Live Map Contracts", () => {
  it("removes getLiveTeam Neon polls from LiveTeamMap, admin/live-map/page.tsx, and DashboardView", () => {
    const liveMap = readRepoFile("src/app/_components/maps/LiveTeamMap.tsx");
    const liveMapPage = readRepoFile("src/app/admin/live-map/page.tsx");
    const dashboard = readRepoFile(
      "src/app/_components/dashboard/DashboardView.tsx",
    );

    expect(liveMap).not.toContain("api.location.getLiveTeam");
    expect(liveMap).toContain("/api/telemetry/live");

    expect(liveMapPage).not.toContain("api.location.getLiveTeam");
    expect(liveMapPage).toContain("readLiveTelemetryFromRedis");

    expect(dashboard).not.toContain("api.location.getLiveTeam");
    expect(dashboard).toContain("/api/telemetry/live?summary=count");
  });

  it("fixes replacements.ts & leaves.ts hierarchy CTEs to join virat-crm_user_managers", () => {
    const replacements = readRepoFile("src/server/api/routers/replacements.ts");
    const leaves = readRepoFile("src/server/api/routers/leaves.ts");

    expect(replacements).toContain("virat-crm_user_managers");
    expect(replacements).not.toMatch(/FROM\s+"virat-crm_user"\s+WHERE\s+manager_id/i);

    expect(leaves).toContain("virat-crm_user_managers");
    expect(leaves).not.toMatch(/FROM\s+"virat-crm_user"\s+WHERE\s+manager_id/i);
  });

  it("eliminates N+1 loops in crm.ts and maintenance.ts and consolidates notification polling", () => {
    const crm = readRepoFile("src/server/api/routers/crm.ts");
    const maintenance = readRepoFile("src/server/api/routers/maintenance.ts");
    const bell = readRepoFile(
      "src/app/_components/notifications/NotificationBell.tsx",
    );
    const layout = readRepoFile(
      "src/app/_components/layout/DashboardLayout.tsx",
    );
    const monitoring = readRepoFile("src/app/api/monitoring/check/route.ts");

    expect(crm).toContain("groupBy(sales.customerId)");
    expect(crm).not.toContain("results.map(async (customer)");

    expect(maintenance).not.toContain("for (const id of ids)");
    expect(bell).toContain("getUnreadCount");
    expect(layout).toContain("getUnreadSummary");

    expect(monitoring).not.toContain("lastActiveAt");
    expect(monitoring).toContain("redis_ttl_lazy_guard");
  });
});
