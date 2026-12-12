import { NextRequest, NextResponse } from "next/server";
import { getSession, getSessionFromHeaders } from "@/server/lib/auth";
import { reverseGeocode } from "@/lib/geocoding";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  let session = await getSession();
  if (!session) {
    session = await getSessionFromHeaders(request.headers);
  }
  if (!session?.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const latParam = request.nextUrl.searchParams.get("lat");
  const lngParam = request.nextUrl.searchParams.get("lng");
  const lat = latParam !== null ? Number(latParam) : NaN;
  const lng = lngParam !== null ? Number(lngParam) : NaN;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json(
      { error: "Valid lat and lng query parameters are required" },
      { status: 400 },
    );
  }

  const address = await reverseGeocode(lat, lng);
  return NextResponse.json({ address, lat, lng });
}
