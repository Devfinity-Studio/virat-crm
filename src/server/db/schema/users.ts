import {
  pgTableCreator,
  varchar,
  uuid,
  boolean,
  integer,
  timestamp,
  date,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { branches } from "./branches";
import { roles } from "./roles";
import { relations, sql } from "drizzle-orm";

export const createTable = pgTableCreator((name) => `virat-crm_${name}`);

export const users = createTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 256 }).notNull().unique(),
  employeeCode: varchar("employee_code", { length: 256 }).notNull().unique(),
  password: varchar("password", { length: 256 }), // Nullable for existing users migration
  firstName: varchar("first_name", { length: 256 }).notNull(),
  lastName: varchar("last_name", { length: 256 }).notNull(),
  fatherName: varchar("father_name", { length: 256 }),
  profilePhoto: varchar("profile_photo", { length: 512 }),
  joiningDate: timestamp("joining_date", { withTimezone: true }).defaultNow(),
  dob: date("dob"),
  bloodGroup: varchar("blood_group", { length: 8 }),
  joiningRole: varchar("joining_role", { length: 64 }),
  promotionDate: timestamp("promotion_date", { withTimezone: true }),
  role: varchar("role", { length: 64 })
    .default("Employee")
    .notNull()
    .references(() => roles.name),
  branchId: integer("branch_id").references(() => branches.id),
  isActive: boolean("is_active").default(true).notNull(),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
  lastLat: varchar("last_lat", { length: 32 }),
  lastLng: varchar("last_lng", { length: 32 }),
  connectivityStatus: varchar("connectivity_status", { length: 32 }),
  phone: varchar("phone", { length: 32 }),
  failedLoginAttempts: integer("failed_login_attempts").default(0).notNull(),
  accountLockedUntil: timestamp("account_locked_until", { withTimezone: true }),
  lockoutReason: varchar("lockout_reason", { length: 256 }),
  emailNotifications: boolean("email_notifications").default(true).notNull(),
  smsNotifications: boolean("sms_notifications").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).$onUpdate(
    () => new Date(),
  ),
}, (table) => [
  index("user_branch_id_idx").on(table.branchId),
  index("user_role_idx").on(table.role),
  index("user_lower_email_idx").on(sql`lower(${table.email})`),
  index("user_lower_employee_code_idx").on(sql`lower(${table.employeeCode})`),
]);

export const userManagers = createTable(
  "user_managers",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    managerId: uuid("manager_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.managerId] }),
    managerIdx: index("user_managers_manager_id_idx").on(t.managerId),
  }),
);

export const usersRelations = relations(users, ({ one, many }) => ({
  branch: one(branches, {
    fields: [users.branchId],
    references: [branches.id],
  }),
  managers: many(userManagers, { relationName: "user_to_managers" }),
  teamMembers: many(userManagers, { relationName: "manager_to_team" }),
}));

export const userManagersRelations = relations(userManagers, ({ one }) => ({
  user: one(users, {
    fields: [userManagers.userId],
    references: [users.id],
    relationName: "user_to_managers",
  }),
  manager: one(users, {
    fields: [userManagers.managerId],
    references: [users.id],
    relationName: "manager_to_team",
  }),
}));
