import { db } from "@/server/db";
import { users, notifications } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { sendNotificationToUser } from "./push";
import { invalidateUnreadSummaryCache } from "./config-cache";

export async function notifyAdmins(title: string, body: string) {
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "Admin"));

  if (admins.length === 0) return;

  await Promise.all([
    db.insert(notifications).values(
      admins.map((admin) => ({
        userId: admin.id,
        title,
        message: body,
      })),
    ),
    invalidateUnreadSummaryCache(admins.map((a) => a.id)),
    ...admins.map((admin) => sendNotificationToUser(admin.id, { title, body })),
  ]);
}
