import { NextRequest, NextResponse } from "next/server";
import { db } from "@/server/db";
import { sales } from "@/server/db/schema";
import { eq, and, exists } from "drizzle-orm";
import { saleAssignments } from "@/server/db/schema";
import { getSessionFromHeaders } from "@/server/lib/auth";
import { users } from "@/server/db/schema/users";

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromHeaders(request.headers);
    if (!session || !session.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { id: true, role: true, branchId: true, isActive: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Account deactivated" },
        { status: 403 },
      );
    }

    // Branch isolation
    if (user.role !== "Admin" && user.role !== "Developer") {
      if (!user.branchId) {
        return NextResponse.json(
          { error: "Forbidden: No branch assignment" },
          { status: 403 },
        );
      }

      const { searchParams } = new URL(request.url);
      const requestedBranchId = searchParams.get("branchId");

      if (requestedBranchId && Number(requestedBranchId) !== user.branchId) {
        return NextResponse.json(
          { error: `Forbidden: Access Denied to Branch ${requestedBranchId}` },
          { status: 403 },
        );
      }

      const employeeCondition = and(
        eq(sales.branchId, user.branchId),
        exists(
          db
            .select()
            .from(saleAssignments)
            .where(
              and(
                eq(saleAssignments.saleId, sales.id),
                eq(saleAssignments.userId, user.id),
              ),
            ),
        ),
      );

      const rawLimit = Number(searchParams.get("limit") ?? "100");
      const rawOffset = Number(searchParams.get("offset") ?? "0");
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(rawLimit, 1), 500)
        : 100;
      const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;

      // Filter by branch (and by userId for Employees)
      const data = await db.query.sales.findMany({
        where:
          user.role === "Employee"
            ? employeeCondition
            : eq(sales.branchId, user.branchId),
        orderBy: (sales, { desc }) => [desc(sales.createdAt)],
        limit,
        offset,
      });

      return NextResponse.json({ data, limit, offset });
    }

    // Admin/Developer logic
    const { searchParams } = new URL(request.url);
    const requestedBranchId = searchParams.get("branchId");
    const rawLimit = Number(searchParams.get("limit") ?? "100");
    const rawOffset = Number(searchParams.get("offset") ?? "0");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 500)
      : 100;
    const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;

    const data = await db.query.sales.findMany({
      where: requestedBranchId
        ? eq(sales.branchId, Number(requestedBranchId))
        : undefined,
      orderBy: (sales, { desc }) => [desc(sales.createdAt)],
      limit,
      offset,
    });

    return NextResponse.json({ data, limit, offset });
  } catch (error) {
    console.error("[REST_API_SALES_GET]", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
