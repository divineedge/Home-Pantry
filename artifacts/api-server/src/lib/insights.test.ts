import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

// ---------------------------------------------------------------------------
// Mock @workspace/db BEFORE importing insights.ts so the module sees the mock.
// ---------------------------------------------------------------------------
const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockDelete = vi.fn();
const mockOnConflictDoNothing = vi.fn().mockResolvedValue(undefined);

/**
 * Queue of results for sequential db.select().from().where() calls within one
 * test.  Each entry is consumed in order by the mock; defaults to [] if the
 * queue is exhausted.
 *
 * syncAlertsToShoppingList now issues TWO selects per call:
 *   [0] → existing unpurchased shopping-list items
 *   [1] → existing unpurchased auto entries (for stale cleanup)
 *
 * Set this before each test that exercises syncAlertsToShoppingList.
 */
let selectQueue: unknown[][] = [];

vi.mock("@workspace/db", () => {
  // Minimal stubs – just enough for the drizzle builder calls in insights.ts.
  // selectQueue / mockOnConflictDoNothing are captured by closure and read at
  // call-time, so per-test assignments are reflected correctly.
  const makeSelectChain = () => ({
    from: () => ({
      where: () => Promise.resolve(selectQueue.shift() ?? []),
      innerJoin: () => ({
        where: () => Promise.resolve(selectQueue.shift() ?? []),
      }),
    }),
  });
  const makeInsertChain = () => ({
    values: () => ({
      onConflictDoNothing: mockOnConflictDoNothing,
    }),
  });
  const makeDeleteChain = () => ({
    where: () => Promise.resolve(undefined),
  });
  return {
    db: {
      get select() {
        return () => { mockSelect(); return makeSelectChain(); };
      },
      get insert() {
        return () => { mockInsert(); return makeInsertChain(); };
      },
      get delete() {
        return () => { mockDelete(); return makeDeleteChain(); };
      },
    },
    // Table stubs – drizzle builder passes these through; the mock ignores them.
    shoppingListTable: { householdId: {}, itemId: {}, purchased: {}, source: {}, id: {} },
    itemsTable: {},
    locationsTable: {},
    housesTable: {},
    stockEntriesTable: {},
    usageEventsTable: {},
  };
});

// Import after mock is registered
import {
  daysUntil,
  computeDailyUsage,
  computeEstimates,
  computeAlerts,
  syncAlertsToShoppingList,
  type AlertDto,
} from "./insights.js";
import type { Item, StockEntry, StorageLocation } from "@workspace/db";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    householdId: "hh-1",
    name: "Milk",
    unit: "L",
    category: null,
    defaultShelfLifeDays: null,
    unitsPerCase: null,
    restockThreshold: null,
    alertScope: "storage",
    preferredStoreId: null,
    createdAt: new Date("2026-01-01"),
    ...overrides,
  };
}

function makeLocation(overrides: Partial<StorageLocation> = {}): StorageLocation {
  return {
    id: "loc-1",
    houseId: "house-1",
    name: "Pantry",
    kind: "storage",
    lowStockThreshold: null,
    createdAt: new Date("2026-01-01"),
    ...overrides,
  };
}

function makeStock(overrides: Partial<StockEntry> = {}): StockEntry {
  return {
    id: "stock-1",
    householdId: "hh-1",
    itemId: "item-1",
    locationId: "loc-1",
    quantity: 5,
    expiresAt: null,
    purchasedAt: "2026-08-01",
    createdAt: new Date("2026-08-01"),
    ...overrides,
  };
}

// Today is 2026-08-15 per the project snapshot; anchor date math to that.
// We control "today" by controlling the date strings passed to daysUntil.
// ---------------------------------------------------------------------------

