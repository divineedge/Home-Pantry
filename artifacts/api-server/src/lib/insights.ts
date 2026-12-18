import { and, eq, gte, not, inArray } from "drizzle-orm";
import {
  db,
  itemsTable,
  locationsTable,
  housesTable,
  shoppingListTable,
  stockEntriesTable,
  usageEventsTable,
  type Item,
  type StockEntry,
  type StorageLocation,
} from "@workspace/db";

export interface AlertDto {
  id: string;
  type: "expiring" | "low_stock" | "rebuy";
  severity: "info" | "warning" | "urgent";
  message: string;
  itemId: string | null;
  itemName: string | null;
  locationName: string | null;
}

export interface EstimateDto {
  itemId: string;
  itemName: string;
  locationName: string;
  quantity: number;
  unit: string;
  dailyUsage: number | null;
  daysRemaining: number | null;
}

const USAGE_WINDOW_DAYS = 60;
const EXPIRY_WARN_DAYS = 5;
const EXPIRY_URGENT_DAYS = 2;

export function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00Z`).getTime();
  const today = new Date();
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  return Math.round((target - todayUtc) / 86400000);
}

export async function loadHouseholdData(householdId: string) {
  const since = new Date(Date.now() - USAGE_WINDOW_DAYS * 86400000);
  const [items, locations, stock, usage] = await Promise.all([
    db.select().from(itemsTable).where(eq(itemsTable.householdId, householdId)),
    db
      .select({
        id: locationsTable.id,
        houseId: locationsTable.houseId,
        name: locationsTable.name,
        kind: locationsTable.kind,
        lowStockThreshold: locationsTable.lowStockThreshold,
        createdAt: locationsTable.createdAt,
      })
      .from(locationsTable)
      .innerJoin(housesTable, eq(locationsTable.houseId, housesTable.id))
      .where(eq(housesTable.householdId, householdId)),
    db
      .select()
      .from(stockEntriesTable)
      .where(eq(stockEntriesTable.householdId, householdId)),
    db
      .select()
      .from(usageEventsTable)
      .where(
        and(
          eq(usageEventsTable.householdId, householdId),
          gte(usageEventsTable.occurredAt, since),
        ),
      ),
  ]);
  return { items, locations, stock, usage };
}

/** Average units consumed per day per item over the usage window. */
export function computeDailyUsage(
  usage: { itemId: string; quantity: number; occurredAt: Date }[],
): Map<string, number> {
  const byItem = new Map<string, { total: number; firstAt: number }>();
  for (const u of usage) {
    const cur = byItem.get(u.itemId);
    const at = u.occurredAt.getTime();
    if (cur) {
      cur.total += u.quantity;
      cur.firstAt = Math.min(cur.firstAt, at);
    } else {
      byItem.set(u.itemId, { total: u.quantity, firstAt: at });
    }
  }
  const rates = new Map<string, number>();
  for (const [itemId, { total, firstAt }] of byItem) {
    const spanDays = Math.max(
      (Date.now() - firstAt) / 86400000,
      3, // avoid wild rates from a single fresh event
    );
    rates.set(itemId, total / spanDays);
  }
  return rates;
}

export function computeEstimates(
  items: Item[],
  locations: StorageLocation[],
  stock: StockEntry[],
  dailyUsage: Map<string, number>,
): EstimateDto[] {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const locById = new Map(locations.map((l) => [l.id, l]));
  // Aggregate stock in "final" locations per item+location.
  const agg = new Map<string, { itemId: string; locationId: string; qty: number }>();
  for (const s of stock) {
    const loc = locById.get(s.locationId);
    if (!loc || loc.kind !== "final") continue;
    const key = `${s.itemId}|${s.locationId}`;
    const cur = agg.get(key);
    if (cur) cur.qty += s.quantity;
    else agg.set(key, { itemId: s.itemId, locationId: s.locationId, qty: s.quantity });
  }
  const out: EstimateDto[] = [];
  for (const { itemId, locationId, qty } of agg.values()) {
    const item = itemById.get(itemId);
    const loc = locById.get(locationId);
    if (!item || !loc || qty <= 0) continue;
    const rate = dailyUsage.get(itemId) ?? null;
    out.push({
      itemId,
      itemName: item.name,
      locationName: loc.name,
      quantity: qty,
      unit: item.unit,
      dailyUsage: rate,
      daysRemaining: rate && rate > 0 ? Math.round(qty / rate) : null,
    });
  }
  out.sort((a, b) =>
    (a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity),
  );
  return out;
}

export function computeAlerts(
  items: Item[],
  locations: StorageLocation[],
  stock: StockEntry[],
  dailyUsage: Map<string, number>,
): AlertDto[] {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const locById = new Map(locations.map((l) => [l.id, l]));
  const alerts: AlertDto[] = [];

  // 1. Expiring soon
  for (const s of stock) {
    if (s.quantity <= 0) continue;
    const d = daysUntil(s.expiresAt);
    if (d === null || d > EXPIRY_WARN_DAYS) continue;
    const item = itemById.get(s.itemId);
    const loc = locById.get(s.locationId);
    if (!item) continue;
    const where = loc ? ` in ${loc.name}` : "";
    alerts.push({
      id: `expiring-${s.id}`,
      type: "expiring",
      severity: d <= EXPIRY_URGENT_DAYS ? "urgent" : "warning",
      message:
        d < 0
          ? `${item.name}${where} expired ${Math.abs(d)} day${Math.abs(d) === 1 ? "" : "s"} ago`
          : d === 0
            ? `${item.name}${where} expires today`
            : `${item.name}${where} expires in ${d} day${d === 1 ? "" : "s"}`,
      itemId: item.id,
      itemName: item.name,
      locationName: loc?.name ?? null,
    });
  }

  // 2. Low stock in storage locations (per item, per location threshold)
  const storageAgg = new Map<string, number>();
  for (const s of stock) {
    const loc = locById.get(s.locationId);
    if (!loc || loc.kind !== "storage" || loc.lowStockThreshold == null) continue;
    const key = `${s.itemId}|${s.locationId}`;
    storageAgg.set(key, (storageAgg.get(key) ?? 0) + s.quantity);
  }
  for (const [key, qty] of storageAgg) {
    const [itemId, locationId] = key.split("|");
    const loc = locById.get(locationId ?? "");
    const item = itemById.get(itemId ?? "");
    if (!loc || !item || loc.lowStockThreshold == null) continue;
    if (item.alertScope === "off") continue;
    if (qty <= loc.lowStockThreshold) {
      alerts.push({
        id: `low-${key}`,
        type: "low_stock",
        severity: qty <= 0 ? "urgent" : "warning",
        message: `${item.name} is ${qty <= 0 ? "out" : "running low"} in ${loc.name} (${qty} ${item.unit} left)`,
        itemId: item.id,
        itemName: item.name,
        locationName: loc.name,
      });
    }
  }

  // 2b. Item-level restock alerts: counted quantity (per the item's
  // alertScope: storage locations only, or all locations) at or below
  // the item's restock threshold.
  const totalByItem = new Map<string, number>();
  const storageTotalByItem = new Map<string, number>();
  for (const s of stock) {
    totalByItem.set(s.itemId, (totalByItem.get(s.itemId) ?? 0) + s.quantity);
    const loc = locById.get(s.locationId);
    if (loc?.kind === "storage") {
      storageTotalByItem.set(
        s.itemId,
        (storageTotalByItem.get(s.itemId) ?? 0) + s.quantity,
      );
    }
  }
  for (const item of items) {
    if (item.restockThreshold == null) continue;
    if (item.alertScope === "off") continue;
    const qty =
      item.alertScope === "all"
        ? (totalByItem.get(item.id) ?? 0)
        : (storageTotalByItem.get(item.id) ?? 0);
    if (qty <= item.restockThreshold) {
      const where = item.alertScope === "all" ? "" : " in storage";
      alerts.push({
        id: `restock-${item.id}`,
        type: "low_stock",
        severity: qty <= 0 ? "urgent" : "warning",
        message: `${item.name} needs restocking (${qty} ${item.unit} left${where}, alert at ${item.restockThreshold})`,
        itemId: item.id,
        itemName: item.name,
        locationName: null,
      });
    }
  }

  // 3. Rebuy nudges: "you bought milk 10 days ago, you may want to buy more"
  const lastPurchase = new Map<string, string>();
  const totalQty = new Map<string, number>();
  for (const s of stock) {
    const prev = lastPurchase.get(s.itemId);
    if (!prev || s.purchasedAt > prev) lastPurchase.set(s.itemId, s.purchasedAt);
    totalQty.set(s.itemId, (totalQty.get(s.itemId) ?? 0) + s.quantity);
  }
  for (const item of items) {
    if (item.alertScope === "off") continue;
    const bought = lastPurchase.get(item.id);
    const shelfLife = item.defaultShelfLifeDays;
    const qty = totalQty.get(item.id) ?? 0;
    const rate = dailyUsage.get(item.id);

    const daysSince = bought !== undefined ? -1 * (daysUntil(bought) ?? 0) : null;

    // Short-shelf-life items past ~80% of their life since last purchase
    if (
      bought !== undefined &&
      shelfLife != null &&
      shelfLife > 0 &&
      daysSince != null &&
      daysSince >= shelfLife * 0.8
    ) {
      alerts.push({
        id: `rebuy-shelf-${item.id}`,
        type: "rebuy",
        severity: daysSince >= shelfLife ? "warning" : "info",
        message: `You bought ${item.name.toLowerCase()} ${daysSince} day${daysSince === 1 ? "" : "s"} ago — you may want to buy more`,
        itemId: item.id,
        itemName: item.name,
        locationName: null,
      });
      continue;
    }

    // Usage-based: running out within 3 days
    if (rate && rate > 0 && qty >= 0) {
      const daysLeft = qty / rate;
      if (daysLeft <= 3) {
        alerts.push({
          id: `rebuy-usage-${item.id}`,
          type: "rebuy",
          severity: daysLeft <= 1 ? "urgent" : "warning",
          message:
            qty <= 0
              ? `You're out of ${item.name.toLowerCase()} — add it to the list`
              : `At your usual pace, ${item.name.toLowerCase()} runs out in about ${Math.max(1, Math.round(daysLeft))} day${Math.round(daysLeft) === 1 ? "" : "s"}`,
          itemId: item.id,
          itemName: item.name,
          locationName: null,
        });
      }
    }
  }

  const order = { urgent: 0, warning: 1, info: 2 } as const;
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);
  return alerts;
}

