import {
  varchar,
  uuid,
  integer,
  timestamp,
  date,
  jsonb,
  text,
  index,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { createTable, users } from "./users";
import { branches } from "./branches";

export interface SignupDocumentRecord {
  name: string;
  url: string;
  key: string;
  mimeType?: string;
  size?: number;
}

export const signupRequests = createTable(
  "signup_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firstName: varchar("first_name", { length: 256 }).notNull(),
    lastName: varchar("last_name", { length: 256 }).notNull(),
    fatherName: varchar("father_name", { length: 256 }),
    email: varchar("email", { length: 256 }).notNull(),
    phone: varchar("phone", { length: 32 }),
    passwordHash: varchar("password_hash", { length: 256 }).notNull(),
    requestedRole: varchar("requested_role", { length: 64 })
      .default("Employee")
      .notNull(),
    joiningRole: varchar("joining_role", { length: 64 }).default("Employee"),
    joiningDate: timestamp("joining_date", { withTimezone: true }).defaultNow(),
    dob: date("dob"),
    bloodGroup: varchar("blood_group", { length: 8 }).notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    managerIds: jsonb("manager_ids").$type<string[]>().default([]).notNull(),
    requestedEmployeeCode: varchar("requested_employee_code", { length: 256 }),
    profilePhoto: varchar("profile_photo", { length: 512 }),
    documents: jsonb("documents")
      .$type<SignupDocumentRecord[]>()
      .default([])
      .notNull(),
    status: varchar("status", { length: 32 }).default("Pending").notNull(), // "Pending" | "Approved" | "Rejected"
    reviewedById: uuid("reviewed_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdUserId: uuid("created_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).$onUpdate(
      () => new Date(),
    ),
  },
  (table) => [
    index("signup_request_status_idx").on(table.status),
    index("signup_request_branch_id_idx").on(table.branchId),
    index("signup_request_lower_email_idx").on(sql`lower(${table.email})`),
  ],
);

export const signupRequestsRelations = relations(signupRequests, ({ one }) => ({
  branch: one(branches, {
    fields: [signupRequests.branchId],
    references: [branches.id],
  }),
  reviewer: one(users, {
    fields: [signupRequests.reviewedById],
    references: [users.id],
    relationName: "signup_reviewer",
  }),
  createdUser: one(users, {
    fields: [signupRequests.createdUserId],
    references: [users.id],
    relationName: "signup_created_user",
  }),
}));