// ===========================================================================
// daysUntil
// ===========================================================================
describe("daysUntil", () => {
  it("returns null for null input", () => {
    expect(daysUntil(null)).toBeNull();
  });

  it("returns 0 when the date is today (UTC)", () => {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10); // YYYY-MM-DD
    expect(daysUntil(todayStr)).toBe(0);
  });

  it("returns a positive number for a future date", () => {
    const future = new Date(Date.now() + 3 * 86400000);
    const futureStr = future.toISOString().slice(0, 10);
    const result = daysUntil(futureStr);
    // Allow ±1 for timezone edge cases during the test run
    expect(result).toBeGreaterThanOrEqual(2);
    expect(result).toBeLessThanOrEqual(4);
  });

  it("returns a negative number for a past date", () => {
    const past = new Date(Date.now() - 4 * 86400000);
    const pastStr = past.toISOString().slice(0, 10);
    const result = daysUntil(pastStr);
    expect(result).toBeLessThanOrEqual(-3);
    expect(result).toBeGreaterThanOrEqual(-5);
  });
});

// ===========================================================================
// computeDailyUsage
// ===========================================================================
describe("computeDailyUsage", () => {
  it("returns an empty map for empty input", () => {
    expect(computeDailyUsage([]).size).toBe(0);
  });

  it("computes rate for a single event using at least 3-day minimum span", () => {
    // Single event of 6 units right now → span clamped to 3 days → 2/day
    const usage = [{ itemId: "a", quantity: 6, occurredAt: new Date() }];
    const rates = computeDailyUsage(usage);
    expect(rates.get("a")).toBeCloseTo(2, 3);
  });

  it("accumulates multiple events for the same item", () => {
    const now = Date.now();
    const usage = [
      { itemId: "a", quantity: 10, occurredAt: new Date(now - 10 * 86400000) },
      { itemId: "a", quantity: 10, occurredAt: new Date(now) },
    ];
    const rates = computeDailyUsage(usage);
    // span = 10 days, total = 20 → rate = 2/day
    expect(rates.get("a")).toBeCloseTo(2, 1);
  });

  it("handles multiple items independently", () => {
    const now = Date.now();
    const usage = [
      { itemId: "a", quantity: 30, occurredAt: new Date(now - 10 * 86400000) },
      { itemId: "b", quantity: 5, occurredAt: new Date(now - 5 * 86400000) },
    ];
    const rates = computeDailyUsage(usage);
    expect(rates.get("a")).toBeCloseTo(3, 1);
    // "b" only has one event; span clamped to max(5, 3)=5 → 5/5=1
    expect(rates.get("b")).toBeCloseTo(1, 1);
  });
});

// ===========================================================================
// computeEstimates
// ===========================================================================
describe("computeEstimates", () => {
  it("returns empty for no stock", () => {
    const result = computeEstimates([makeItem()], [makeLocation()], [], new Map());
    expect(result).toHaveLength(0);
  });

  it("ignores stock in non-final locations", () => {
    const loc = makeLocation({ kind: "storage" }); // not "final"
    const stock = [makeStock({ locationId: loc.id, quantity: 10 })];
    const result = computeEstimates([makeItem()], [loc], stock, new Map());
    expect(result).toHaveLength(0);
  });

  it("ignores zero-quantity stock", () => {
    const loc = makeLocation({ kind: "final" });
    const stock = [makeStock({ locationId: loc.id, quantity: 0 })];
    const result = computeEstimates([makeItem()], [loc], stock, new Map());
    expect(result).toHaveLength(0);
  });

  it("aggregates multiple stock entries for the same item+location", () => {
    const loc = makeLocation({ kind: "final" });
    const stock = [
      makeStock({ id: "s1", locationId: loc.id, quantity: 3 }),
      makeStock({ id: "s2", locationId: loc.id, quantity: 4 }),
    ];
    const result = computeEstimates([makeItem()], [loc], stock, new Map());
    expect(result).toHaveLength(1);
    expect(result[0]!.quantity).toBe(7);
  });

  it("fills in daysRemaining from daily usage rate", () => {
    const loc = makeLocation({ kind: "final" });
    const stock = [makeStock({ locationId: loc.id, quantity: 10 })];
    const usage = new Map([["item-1", 2]]); // 2/day → 5 days
    const result = computeEstimates([makeItem()], [loc], stock, usage);
    expect(result[0]!.daysRemaining).toBe(5);
  });

  it("sorts results by daysRemaining ascending (null last)", () => {
    const loc = makeLocation({ kind: "final" });
    const items = [
      makeItem({ id: "a", name: "A" }),
      makeItem({ id: "b", name: "B" }),
      makeItem({ id: "c", name: "C" }),
    ];
    const stock = [
      makeStock({ id: "s1", itemId: "a", locationId: loc.id, quantity: 10 }),
      makeStock({ id: "s2", itemId: "b", locationId: loc.id, quantity: 4 }),
      makeStock({ id: "s3", itemId: "c", locationId: loc.id, quantity: 2 }),
    ];
    // a: 10/2=5 days, b: 4/2=2 days, c: 2/2=1 day
    const usage = new Map([["a", 2], ["b", 2], ["c", 2]]);
    const result = computeEstimates(items, [loc], stock, usage);
    expect(result.map((r) => r.itemId)).toEqual(["c", "b", "a"]);
  });
});

