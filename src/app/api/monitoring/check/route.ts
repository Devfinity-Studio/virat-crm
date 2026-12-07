import { NextResponse } from "next/server";

/**
 * GPS disconnect monitoring is handled without Neon DB polling via Dual-Layer
 * 15-minute Upstash Redis TTL (`user:loc:${userId}`) and Android WorkManager/AlarmManager.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (
    process.env.CRON_SECRET &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return new Response("Unauthorized", { status: 401 });
  }

  return NextResponse.json({
    checked: true,
    mode: "redis_ttl_lazy_guard",
    disconnectedCount: 0,
  });
}
