import { type NextRequest, NextResponse } from "next/server";
import { decrypt, type SessionPayload } from "@/server/lib/auth";
import { verifyFieldGpsSession } from "@/lib/redis";

// Routes that are accessible without an active authenticated session
const publicPaths = [
  "/login",
  "/signup",
  "/privacy-policy",
  "/terms-of-service",
  "/cookie-policy",
  "/data-deletion",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/token",
  "/api/trpc",
  "/api/rest",
  "/api/health",
  "/api/app-version",
  "/api/telemetry",
  "/api/location/stage",
  "/api/location/batch-sync",
  "/api/location/emergency-revoke",
];

// Routes explicitly excluded from Layer B GPS_TIMEOUT_LOGOUT Redis checks
const gpsCheckExcludedPrefixes = [
  "/login",
  "/signup",
  "/privacy-policy",
  "/terms-of-service",
  "/cookie-policy",
  "/data-deletion",
  "/api/auth/",
  "/api/telemetry/",
  "/api/health",
  "/api/app-version",
  "/api/location/stage",
  "/api/location/batch-sync",
  "/api/location/emergency-revoke",
  "/api/cron/",
];

function isGpsCheckExcluded(path: string): boolean {
  return gpsCheckExcludedPrefixes.some((prefix) => path.startsWith(prefix));
}

async function enforceLayerBGpsTimeout(
  payload: SessionPayload,
  path: string,
  request: NextRequest,
  isApiRoute: boolean,
): Promise<NextResponse | null> {
  if (isGpsCheckExcluded(path)) {
    return null;
  }

  try {
    const check = await verifyFieldGpsSession(
      payload.userId,
      payload.role,
      1500,
    );

    if (!check.ok && check.reason === "expired") {
      if (isApiRoute) {
        return NextResponse.json(
          {
            error:
              "Session expired: Location services were turned off for more than 15 minutes",
            code: "GPS_TIMEOUT_LOGOUT",
          },
          { status: 401 },
        );
      }

      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("reason", "GPS_TIMEOUT_LOGOUT");
      const res = NextResponse.redirect(loginUrl);
      res.cookies.set("session", "", {
        path: "/",
        sameSite: "lax",
        expires: new Date(0),
      });
      return res;
    }
  } catch (err) {
    // Fail open on transient Upstash network blips or 1500ms timeout
    console.warn("[Middleware] Layer B Redis check failed open:", err);
  }

  return null;
}

export async function middleware(request: NextRequest) {
  const { nextUrl } = request;
  const path = nextUrl.pathname;
  const isApiRoute = path.startsWith("/api/");

  const authHeader = request.headers.get("authorization");
  const sessionCookie = request.cookies.get("session")?.value;

  // For API routes (e.g. /api/trpc, /api/rest) that handle their own auth,
  // still run Layer B GPS timeout guard BEFORE Neon wakes if a valid token is attached.
  const isPublicPath = publicPaths.some((p) => path.startsWith(p));
  if (isPublicPath) {
    if (isApiRoute && !isGpsCheckExcluded(path)) {
      const rawToken = authHeader?.startsWith("Bearer ")
        ? authHeader.substring(7)
        : sessionCookie;
      if (rawToken) {
        try {
          const payload = await decrypt(rawToken);
          const blocked = await enforceLayerBGpsTimeout(
            payload,
            path,
            request,
            true,
          );
          if (blocked) return blocked;
        } catch {
          // Invalid token handled by downstream route
        }
      }
    }
    return NextResponse.next();
  }

  // Protected routes: Bearer header first
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    try {
      const payload = await decrypt(token);
      const blocked = await enforceLayerBGpsTimeout(
        payload,
        path,
        request,
        isApiRoute,
      );
      if (blocked) return blocked;
      return NextResponse.next();
    } catch {
      if (isApiRoute) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  // Session cookie
  if (!sessionCookie) {
    if (isApiRoute) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  try {
    const payload = await decrypt(sessionCookie);
    const blocked = await enforceLayerBGpsTimeout(
      payload,
      path,
      request,
      isApiRoute,
    );
    if (blocked) return blocked;

    return NextResponse.next();
  } catch {
    if (isApiRoute) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public assets
     */
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
