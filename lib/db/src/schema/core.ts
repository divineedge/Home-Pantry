import { boolean, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const householdsTable = pgTable("households", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const usersTable = pgTable(
  "users",
  {
    id: text("id").primaryKey(), // Clerk user id
    email: text("email").notNull(),
    // Legacy free-text name; no longer shown (replaced by username). Kept to avoid a destructive migration.
    displayName: text("display_name"),
    // Public handle (lowercase). Shown instead of name/email on shared recipes.
    username: text("username"),
    // When false, other people can't find this user by username to share with them.
    discoverable: boolean("discoverable").notNull().default(true),
    // Set by an app admin; banned users' recipes disappear from feed/links and they can't share.
    bannedAt: timestamp("banned_at", { withTimezone: true }),
    // Set when the app owner makes this user a moderator (can review reports, not ban).
    moderatorSince: timestamp("moderator_since", { withTimezone: true }),
    householdId: uuid("household_id")
      .notNull()
      .references(() => householdsTable.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("users_username_idx").on(t.username)],
);

// Members / invites of a household (by email). status: active | invited
export const membersTable = pgTable("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .references(() => householdsTable.id),
  email: text("email").notNull(),
  userId: text("user_id"),
  status: text("status").notNull().default("invited"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Household = typeof householdsTable.$inferSelect;
export type User = typeof usersTable.$inferSelect;
export type Member = typeof membersTable.$inferSelect;
