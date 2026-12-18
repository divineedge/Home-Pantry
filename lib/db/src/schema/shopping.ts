import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { householdsTable } from "./core";
import { itemsTable } from "./inventory";
import { storesTable } from "./places";

export const shoppingListTable = pgTable("shopping_list", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .references(() => householdsTable.id),
  name: text("name").notNull(),
  itemId: uuid("item_id").references(() => itemsTable.id, {
    onDelete: "set null",
  }),
  quantity: doublePrecision("quantity"),
  storeId: uuid("store_id").references(() => storesTable.id, {
    onDelete: "set null",
  }),
  source: text("source").notNull().default("manual"),
  reason: text("reason"),
  purchased: boolean("purchased").notNull().default(false),
  // Tombstone: user removed an auto-added entry while its alert is still
  // active. Keeps the row so the alert sync doesn't immediately re-add it;
  // cleared (row deleted) once the alert resolves.
  dismissed: boolean("dismissed").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (table) => [
  uniqueIndex("shopping_list_unpurchased_item_unique")
    .on(table.householdId, table.itemId)
    .where(sql`${table.purchased} = false AND ${table.itemId} IS NOT NULL`),
]);

export type ShoppingListEntry = typeof shoppingListTable.$inferSelect;
