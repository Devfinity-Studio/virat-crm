import { notifications, users, inventory } from "@/server/db/schema";
import { eq, and, or } from "drizzle-orm";
import { sendNotificationToUser } from "./push";
import { invalidateUnreadSummaryCache } from "./config-cache";
import { type db } from "@/server/db";

type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function checkAndNotifyLowStock(
  tx: TransactionClient,
  branchId: number,
  productId: number,
) {
  try {
    // 1. Fetch inventory record with product and branch associations
    const stock = await tx.query.inventory.findFirst({
      where: and(
        eq(inventory.productId, productId),
        eq(inventory.branchId, branchId),
      ),
      with: {
        product: true,
        branch: true,
      },
    });

    if (!stock?.product || !stock?.branch) {
      return;
    }

    // 2. Check if quantity is below or equal to product's minThreshold
    const threshold = stock.product.minThreshold ?? 10;

    if (stock.quantity <= threshold) {
      const title = "⚠️ Low Stock Alert";
      const message = `Stock level for "${stock.product.name}" at branch "${stock.branch.name}" has fallen to ${stock.quantity} (Threshold: ${threshold}).`;

      // 3. Find recipients (id only): Branch Managers, Admins, Developers
      const recipients = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          or(
            eq(users.role, "Admin"),
            eq(users.role, "Developer"),
            and(eq(users.role, "Manager"), eq(users.branchId, branchId)),
          ),
        );

      if (recipients.length === 0) return;

      // 4. Batch insert notifications
      await tx.insert(notifications).values(
        recipients.map((recipient) => ({
          userId: recipient.id,
          title,
          message,
        })),
      );

      // 5. Invalidate unread cache & dispatch web push concurrently
      void invalidateUnreadSummaryCache(recipients.map((r) => r.id));
      void Promise.allSettled(
        recipients.map((recipient) =>
          sendNotificationToUser(recipient.id, {
            title,
            body: message,
            url: "/inventory",
          }),
        ),
      );
    }
  } catch (error) {
    console.error("Error in checkAndNotifyLowStock:", error);
  }
}
