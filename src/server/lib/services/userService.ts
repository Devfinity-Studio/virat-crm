import bcrypt from "bcryptjs";
import { TRPCError } from "@trpc/server";
import { roles, userDocuments, userManagers, users } from "@/server/db/schema";
import { desc, eq, like, sql } from "drizzle-orm";

/**
 * Validates a candidate employee code against an existing list of codes (case-insensitive).
 */
export function checkEmployeeCodeConflict(
  candidateCode: string,
  existingCodes: string[],
): { hasConflict: boolean; conflictingCode?: string; message: string } {
  const trimmed = candidateCode.trim();
  if (!trimmed) {
    return { hasConflict: true, message: "Employee code cannot be empty" };
  }
  if (trimmed.length < 2) {
    return { hasConflict: true, message: "Employee code must be at least 2 characters long" };
  }

  const lowerCandidate = trimmed.toLowerCase();
  const matched = existingCodes.find(
    (code) => code && code.trim().toLowerCase() === lowerCandidate,
  );

  if (matched) {
    return {
      hasConflict: true,
      conflictingCode: matched,
      message: `Employee code "${trimmed}" conflicts with existing code "${matched}"`,
    };
  }

  return {
    hasConflict: false,
    message: `Employee code "${trimmed}" is available`,
  };
}

/**
 * Calculates the next employee code in a series given an array of existing codes.
 */
export function calculateNextEmployeeCode(
  series: string,
  existingCodes: string[],
): string {
  const trimmedSeries = series.trim();
  if (!trimmedSeries) return "EMP-0001";

  const match = trimmedSeries.match(/^(.*?)(\d+)$/);
  if (!match || !match[1] || !match[2]) {
    // If no trailing numbers, append 0001 as fallback
    return `${trimmedSeries}0001`;
  }

  const prefix = match[1];
  const startNumStr = match[2];
  const startNum = parseInt(startNumStr, 10);
  const padLength = startNumStr.length;

  if (existingCodes.length === 0) {
    return trimmedSeries;
  }

  let maxNum = startNum - 1;
  for (const code of existingCodes) {
    if (!code.startsWith(prefix)) continue;
    const numPart = code.slice(prefix.length);
    const parsed = parseInt(numPart, 10);
    if (!isNaN(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }

  const nextNum = maxNum + 1;
  return `${prefix}${nextNum.toString().padStart(padLength, "0")}`;
}

/**
 * Hashes a plaintext user password using bcrypt.
 */
export async function hashUserPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 10);
}

/**
 * Synchronizes manager relations for a given user in the M:N table.
 */
export async function syncUserManagers(
  db: any,
  userId: string,
  managerIds: string[],
): Promise<void> {
  // Delete existing associations
  await db.delete(userManagers).where(eq(userManagers.userId, userId));

  if (managerIds.length === 0) return;

  const uniqueManagerIds = Array.from(new Set(managerIds));
  await db.insert(userManagers).values(
    uniqueManagerIds.map((managerId) => ({
      userId,
      managerId,
    })),
  );
}

/**
 * Generates the standard onboarding welcome email HTML.
 */
