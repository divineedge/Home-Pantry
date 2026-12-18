import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { usersTable } from "./core";

// Recipes belong to a single user (not a household). They are private by
// default; owners can share with specific people (by email), post them to the
// public feed, and/or turn on an off-app share link (shareToken).
export const recipesTable = pgTable("recipes", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  ingredients: jsonb("ingredients").$type<string[]>().notNull().default([]),
  steps: jsonb("steps").$type<string[]>().notNull().default([]),
  servings: integer("servings"),
  prepMinutes: integer("prep_minutes"),
  cookMinutes: integer("cook_minutes"),
  isPublic: boolean("is_public").notNull().default(false),
  shareToken: text("share_token").unique(),
  savedFromRecipeId: uuid("saved_from_recipe_id"),
  // Set when moderators remove it (or enough people report it). Only the owner still sees it.
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const recipePhotosTable = pgTable("recipe_photos", {
  id: uuid("id").primaryKey().defaultRandom(),
  recipeId: uuid("recipe_id")
    .notNull()
    .references(() => recipesTable.id, { onDelete: "cascade" }),
  objectPath: text("object_path").notNull(),
  position: integer("position").notNull().default(0),
});

export const recipeSharesTable = pgTable(
  "recipe_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    // Exactly one of email (shared by email address) or userId (shared by username).
    email: text("email"),
    userId: text("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("recipe_shares_recipe_email_idx").on(t.recipeId, t.email),
    uniqueIndex("recipe_shares_recipe_user_idx").on(t.recipeId, t.userId),
  ],
);

export const recipeReportsTable = pgTable(
  "recipe_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    details: text("details"),
    // Set when an admin dismisses or acts on the report.
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("recipe_reports_recipe_reporter_idx").on(t.recipeId, t.reporterId)],
);

export const userBlocksTable = pgTable(
  "user_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("user_blocks_pair_idx").on(t.blockerId, t.blockedId)],
);

// Records which user requested each upload URL, so a recipe can only attach
// photos its owner uploaded (or that came from a recipe they saved a copy of).
export const uploadsTable = pgTable("uploads", {
  objectPath: text("object_path").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Recipe = typeof recipesTable.$inferSelect;
export type RecipePhoto = typeof recipePhotosTable.$inferSelect;
export type RecipeShare = typeof recipeSharesTable.$inferSelect;
export type RecipeReport = typeof recipeReportsTable.$inferSelect;
