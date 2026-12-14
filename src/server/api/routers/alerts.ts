import { z } from "zod";
import { createTRPCRouter, featureProtectedProcedure } from "@/server/api/trpc";
import { sendNotificationToUser } from "@/server/lib/push";
import { users } from "@/server/db/schema";
import { eq } from "drizzle-orm";

export const alertsRouter = createTRPCRouter({
  reportLockout: featureProtectedProcedure("workforce")
    .input(z.void())
    .mutation(async ({ ctx }) => {
      const user = ctx.dbUser;
      if (user.role === "Admin") return { success: true };

      const message = `${user.firstName} ${user.lastName} has been locked out due to location tracking failure for more than 10 minutes.`;

      // Find Admins
      const admins = await ctx.db.query.users.findMany({
        where: eq(users.role, "Admin"),
        columns: { id: true },
      });

      const notifyPromises = admins.map((admin) =>
        sendNotificationToUser(admin.id, {
          title: "Employee Location Lockout",
          body: message,
        }),
      );

      // Find Managers if applicable
      const { userManagers } = require("@/server/db/schema/users");
      const teamMappings = await ctx.db.query.userManagers.findMany({
        where: eq(userManagers.userId, user.id),
      });

      for (const mapping of teamMappings) {
        notifyPromises.push(
          sendNotificationToUser(mapping.managerId, {
            title: "Team Member Location Lockout",
            body: message,
          }),
        );
      }

      await Promise.all(notifyPromises);

      return { success: true };
    }),
});
