import { describe, it, expect } from "vitest";
import { formatIstSlab } from "@/lib/geocoding";

describe("formatIstSlab", () => {
  it("maps UTC timestamps into accurate IST date, HH:mm time, and interval slabs", () => {
    // 03:00 UTC = 08:30 IST -> 00:00-10:00
    const morning = formatIstSlab(new Date("2026-12-12T03:00:00.000Z"));
    expect(morning.dateIst).toBe("2026-12-12");
    expect(morning.timeIst).toBe("08:30");
    expect(morning.slab).toBe("00:00-10:00");

    // 06:15 UTC = 11:45 IST -> 10:00-14:00
    const midday = formatIstSlab(new Date("2026-12-12T06:15:00.000Z"));
    expect(midday.timeIst).toBe("11:45");
    expect(midday.slab).toBe("10:00-14:00");

    // 10:00 UTC = 15:30 IST -> 14:00-18:00
    const afternoon = formatIstSlab(new Date("2026-12-12T10:00:00.000Z"));
    expect(afternoon.timeIst).toBe("15:30");
    expect(afternoon.slab).toBe("14:00-18:00");

    // 14:00 UTC = 19:30 IST -> 18:00-21:00
    const evening = formatIstSlab(new Date("2026-12-12T14:00:00.000Z"));
    expect(evening.timeIst).toBe("19:30");
    expect(evening.slab).toBe("18:00-21:00");
  });
});
