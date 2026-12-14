import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type StoreMap = Map<string, unknown>;
type ListMap = Map<string, string[]>;
type SetMap = Map<string, Set<string>>;

const kvStore: StoreMap = new Map();
const listStore: ListMap = new Map();
const setStore: SetMap = new Map();

function createPipeline() {
  const ops: Array<() => unknown> = [];
  const p = {
    set(key: string, val: unknown) {
      ops.push(() => {
        kvStore.set(key, val);
        return "OK";
      });
      return p;
    },
    del(key: string) {
      ops.push(() => {
        kvStore.delete(key);
        listStore.delete(key);
        return 1;
      });
      return p;
    },
    rpush(key: string, ...items: string[]) {
      ops.push(() => {
        const arr = listStore.get(key) ?? [];
        arr.push(...items);
        listStore.set(key, arr);
        return arr.length;
      });
      return p;
    },
    expire(_key: string, _ttl: number) {
      ops.push(() => 1);
      return p;
    },
    sadd(key: string, ...members: string[]) {
      ops.push(() => {
        const s = setStore.get(key) ?? new Set<string>();
        for (const m of members) s.add(m);
        setStore.set(key, s);
        return members.length;
      });
      return p;
    },
    srem(key: string, ...members: string[]) {
      ops.push(() => {
        const s = setStore.get(key);
        if (s) for (const m of members) s.delete(m);
        return members.length;
      });
      return p;
    },
    ltrim(key: string, start: number, stop: number) {
      ops.push(() => {
        const arr = listStore.get(key) ?? [];
        const end = stop < 0 ? arr.length + stop + 1 : stop + 1;
        listStore.set(key, arr.slice(start, end));
        return "OK";
      });
      return p;
    },
    llen(key: string) {
      ops.push(() => (listStore.get(key) ?? []).length);
      return p;
    },
    async exec() {
      return ops.map((fn) => fn());
    },
  };
  return p;
}

const mockRedis = {
  async get<T>(key: string): Promise<T | null> {
    return (kvStore.get(key) as T | undefined) ?? null;
  },
  async smembers<T extends string[]>(key: string): Promise<T> {
    return Array.from(setStore.get(key) ?? []) as T;
  },
  async mget<T extends unknown[]>(...keys: string[]): Promise<T> {
    return keys.map((k) => kvStore.get(k) ?? null) as T;
  },
  async llen(key: string): Promise<number> {
    return (listStore.get(key) ?? []).length;
  },
  async lrange<T>(key: string, start: number, stop: number): Promise<T[]> {
    const arr = listStore.get(key) ?? [];
    return arr.slice(start, stop + 1) as unknown as T[];
  },
  async srem(key: string, ...members: string[]): Promise<number> {
    const s = setStore.get(key);
    if (s) for (const m of members) s.delete(m);
    return members.length;
  },
  pipeline: createPipeline,
};

const insertedRows: Array<Record<string, unknown>> = [];
let validUserIds = ["user-a", "user-b"];

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    get = mockRedis.get;
    smembers = mockRedis.smembers;
    mget = mockRedis.mget;
    llen = mockRedis.llen;
    lrange = mockRedis.lrange;
    srem = mockRedis.srem;
    pipeline = mockRedis.pipeline;
  },
}));

vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://mock.upstash.io");
vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "mock-token");

vi.mock("@/server/lib/auth", () => ({
  getSession: vi.fn(async () => ({
    userId: "user-a",
    role: "Employee",
    firstName: "Alice",
    lastName: "Field",
    employeeCode: "EMP01",
    email: "alice@example.com",
    branchId: 1,
  })),
  getSessionFromHeaders: vi.fn(async () => null),
}));

vi.mock("@/server/db", () => {
  const mockTx = {
    insert: () => ({
      values: (rows: unknown) => {
        if (
          Array.isArray(rows) &&
          rows.some((r) => r && typeof r === "object" && "latitude" in r)
        ) {
          insertedRows.push(...(rows as Array<Record<string, unknown>>));
        }
        return {
          onConflictDoUpdate: async () => undefined,
        };
      },
    }),
    update: () => ({
      set: () => ({
        where: async () => undefined,
      }),
    }),
  };

  return {
    db: {
      select: () => ({
        from: () => ({
          where: async () => validUserIds.map((id) => ({ id })),
        }),
      }),
      query: {
        users: {
          findFirst: async () => ({
            id: "user-a",
            firstName: "Alice",
            lastName: "Field",
            employeeCode: "EMP01",
            email: "alice@example.com",
            role: "Employee",
          }),
        },
      },
      transaction: async (fn: (tx: typeof mockTx) => Promise<void>) => {
        await fn(mockTx);
      },
    },
  };
});