/**
 * Ensure every alerted item is on the shopping list: for each alert with an
 * item that has no unpurchased entry yet, add an auto entry using the alert
 * message as the reason. Idempotent per item.
 */
export async function syncAlertsToShoppingList(
  householdId: string,
  alerts: AlertDto[],
  items: Item[],
): Promise<void> {
  const alertedItemIds = new Set(
    alerts.filter((a) => a.itemId).map((a) => a.itemId as string),
  );
  const existing = await db
    .select({ itemId: shoppingListTable.itemId })
    .from(shoppingListTable)
    .where(
      and(
        eq(shoppingListTable.householdId, householdId),
        eq(shoppingListTable.purchased, false),
      ),
    );
  const alreadyListed = new Set(
    existing.map((e) => e.itemId).filter((id): id is string => !!id),
  );
  const itemById = new Map(items.map((i) => [i.id, i]));
  for (const itemId of alertedItemIds) {
    if (alreadyListed.has(itemId)) continue;
    const item = itemById.get(itemId);
    if (!item) continue;
    const alert = alerts.find((a) => a.itemId === itemId);
    await db.insert(shoppingListTable).values({
      householdId,
      name: item.name,
      itemId: item.id,
      quantity: null,
      storeId: item.preferredStoreId ?? null,
      source: "alert",
      reason: alert?.message ?? "Alert",
      purchased: false,
    }).onConflictDoNothing();
  }

  // Remove unpurchased alert-sync entries (including dismissed tombstones)
  // whose item no longer has any alert. Entries from shopping-list
  // generation (source "auto") are left alone — they follow a broader rule
  // than alerts and must not be deleted here.
  const autoEntries = await db
    .select({ id: shoppingListTable.id, itemId: shoppingListTable.itemId })
    .from(shoppingListTable)
    .where(
      and(
        eq(shoppingListTable.householdId, householdId),
        eq(shoppingListTable.purchased, false),
        eq(shoppingListTable.source, "alert"),
      ),
    );

  const staleIds = autoEntries
    .filter((e) => e.itemId && !alertedItemIds.has(e.itemId))
    .map((e) => e.id);

  if (staleIds.length > 0) {
    await db
      .delete(shoppingListTable)
      .where(inArray(shoppingListTable.id, staleIds));
  }
}
