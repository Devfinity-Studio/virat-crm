import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: "postgresql://localhost:5432/test",
    NODE_ENV: "test",
    AUTH_SECRET: "test-secret",
    R2_ACCOUNT_ID: "test-r2-account",
    R2_ACCESS_KEY_ID: "test-r2-key",
    R2_SECRET_ACCESS_KEY: "test-r2-secret",
    R2_BUCKET_NAME: "virat-test-bucket",
    VAPID_PRIVATE_KEY: "test-vapid-priv",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: "test-vapid-pub",
  },
}));

vi.mock("@/server/db", () => ({
  db: {},
}));

vi.mock("@/server/lib/push", () => ({
  sendPushNotification: vi.fn(),
  sendPushNotificationToUsers: vi.fn(),
}));

import { appRouter } from "@/server/api/root";

type Row = Record<string, unknown>;

const userRows: Row[] = [];
const signupRequestRows: Row[] = [];
const userManagerRows: Row[] = [];
const userDocRows: Row[] = [];

vi.mock("@aws-sdk/client-s3", () => ({
  PutObjectCommand: class PutObjectCommand {
    constructor(public input: unknown) {}
  },
  GetObjectCommand: class GetObjectCommand {
    constructor(public input: unknown) {}
  },
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(async (_client: unknown, cmd: { input?: { Key?: string } }) => {
    return `https://r2.example.com/${cmd.input?.Key ?? "file"}?sig=test`;
  }),
}));

vi.mock("@/server/lib/r2", () => ({
  r2Client: {},
  BUCKET_NAME: "virat-test-bucket",
}));

vi.mock("@/server/lib/monitoring", () => ({
  notifyAdmins: vi.fn(async () => undefined),
}));

vi.mock("@/server/lib/audit-logger", () => ({
  logSystemEvent: vi.fn(async () => undefined),
}));

vi.mock("@/server/lib/communication", () => ({
  sendEmailAlert: vi.fn(async () => true),
  sendSMSAlert: vi.fn(async () => true),
  buildOnboardingSmsMessage: vi.fn(() => "Mock SMS"),
}));

function buildMockDb() {
  const tx = {
    select: () => ({
      from: () => ({
        where: async () => [{ count: userRows.length }],
      }),
    }),
    insert: (table: { [key: symbol]: string }) => {
      const symbolName = String(Object.values(table).find((v) => typeof v === "string") ?? "");
      return {
        values: (vals: Row | Row[]) => {
          const list = Array.isArray(vals) ? vals : [vals];
          const inserted = list.map((item, idx) => ({
            id:
              (item.id as string | undefined) ??
              `00000000-0000-4000-8000-${String(userRows.length + signupRequestRows.length + idx + 1).padStart(12, "0")}`,
            ...item,
          }));
          if ("passwordHash" in (list[0] ?? {})) {
            signupRequestRows.push(...inserted);
          } else if ("employeeCode" in (list[0] ?? {})) {
            userRows.push(...inserted);
          } else if ("managerId" in (list[0] ?? {})) {
            userManagerRows.push(...inserted);
          } else if ("key" in (list[0] ?? {})) {
            userDocRows.push(...inserted);
          } else {
            void symbolName;
          }
          return {
            returning: async () => inserted,
          };
        },
      };
    },
    delete: () => ({
      where: async () => undefined,
    }),
    update: () => ({
      set: (patch: Row) => ({
        where: () => ({
          returning: async () => {
            const target = signupRequestRows.find((r) => r.status === "Pending");
            if (!target) return [];
            Object.assign(target, patch);
            return [target];
          },
        }),
      }),
    }),
    query: {
      users: {
        findFirst: async () => undefined,
        findMany: async () => [],
      },
      roles: {
        findFirst: async () => ({ name: "Employee", codeSeries: "EMP-" }),
      },
      signupRequests: {
        findFirst: async () => undefined,
      },
    },
  };

  return {
    ...tx,
    transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx),
  };
}

const VALID_DOCS = [
  { name: "10th marksheet", url: "https://r2.example.com/1", key: "signup-pending/1.pdf" },
  { name: "12th marksheet", url: "https://r2.example.com/2", key: "signup-pending/2.pdf" },
  { name: "character certificate", url: "https://r2.example.com/3", key: "signup-pending/3.pdf" },
  { name: "stamp papers", url: "https://r2.example.com/4", key: "signup-pending/4.pdf" },
  { name: "requirement form", url: "https://r2.example.com/5", key: "signup-pending/5.pdf" },
];