export function generateWelcomeEmailHtml(params: {
  firstName: string;
  employeeCode: string;
  password: string;
}): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
      <h2 style="color: #2563eb;">Welcome to Virat CRM!</h2>
      <p>Hi ${params.firstName},</p>
      <p>Your account has been successfully created. Here are your credentials:</p>
      <div style="background: #f3f4f6; padding: 16px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Employee Code (E-Code):</strong> ${params.employeeCode}</p>
        <p style="margin: 4px 0;"><strong>Temporary Password:</strong> ${params.password}</p>
      </div>
      <p>Please log in and update your password immediately.</p>
    </div>
  `;
}

export interface ProvisionEmployeeParams {
  firstName: string;
  lastName: string;
  fatherName?: string | null;
  email: string;
  passwordHash: string;
  role: string;
  joiningRole?: string | null;
  joiningDate?: Date | null;
  dob?: Date | string | null;
  bloodGroup?: string | null;
  branchId: number;
  managerIds?: string[];
  employeeCode?: string | null;
  phone?: string | null;
  profilePhoto?: string | null;
  documents?: Array<{
    name: string;
    url: string;
    key: string;
    mimeType?: string;
    size?: number;
  }>;
  maxUsers: number;
}

/**
 * Provisions a new active employee login inside a DB transaction/client:
 * enforces license limit, email & E-Code uniqueness, auto-generates E-Code
 * when omitted, inserts into `users`, links managers, and saves documents.
 */
export async function provisionEmployeeUser(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dbOrTx: any,
  params: ProvisionEmployeeParams,
) {
  const activeUserCountResult = (await dbOrTx
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.isActive, true))) as Array<{ count: number }>;
  const activeUserCount = Number(activeUserCountResult[0]?.count ?? 0);
  if (activeUserCount >= params.maxUsers) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Maximum active user limit (${params.maxUsers}) has been reached. Contact System Developer to upgrade your license.`,
    });
  }

  const normalizedEmail = params.email.trim();
  const existingEmail = await dbOrTx.query.users.findFirst({
    where: sql`lower(${users.email}) = lower(${normalizedEmail})`,
    columns: { id: true },
  });
  if (existingEmail) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `User with email "${normalizedEmail}" already exists.`,
    });
  }

  let finalEmployeeCode = params.employeeCode?.trim() || "";
  if (finalEmployeeCode) {
    const existingCode = await dbOrTx.query.users.findFirst({
      where: sql`lower(${users.employeeCode}) = lower(${finalEmployeeCode})`,
      columns: { id: true, firstName: true, lastName: true },
    });
    if (existingCode) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Employee code "${finalEmployeeCode}" is already in use by ${existingCode.firstName} ${existingCode.lastName}. Please choose a different code.`,
      });
    }
  } else {
    const roleData = await dbOrTx.query.roles.findFirst({
      where: eq(roles.name, params.role),
    });
    const series = roleData?.codeSeries as string | undefined;
    if (series) {
      const latestUsers = (await dbOrTx.query.users.findMany({
        where: like(users.employeeCode, `${series}%`),
        orderBy: [desc(users.employeeCode)],
        limit: 100,
        columns: { employeeCode: true },
      })) as Array<{ employeeCode: string }>;

      let maxNum = 0;
      for (const u of latestUsers) {
        const numPart = u.employeeCode.replace(series, "");
        const parsed = parseInt(numPart, 10);
        if (!isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
      finalEmployeeCode = `${series}${(maxNum + 1).toString().padStart(4, "0")}`;
    } else {
      finalEmployeeCode = `EMP-${Math.floor(1000 + Math.random() * 9000)}`;
    }
  }

  const dobString =
    params.dob instanceof Date
      ? params.dob.toISOString().split("T")[0]
      : typeof params.dob === "string" && params.dob.trim().length > 0
        ? params.dob.split("T")[0]
        : undefined;

  const [newUser] = (await dbOrTx
    .insert(users)
    .values({
      firstName: params.firstName.trim(),
      lastName: params.lastName.trim(),
      fatherName: params.fatherName?.trim() || null,
      email: normalizedEmail,
      password: params.passwordHash,
      role: params.role,
      joiningRole: params.joiningRole ?? params.role,
      joiningDate: params.joiningDate ?? new Date(),
      ...(dobString ? { dob: dobString } : {}),
      bloodGroup: params.bloodGroup ?? "O+",
      branchId: params.branchId,
      phone: params.phone?.trim() || null,
      profilePhoto: params.profilePhoto ?? null,
      employeeCode: finalEmployeeCode,
      isActive: true,
    })
    .returning()) as Array<typeof users.$inferSelect>;

  if (!newUser) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to create user record",
    });
  }

  if (params.managerIds && params.managerIds.length > 0) {
    await syncUserManagers(dbOrTx, newUser.id, params.managerIds);
  }

  if (params.documents && params.documents.length > 0) {
    await dbOrTx.insert(userDocuments).values(
      params.documents.map((doc) => ({
        userId: newUser.id,
        name: doc.name,
        url: doc.url,
        key: doc.key,
        mimeType: doc.mimeType,
        size: doc.size,
      })),
    );
  }

  return { newUser, finalEmployeeCode };
}