// ===========================================================================
// computeAlerts
// ===========================================================================
describe("computeAlerts", () => {
  // ── Expiring alerts ────────────────────────────────────────────────────────
  describe("expiring alerts", () => {
    it("emits no alert when item has no expiry", () => {
      const alerts = computeAlerts(
        [makeItem()],
        [makeLocation()],
        [makeStock({ expiresAt: null, quantity: 1 })],
        new Map(),
      );
      expect(alerts.filter((a) => a.type === "expiring")).toHaveLength(0);
    });

    it("emits no alert when expiry is far in the future (>5 days)", () => {
      const far = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [makeItem()],
        [makeLocation()],
        [makeStock({ expiresAt: far, quantity: 1 })],
        new Map(),
      );
      expect(alerts.filter((a) => a.type === "expiring")).toHaveLength(0);
    });

    it("emits a 'warning' alert when expiry is 3–5 days away", () => {
      const soon = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [makeItem()],
        [makeLocation()],
        [makeStock({ expiresAt: soon, quantity: 1 })],
        new Map(),
      );
      const exp = alerts.filter((a) => a.type === "expiring");
      expect(exp).toHaveLength(1);
      expect(exp[0]!.severity).toBe("warning");
    });

    it("emits an 'urgent' alert when expiry is ≤2 days away", () => {
      const imminent = new Date(Date.now() + 1 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [makeItem()],
        [makeLocation()],
        [makeStock({ expiresAt: imminent, quantity: 1 })],
        new Map(),
      );
      const exp = alerts.filter((a) => a.type === "expiring");
      expect(exp).toHaveLength(1);
      expect(exp[0]!.severity).toBe("urgent");
    });

    it("emits an 'urgent' alert for already-expired stock", () => {
      const past = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [makeItem()],
        [makeLocation()],
        [makeStock({ expiresAt: past, quantity: 1 })],
        new Map(),
      );
      const exp = alerts.filter((a) => a.type === "expiring");
      expect(exp).toHaveLength(1);
      expect(exp[0]!.severity).toBe("urgent");
      expect(exp[0]!.message).toMatch(/expired/i);
    });

    it("skips expiring alert when quantity is 0", () => {
      const soon = new Date(Date.now() + 1 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [makeItem()],
        [makeLocation()],
        [makeStock({ expiresAt: soon, quantity: 0 })],
        new Map(),
      );
      expect(alerts.filter((a) => a.type === "expiring")).toHaveLength(0);
    });

    it("includes location name in expiring message when location exists", () => {
      const soon = new Date(Date.now() + 1 * 86400000).toISOString().slice(0, 10);
      const loc = makeLocation({ id: "loc-1", name: "Fridge" });
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        [makeStock({ expiresAt: soon, quantity: 1, locationId: loc.id })],
        new Map(),
      );
      expect(alerts[0]!.message).toMatch(/Fridge/);
    });
  });

  // ── Low-stock (location threshold) alerts ─────────────────────────────────
  describe("low_stock alerts (location threshold)", () => {
    it("emits no alert when location has no threshold set", () => {
      const loc = makeLocation({ kind: "storage", lowStockThreshold: null });
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        [makeStock({ quantity: 1, locationId: loc.id })],
        new Map(),
      );
      expect(alerts.filter((a) => a.type === "low_stock")).toHaveLength(0);
    });

    it("emits a 'warning' alert when qty is at (but not below) threshold", () => {
      const loc = makeLocation({ kind: "storage", lowStockThreshold: 3 });
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        [makeStock({ quantity: 3, locationId: loc.id })],
        new Map(),
      );
      const low = alerts.filter((a) => a.type === "low_stock" && a.locationName === loc.name);
      expect(low).toHaveLength(1);
      expect(low[0]!.severity).toBe("warning");
    });

    it("emits an 'urgent' alert when qty is 0", () => {
      const loc = makeLocation({ kind: "storage", lowStockThreshold: 3 });
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        [makeStock({ quantity: 0, locationId: loc.id })],
        new Map(),
      );
      const low = alerts.filter((a) => a.type === "low_stock" && a.locationName === loc.name);
      expect(low).toHaveLength(1);
      expect(low[0]!.severity).toBe("urgent");
    });

    it("emits no alert when qty is above threshold", () => {
      const loc = makeLocation({ kind: "storage", lowStockThreshold: 3 });
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        [makeStock({ quantity: 10, locationId: loc.id })],
        new Map(),
      );
      expect(alerts.filter((a) => a.locationName === loc.name)).toHaveLength(0);
    });

    it("ignores non-storage locations for low-stock alerts", () => {
      const loc = makeLocation({ kind: "final", lowStockThreshold: 3 });
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        [makeStock({ quantity: 1, locationId: loc.id })],
        new Map(),
      );
      expect(alerts.filter((a) => a.type === "low_stock")).toHaveLength(0);
    });

    it("aggregates multiple stock entries for the same item+location before comparing", () => {
      const loc = makeLocation({ kind: "storage", lowStockThreshold: 5 });
      // Two entries summing to 8 > threshold → no alert
      const stock = [
        makeStock({ id: "s1", quantity: 3, locationId: loc.id }),
        makeStock({ id: "s2", quantity: 5, locationId: loc.id }),
      ];
      const alerts = computeAlerts(
        [makeItem()],
        [loc],
        stock,
        new Map(),
      );
      expect(alerts.filter((a) => a.type === "low_stock" && a.locationName === loc.name)).toHaveLength(0);
    });
  });

  // ── Restock alerts (item threshold) ───────────────────────────────────────
  describe("low_stock alerts (item restock threshold)", () => {
    it("emits no alert when restockThreshold is null", () => {
      const item = makeItem({ restockThreshold: null });
      const alerts = computeAlerts([item], [], [], new Map());
      expect(alerts.filter((a) => a.id === `restock-${item.id}`)).toHaveLength(0);
    });

    it("emits an alert when total qty is at or below restockThreshold", () => {
      const item = makeItem({ restockThreshold: 5 });
      const alerts = computeAlerts(
        [item],
        [makeLocation()],
        [makeStock({ quantity: 5 })],
        new Map(),
      );
      expect(alerts.find((a) => a.id === `restock-${item.id}`)).toBeDefined();
    });

    it("emits an 'urgent' alert when qty is 0", () => {
      const item = makeItem({ restockThreshold: 5 });
      const alerts = computeAlerts([item], [], [], new Map());
      const alert = alerts.find((a) => a.id === `restock-${item.id}`);
      expect(alert?.severity).toBe("urgent");
    });

    it("emits a 'warning' alert when qty is above 0 but at threshold", () => {
      const item = makeItem({ restockThreshold: 5 });
      const alerts = computeAlerts(
        [item],
        [makeLocation()],
        [makeStock({ quantity: 3 })],
        new Map(),
      );
      const alert = alerts.find((a) => a.id === `restock-${item.id}`);
      expect(alert?.severity).toBe("warning");
    });

    it("emits no alert when qty is above restockThreshold", () => {
      const item = makeItem({ restockThreshold: 3 });
      const alerts = computeAlerts(
        [item],
        [makeLocation()],
        [makeStock({ quantity: 10 })],
        new Map(),
      );
      expect(alerts.find((a) => a.id === `restock-${item.id}`)).toBeUndefined();
    });

    it("scope 'storage' (default) ignores stock in final locations", () => {
      const item = makeItem({ restockThreshold: 2, alertScope: "storage" });
      const storage = makeLocation({ id: "loc-s", kind: "storage" });
      const final = makeLocation({ id: "loc-f", kind: "final" });
      // 1 in storage (≤ 2) but 10 in final → still alerts, counting storage only
      const alerts = computeAlerts(
        [item],
        [storage, final],
        [
          makeStock({ id: "s1", locationId: "loc-s", quantity: 1 }),
          makeStock({ id: "s2", locationId: "loc-f", quantity: 10 }),
        ],
        new Map(),
      );
      const alert = alerts.find((a) => a.id === `restock-${item.id}`);
      expect(alert).toBeDefined();
      expect(alert?.message).toContain("1 L left in storage");
    });

    it("scope 'all' counts stock in every location", () => {
      const item = makeItem({ restockThreshold: 2, alertScope: "all" });
      const storage = makeLocation({ id: "loc-s", kind: "storage" });
      const final = makeLocation({ id: "loc-f", kind: "final" });
      const alerts = computeAlerts(
        [item],
        [storage, final],
        [
          makeStock({ id: "s1", locationId: "loc-s", quantity: 1 }),
          makeStock({ id: "s2", locationId: "loc-f", quantity: 10 }),
        ],
        new Map(),
      );
      expect(alerts.find((a) => a.id === `restock-${item.id}`)).toBeUndefined();
    });

    it("scope 'off' suppresses restock, per-location low-stock, and rebuy alerts", () => {
      const item = makeItem({
        restockThreshold: 5,
        alertScope: "off",
        defaultShelfLifeDays: 7,
      });
      const storage = makeLocation({ id: "loc-s", kind: "storage", lowStockThreshold: 5 });
      const boughtDate = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [item],
        [storage],
        [makeStock({ locationId: "loc-s", quantity: 1, purchasedAt: boughtDate })],
        new Map([[item.id, 2]]),
      );
      expect(alerts.filter((a) => a.type !== "expiring")).toHaveLength(0);
    });
  });

  // ── Rebuy alerts ───────────────────────────────────────────────────────────
  describe("rebuy alerts", () => {
    it("emits shelf-life rebuy when last purchase is ≥80% of shelf life ago", () => {
      // 7-day shelf life; last purchased 6 days ago (≥80% = 5.6 days)
      const item = makeItem({ defaultShelfLifeDays: 7 });
      const boughtDate = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [item],
        [],
        [makeStock({ purchasedAt: boughtDate, quantity: 2 })],
        new Map(),
      );
      const rebuy = alerts.find((a) => a.id === `rebuy-shelf-${item.id}`);
      expect(rebuy).toBeDefined();
    });

    it("does NOT emit shelf-life rebuy when purchase is recent (< 80%)", () => {
      const item = makeItem({ defaultShelfLifeDays: 7 });
      const boughtDate = new Date(Date.now() - 1 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [item],
        [],
        [makeStock({ purchasedAt: boughtDate, quantity: 2 })],
        new Map(),
      );
      expect(alerts.find((a) => a.id === `rebuy-shelf-${item.id}`)).toBeUndefined();
    });

    it("shelf-life rebuy is 'warning' when past full shelf life, 'info' otherwise", () => {
      const item = makeItem({ defaultShelfLifeDays: 5 });
      // Bought 6 days ago → past shelf life → warning
      const boughtDate = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [item],
        [],
        [makeStock({ purchasedAt: boughtDate, quantity: 1 })],
        new Map(),
      );
      const rebuy = alerts.find((a) => a.id === `rebuy-shelf-${item.id}`);
      expect(rebuy?.severity).toBe("warning");
    });

    it("emits usage-based rebuy when running out within 3 days", () => {
      const item = makeItem();
      // 3 units at 1.5/day → 2 days
      const alerts = computeAlerts(
        [item],
        [makeLocation()],
        [makeStock({ quantity: 3 })],
        new Map([["item-1", 1.5]]),
      );
      const rebuy = alerts.find((a) => a.id === `rebuy-usage-${item.id}`);
      expect(rebuy).toBeDefined();
    });

    it("does NOT emit usage-based rebuy when plenty remains", () => {
      const item = makeItem();
      // 30 units at 1/day → 30 days
      const alerts = computeAlerts(
        [item],
        [makeLocation()],
        [makeStock({ quantity: 30 })],
        new Map([["item-1", 1]]),
      );
      expect(alerts.find((a) => a.id === `rebuy-usage-${item.id}`)).toBeUndefined();
    });

    it("usage-based rebuy is 'urgent' when ≤1 day remains, 'warning' otherwise", () => {
      const item = makeItem();
      // 0.5 units at 1/day → 0.5 days → urgent
      const alerts = computeAlerts(
        [item],
        [makeLocation()],
        [makeStock({ quantity: 0.5 })],
        new Map([["item-1", 1]]),
      );
      const rebuy = alerts.find((a) => a.id === `rebuy-usage-${item.id}`);
      expect(rebuy?.severity).toBe("urgent");
    });
  });

  // ── Sorting ─────────────────────────────────────────────────────────────────
  describe("alert ordering", () => {
    it("sorts urgent before warning before info", () => {
      const item = makeItem({ defaultShelfLifeDays: 5, restockThreshold: 100 });
      // restockThreshold=100 → warning (qty=3 > 0); shelf-life past → warning/info
      const loc = makeLocation({ kind: "storage", lowStockThreshold: 100 });
      const expiresInOne = new Date(Date.now() + 1 * 86400000).toISOString().slice(0, 10);
      const alerts = computeAlerts(
        [item],
        [loc],
        [makeStock({ quantity: 3, expiresAt: expiresInOne })],
        new Map(),
      );
      const severities = alerts.map((a) => a.severity);
      const order = { urgent: 0, warning: 1, info: 2 } as const;
      for (let i = 0; i < severities.length - 1; i++) {
        expect(order[severities[i]! as keyof typeof order]).toBeLessThanOrEqual(
          order[severities[i + 1]! as keyof typeof order],
        );
      }
    });
  });
});

