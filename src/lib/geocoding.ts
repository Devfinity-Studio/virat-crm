import { getRedisClient } from "@/lib/redis";

const MEMORY_GEO_CACHE = new Map<string, string>();
const GEO_TTL_SECONDS = 7 * 24 * 60 * 60;

export function formatIstSlab(recordedAt: Date | string): {
  dateIst: string;
  timeIst: string;
  slab: string;
} {
  const d = recordedAt instanceof Date ? recordedAt : new Date(recordedAt);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hourRaw = Number(get("hour"));
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = get("minute");

  const dateIst = `${year}-${month}-${day}`;
  const timeIst = `${String(hour).padStart(2, "0")}:${minute}`;

  let slab = "21:00-24:00";
  if (hour < 10) slab = "00:00-10:00";
  else if (hour < 14) slab = "10:00-14:00";
  else if (hour < 18) slab = "14:00-18:00";
  else if (hour < 21) slab = "18:00-21:00";

  return { dateIst, timeIst, slab };
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const fallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fallback;

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const mem = MEMORY_GEO_CACHE.get(cacheKey);
  if (mem) return mem;

  const redis = getRedisClient();
  const redisKey = `geo:${cacheKey}`;
  if (redis) {
    try {
      const cached = await redis.get<string>(redisKey);
      if (cached) {
        MEMORY_GEO_CACHE.set(cacheKey, cached);
        return cached;
      }
    } catch {
      // ignore redis read failure
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=16&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "ViratCRM/1.0 (field-telemetry)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(2500),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
      const a = json.address ?? {};
      const parts = [
        a.road ?? a.neighbourhood ?? a.suburb,
        a.village ?? a.town ?? a.city ?? a.county,
        a.state,
      ].filter(Boolean);
      const written =
        parts.length > 0
          ? parts.join(", ")
          : (json.display_name?.split(",").slice(0, 3).join(",").trim() ?? fallback);

      MEMORY_GEO_CACHE.set(cacheKey, written);
      if (redis) {
        await redis.set(redisKey, written, { ex: GEO_TTL_SECONDS }).catch(() => null);
      }
      return written;
    }
  } catch {
    // Fallback gracefully on network/timeout error
  }

  return fallback;
}