describe("Phase 61: Zero-Neon Telemetry & Global Batch-Sync Drain", () => {
  beforeEach(() => {
    kvStore.clear();
    listStore.clear();
    setStore.clear();
    insertedRows.length = 0;
    validUserIds = ["user-a", "user-b"];
  });

  it("telemetry & stage routes contain ZERO Drizzle/Neon imports", () => {
    const files = [
      "src/app/api/telemetry/ping/route.ts",
      "src/app/api/telemetry/live/route.ts",
      "src/app/api/location/stage/route.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toMatch(/drizzle-orm|@\/server\/db|postgres/);
    }
  });

  it("POST /api/telemetry/ping writes user:loc with metadata and aligned nextSyncAt", async () => {
    const { POST } = await import("@/app/api/telemetry/ping/route");
    const req = new NextRequest("http://localhost/api/telemetry/ping", {
      method: "POST",
      body: JSON.stringify({ lat: 28.6139, lng: 77.209, accuracy: 8 }),
    });
    const res = await POST(req);
    const json = (await res.json()) as { ok: boolean; serverTime: number; nextSyncAt: number };

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.nextSyncAt).toBeGreaterThan(json.serverTime);
    expect(kvStore.has("user:loc:user-a")).toBe(true);
    expect(setStore.get("active:field_users")?.has("user-a")).toBe(true);
  });

  it("GET /api/telemetry/live reads from Redis and lazily prunes expired members", async () => {
    kvStore.set("user:loc:user-a", {
      userId: "user-a",
      firstName: "Alice",
      lastName: "Field",
      employeeCode: "EMP01",
      email: "alice@example.com",
      profilePhoto: null,
      role: "Employee",
      branchId: "1",
      lat: 28.61,
      lng: 77.2,
      accuracy: 10,
      heading: null,
      speed: null,
      timestamp: Date.now(),
    });
    setStore.set("active:field_users", new Set(["user-a", "expired-user"]));

    const authMod = await import("@/server/lib/auth");
    vi.mocked(authMod.getSession).mockResolvedValueOnce({
      userId: "admin-1",
      role: "Admin",
      expires: Date.now() + 60_000,
    });

    const { GET } = await import("@/app/api/telemetry/live/route");
    const res = await GET(new NextRequest("http://localhost/api/telemetry/live"));
    const json = (await res.json()) as { team: Array<{ id: string }>; count: number };

    expect(res.status).toBe(200);
    expect(json.count).toBe(1);
    expect(json.team[0]?.id).toBe("user-a");
    expect(setStore.get("active:field_users")?.has("expired-user")).toBe(false);
  });

  it("POST /api/location/stage buffers overflow into sync:staging + active:staged_users and batch-sync globally drains all staged users", async () => {
    const { POST: stagePost } = await import("@/app/api/location/stage/route");
    const { POST: batchPost } = await import("@/app/api/location/batch-sync/route");

    const t1 = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(); // 3h ago (allowed!)
    const t2 = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const t3 = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();

    // Stage 3 points for user-a
    const stageRes = await stagePost(
      new NextRequest("http://localhost/api/location/stage", {
        method: "POST",
        body: JSON.stringify({
          locations: [
            { latitude: 28.6, longitude: 77.2, recordedAt: t1 },
            { latitude: 28.61, longitude: 77.21, recordedAt: t2 },
            { latitude: 28.62, longitude: 77.22, recordedAt: t3 },
          ],
        }),
      }),
    );
    expect(stageRes.status).toBe(200);
    expect(setStore.get("active:staged_users")?.has("user-a")).toBe(true);

    // Simulate orphaned mid-window user-b staged points left in Redis
    listStore.set("sync:staging:user-b", [
      JSON.stringify({ latitude: 19.07, longitude: 72.87, recordedAt: t1 }),
      JSON.stringify({ latitude: 19.08, longitude: 72.88, recordedAt: t2 }),
    ]);
    setStore.get("active:staged_users")?.add("user-b");

    // Trigger global batch-sync as user-a with 2 incoming points (1 duplicate of t3)
    const t4 = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const batchRes = await batchPost(
      new NextRequest("http://localhost/api/location/batch-sync", {
        method: "POST",
        body: JSON.stringify({
          syncTrigger: "global_window",
          locations: [
            { latitude: 28.62, longitude: 77.22, recordedAt: t3 },
            { latitude: 28.63, longitude: 77.23, recordedAt: t4 },
          ],
        }),
      }),
    );

    const batchJson = (await batchRes.json()) as {
      ok: boolean;
      inserted: number;
      stagedUsersDrained: number;
    };

    expect(batchRes.status).toBe(200);
    expect(batchJson.ok).toBe(true);
    expect(batchJson.inserted).toBe(6); // 3 user-a staged + 1 new user-a + 2 user-b orphaned
    expect(batchJson.stagedUsersDrained).toBe(2);
    expect(insertedRows).toHaveLength(6);
    expect(listStore.has("sync:staging:user-a")).toBe(false);
    expect(listStore.has("sync:staging:user-b")).toBe(false);
    expect(setStore.get("active:staged_users")?.size).toBe(0);
  });
});