// ===========================================================================
// syncAlertsToShoppingList
// ===========================================================================
//
// The function now issues TWO selects per call:
//   select #1 → existing unpurchased shopping-list items   (for dedup)
//   select #2 → existing unpurchased auto entries          (for stale cleanup)
// Use selectQueue = [result1, result2] to control both.
// ===========================================================================
describe("syncAlertsToShoppingList", () => {
  beforeEach(() => {
    mockSelect.mockClear();
    mockInsert.mockClear();
    mockDelete.mockClear();
    mockOnConflictDoNothing.mockClear();
    selectQueue = [];
  });

  function makeAlert(itemId: string, message = "Alert"): AlertDto {
    return {
      id: `alert-${itemId}`,
      type: "low_stock",
      severity: "warning",
      message,
      itemId,
      itemName: "Milk",
      locationName: null,
    };
  }

  it("does not insert when there are no alerted items, but still runs stale cleanup", async () => {
    // No alerts → nothing to insert; stale cleanup select still runs.
    selectQueue = [
      [],  // select #1: existing unpurchased items
      [],  // select #2: auto entries (none stale)
    ];
    await syncAlertsToShoppingList("hh-1", [], [makeItem()]);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("does not insert when all alerted items are already on the list", async () => {
    selectQueue = [
      [{ itemId: "item-1" }], // select #1: item-1 already listed
      [],                      // select #2: no stale auto entries
    ];
    await syncAlertsToShoppingList("hh-1", [makeAlert("item-1")], [makeItem()]);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("inserts a new entry for an alerted item not yet on the list", async () => {
    selectQueue = [
      [],  // select #1: nothing listed yet
      [],  // select #2: no stale entries
    ];
    await syncAlertsToShoppingList("hh-1", [makeAlert("item-1")], [makeItem()]);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it("only inserts for the subset not already listed (partial overlap)", async () => {
    selectQueue = [
      [{ itemId: "item-1" }], // select #1: item-1 already there
      [],                      // select #2: no stale entries
    ];
    const items = [
      makeItem({ id: "item-1", name: "Milk" }),
      makeItem({ id: "item-2", name: "Eggs" }),
    ];
    const alerts = [makeAlert("item-1"), makeAlert("item-2")];
    await syncAlertsToShoppingList("hh-1", alerts, items);
    // Only item-2 should be inserted
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it("treats all-null-itemId alerts as having no alerted items", async () => {
    selectQueue = [
      [],  // select #1
      [],  // select #2
    ];
    const nullIdAlert: AlertDto = {
      id: "rebuy-x",
      type: "rebuy",
      severity: "info",
      message: "No item id",
      itemId: null,
      itemName: null,
      locationName: null,
    };
    await syncAlertsToShoppingList("hh-1", [nullIdAlert], [makeItem()]);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("is idempotent: calling twice with the same alerts inserts only once", async () => {
    // First call: list is empty → inserts
    selectQueue = [[], []];
    await syncAlertsToShoppingList("hh-1", [makeAlert("item-1")], [makeItem()]);
    expect(mockInsert).toHaveBeenCalledTimes(1);

    // Second call: item-1 now on list → no insert
    mockInsert.mockClear();
    selectQueue = [
      [{ itemId: "item-1" }], // already listed
      [{ id: "auto-1", itemId: "item-1" }], // still alerted → not stale
    ];
    await syncAlertsToShoppingList("hh-1", [makeAlert("item-1")], [makeItem()]);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("concurrent-insert safety: onConflictDoNothing is always invoked on insert", async () => {
    // Every insert must go through onConflictDoNothing — the DB-level guard
    // against duplicates from concurrent syncs (partial unique index).
    selectQueue = [[], []];
    await syncAlertsToShoppingList("hh-1", [makeAlert("item-1")], [makeItem()]);
    expect(mockOnConflictDoNothing).toHaveBeenCalledTimes(1);
  });

  it("removes stale auto entries whose item no longer has any alert", async () => {
    // item-2 had an auto entry but is no longer alerted → should be deleted
    selectQueue = [
      [],                                      // select #1: nothing listed for item-1
      [{ id: "stale-id", itemId: "item-2" }], // select #2: item-2 is a stale auto entry
    ];
    await syncAlertsToShoppingList(
      "hh-1",
      [makeAlert("item-1")],
      [makeItem({ id: "item-1" }), makeItem({ id: "item-2", name: "Eggs" })],
    );
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it("does not delete auto entries that are still alerted", async () => {
    // item-1 has both an alert and an auto entry → must NOT be deleted
    selectQueue = [
      [{ itemId: "item-1" }],                // select #1: already listed
      [{ id: "auto-1", itemId: "item-1" }],  // select #2: auto entry for item-1
    ];
    await syncAlertsToShoppingList("hh-1", [makeAlert("item-1")], [makeItem()]);
    expect(mockDelete).not.toHaveBeenCalled();
  });
});
