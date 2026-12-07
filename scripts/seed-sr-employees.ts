import "dotenv/config";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { users, userManagers } from "@/server/db/schema";
import { parseSrEmployeesFromWorkbook } from "@/server/lib/services/srEmployeeParser";

async function main() {
  const filePath =
    process.argv[2] ??
    "E:/work/virat-crm/data/3. SB-LB Sep26  GANDHI NAGAR Rough.xlsx";
  const branchId = Number(process.argv[3] ?? 2);
  const commonPassword = process.argv[4] ?? "EMP001";

  const { employees, skippedBlankECodeCount } =
    await parseSrEmployeesFromWorkbook(filePath);
  const passwordHash = await bcrypt.hash(commonPassword, 10);

  let created = 0;
  let skippedExisting = 0;
  let managersLinked = 0;

  const existingUsers = await db.query.users.findMany({
    columns: { id: true, employeeCode: true },
  });
  const idByCode = new Map<string, string>();
  for (const u of existingUsers) {
    if (u.employeeCode) {
      idByCode.set(u.employeeCode.trim().toLowerCase(), u.id);
    }
  }

  for (const emp of employees) {
    const key = emp.employeeCode.trim().toLowerCase();
    if (idByCode.has(key)) {
      skippedExisting++;
      continue;
    }

    const placeholderEmail = `emp-${emp.employeeCode.toLowerCase()}@viratbio.local`;
    const [inserted] = await db
      .insert(users)
      .values({
        firstName: emp.firstName,
        lastName: emp.lastName,
        email: placeholderEmail,
        employeeCode: emp.employeeCode,
        password: passwordHash,
        role: emp.role,
        joiningRole: emp.joiningRole,
        joiningDate: emp.joiningDate,
        branchId,
        isActive: true,
      })
      .onConflictDoNothing()
      .returning({ id: users.id, employeeCode: users.employeeCode });

    if (inserted?.id) {
      idByCode.set(key, inserted.id);
      created++;
    } else {
      const found = await db.query.users.findFirst({
        where: sql`lower(${users.employeeCode}) = ${key}`,
        columns: { id: true },
      });
      if (found) idByCode.set(key, found.id);
      skippedExisting++;
    }
  }

  for (const emp of employees) {
    if (!emp.managerEmployeeCode) continue;
    const userId = idByCode.get(emp.employeeCode.trim().toLowerCase());
    const managerId = idByCode.get(emp.managerEmployeeCode.trim().toLowerCase());
    if (!userId || !managerId || userId === managerId) continue;

    const existingLink = await db.query.userManagers.findFirst({
      where: and(
        eq(userManagers.userId, userId),
        eq(userManagers.managerId, managerId),
      ),
    });

    if (!existingLink) {
      await db.insert(userManagers).values({ userId, managerId });
      managersLinked++;
    }
  }

  console.log({
    parsed: employees.length,
    skippedBlankECodeCount,
    created,
    skippedExisting,
    managersLinked,
  });
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