describe("Phase 62: Employee Self-Signup & Admin Approval Workflow", () => {
  beforeEach(() => {
    userRows.length = 0;
    signupRequestRows.length = 0;
    userManagerRows.length = 0;
    userDocRows.length = 0;
  });

  function createCaller(role?: string) {
    return appRouter.createCaller({
      db: buildMockDb() as never,
      session: role ? { userId: "admin-1", role, expires: Date.now() + 60_000 } : null,
      dbUser: role
        ? ({
            id: "00000000-0000-4000-8000-000000000999",
            firstName: "Admin",
            lastName: "User",
            email: "admin@virat.com",
            role,
            isActive: true,
          } as never)
        : null,
      settings: {
        id: "global",
        maxUsers: 50,
        isSystemLocked: false,
        isReadOnly: false,
        disabledFeaturesGlobal: [],
        forceUpdateEnabled: false,
        minAppVersionCode: 1,
        latestAppVersionCode: 10,
        minAppVersionName: "1.1.0",
        latestAppVersionName: "1.1.6",
        updatedAt: new Date(),
      },
      headers: new Headers(),
    });
  }

  it("blocks public signup when Developer role is requested or required 5 documents are missing", async () => {
    const publicCaller = createCaller();

    await expect(
      publicCaller.users.signup({
        firstName: "Ravi",
        lastName: "Sharma",
        email: "ravi@example.com",
        password: "secret123",
        bloodGroup: "O+",
        role: "Developer",
        branchId: 1,
        documents: VALID_DOCS,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      publicCaller.users.signup({
        firstName: "Ravi",
        lastName: "Sharma",
        email: "ravi@example.com",
        password: "secret123",
        bloodGroup: "O+",
        role: "Employee",
        branchId: 1,
        documents: VALID_DOCS.slice(0, 3),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    expect(userRows).toHaveLength(0);
    expect(signupRequestRows).toHaveLength(0);
  });

  it("stores valid signup strictly in signupRequests (Pending) without creating an active user login", async () => {
    const publicCaller = createCaller();
    const res = await publicCaller.users.signup({
      firstName: "Ravi",
      lastName: "Sharma",
      fatherName: "Mohan Sharma",
      email: "ravi@example.com",
      password: "secret123",
      bloodGroup: "B+",
      role: "Employee",
      branchId: 1,
      managerIds: ["00000000-0000-4000-8000-000000000111"],
      documents: VALID_DOCS,
    });

    expect(res.success).toBe(true);
    expect(res.pendingApproval).toBe(true);
    expect(userRows).toHaveLength(0);
    expect(signupRequestRows).toHaveLength(1);
    expect(signupRequestRows[0]?.status).toBe("Pending");
    expect(signupRequestRows[0]?.passwordHash).not.toBe("secret123");
  });

  it("approves pending signup atomically, creates active user + managers + docs, and prevents double approval", async () => {
    const publicCaller = createCaller();
    await publicCaller.users.signup({
      firstName: "Ravi",
      lastName: "Sharma",
      email: "ravi@example.com",
      password: "secret123",
      bloodGroup: "B+",
      role: "Employee",
      branchId: 1,
      managerIds: ["00000000-0000-4000-8000-000000000111"],
      documents: VALID_DOCS,
    });

    const reqId = String(signupRequestRows[0]?.id);
    const adminCaller = createCaller("Admin");

    const approved = await adminCaller.users.approveSignupRequest({
      requestId: reqId,
    });

    expect(approved.success).toBe(true);
    expect(approved.employeeCode).toMatch(/^EMP-/);
    expect(userRows).toHaveLength(1);
    expect(userManagerRows).toHaveLength(1);
    expect(userDocRows).toHaveLength(5);
    expect(signupRequestRows[0]?.status).toBe("Approved");

    // Second concurrent approval attempt must fail cleanly
    await expect(
      adminCaller.users.approveSignupRequest({ requestId: reqId }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejects pending signup without creating any user login", async () => {
    const publicCaller = createCaller();
    await publicCaller.users.signup({
      firstName: "Neha",
      lastName: "Verma",
      email: "neha@example.com",
      password: "secret123",
      bloodGroup: "A+",
      role: "Employee",
      branchId: 1,
      documents: VALID_DOCS,
    });

    const reqId = String(signupRequestRows[0]?.id);
    const adminCaller = createCaller("Admin");

    const res = await adminCaller.users.rejectSignupRequest({
      requestId: reqId,
      reason: "Incomplete ID scan",
    });

    expect(res.success).toBe(true);
    expect(userRows).toHaveLength(0);
    expect(signupRequestRows[0]?.status).toBe("Rejected");
  });

  it("enforces MIME allowlist and signup-pending prefix on getPublicSignupUploadUrl", async () => {
    const publicCaller = createCaller();

    const okRes = await publicCaller.storage.getPublicSignupUploadUrl({
      fileName: "marksheet.pdf",
      fileType: "application/pdf",
      fileSize: 500_000,
    });
    expect(okRes.key).toMatch(/^signup-pending\//);

    await expect(
      publicCaller.storage.getPublicSignupUploadUrl({
        fileName: "payload.exe",
        fileType: "application/x-msdownload" as never,
      }),
    ).rejects.toThrow();
  });
});
