import { NextRequest, NextResponse } from "next/server";
import { getSession, getSessionFromHeaders } from "@/server/lib/auth";
import { readLiveTelemetryFromRedis } from "@/lib/redis";

export const dynamic = "force-dynamic";

const ALLOWED_LIVE_ROLES = new Set(["Admin", "Developer", "Manager"]);

export async function GET(request: NextRequest) {
  try {
    let session = await getSession();
    if (!session) {
      session = await getSessionFromHeaders(request.headers);
    }

    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.role && !ALLOWED_LIVE_ROLES.has(session.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { team, serverTime } = await readLiveTelemetryFromRedis();
    const summary = request.nextUrl.searchParams.get("summary");

    if (summary === "count") {
      return NextResponse.json({
        count: team.length,
        serverTime,
      });
    }

    return NextResponse.json({
      team,
      count: team.length,
      serverTime,
    });
  } catch (error) {
    console.error("[Telemetry Live] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
