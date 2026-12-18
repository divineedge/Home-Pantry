import {
  date,
  doublePrecision,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { householdsTable } from "./core";
import { locationsTable, storesTable } from "./places";

export const itemsTable = pgTable("items", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .references(() => householdsTable.id),
  name: text("name").notNull(),
  category: text("category"),
  unit: text("unit").notNull().default("count"),
  defaultShelfLifeDays: doublePrecision("default_shelf_life_days"),
  unitsPerCase: doublePrecision("units_per_case"),
  restockThreshold: doublePrecision("restock_threshold"),
  alertScope: text("alert_scope").notNull().default("storage"),
  preferredStoreId: uuid("preferred_store_id").references(
    () => storesTable.id,
    { onDelete: "set null" },
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const stockEntriesTable = pgTable("stock_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .references(() => householdsTable.id),
  itemId: uuid("item_id")
    .notNull()
    .references(() => itemsTable.id, { onDelete: "cascade" }),
  locationId: uuid("location_id")
    .notNull()
    .references(() => locationsTable.id, { onDelete: "cascade" }),
  quantity: doublePrecision("quantity").notNull(),
  purchasedAt: date("purchased_at", { mode: "string" }).notNull(),
  expiresAt: date("expires_at", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Recorded whenever stock quantity decreases (consumption), powering
// usage-rate estimates and rebuy suggestions.
export const usageEventsTable = pgTable("usage_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .references(() => householdsTable.id),
  itemId: uuid("item_id")
    .notNull()
    .references(() => itemsTable.id, { onDelete: "cascade" }),
  quantity: doublePrecision("quantity").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Item = typeof itemsTable.$inferSelect;
export type StockEntry = typeof stockEntriesTable.$inferSelect;
export type UsageEvent = typeof usageEventsTable.$inferSelect;
