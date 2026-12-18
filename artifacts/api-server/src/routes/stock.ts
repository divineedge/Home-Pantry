import { Router, type IRouter } from "express";
import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  housesTable,
  itemsTable,
  locationsTable,
  stockEntriesTable,
  usageEventsTable,
  type StockEntry,
} from "@workspace/db";
import {
  AddStockBody,
  AddStockResponse,
  ListStockQueryParams,
  ListStockResponse,
  TransferStockBody,
  TransferStockResponse,
  UpdateStockBody,
  UpdateStockResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import { daysUntil } from "../lib/insights";

const router: IRouter = Router();

interface LocationInfo {
  id: string;
  name: string;
  houseId: string;
}

async function householdLocations(householdId: string): Promise<LocationInfo[]> {
  return db
    .select({
      id: locationsTable.id,
      name: locationsTable.name,
      houseId: locationsTable.houseId,
    })
    .from(locationsTable)
    .innerJoin(housesTable, eq(locationsTable.houseId, housesTable.id))
    .where(eq(housesTable.householdId, householdId));
}

async function toDto(entries: StockEntry[], householdId: string) {
  const locs = await householdLocations(householdId);
  const items = await db
    .select()
    .from(itemsTable)
    .where(eq(itemsTable.householdId, householdId));
  const locById = new Map(locs.map((l) => [l.id, l]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  return entries.map((s) => {
    const loc = locById.get(s.locationId);
    const item = itemById.get(s.itemId);
    return {
      id: s.id,
      itemId: s.itemId,
      itemName: item?.name ?? "Unknown item",
      unit: item?.unit ?? "count",
      locationId: s.locationId,
      locationName: loc?.name ?? "Unknown",
      houseId: loc?.houseId ?? "",
      quantity: s.quantity,
      purchasedAt: s.purchasedAt,
      expiresAt: s.expiresAt,
      daysUntilExpiry: daysUntil(s.expiresAt),
    };
  });
}

router.get("/stock", async (req, res): Promise<void> => {
  const c = ctx(req);
  const query = ListStockQueryParams.safeParse(req.query);
  const locs = await householdLocations(c.householdId);
  let locIds = locs.map((l) => l.id);
  if (query.success && query.data.houseId) {
    locIds = locs
      .filter((l) => l.houseId === query.data.houseId)
      .map((l) => l.id);
  }
  if (query.success && query.data.locationId) {
    locIds = locIds.filter((id) => id === query.data.locationId);
  }
  if (locIds.length === 0) {
    res.json([]);
    return;
  }
  const entries = await db
    .select()
    .from(stockEntriesTable)
    .where(
      and(
        eq(stockEntriesTable.householdId, c.householdId),
        inArray(stockEntriesTable.locationId, locIds),
      ),
    )
    .orderBy(stockEntriesTable.createdAt);
  res.json(ListStockResponse.parse(await toDto(entries, c.householdId)));
});

router.post("/stock", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = AddStockBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.quantity <= 0) {
    res.status(400).json({ error: "Quantity must be positive" });
    return;
  }
  const locs = await householdLocations(c.householdId);
  if (!locs.some((l) => l.id === parsed.data.locationId)) {
    res.status(404).json({ error: "Location not found" });
    return;
  }
  const [item] = await db
    .select()
    .from(itemsTable)
    .where(
      and(
        eq(itemsTable.id, parsed.data.itemId),
        eq(itemsTable.householdId, c.householdId),
      ),
    );
  if (!item) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  const [entry] = await db
    .insert(stockEntriesTable)
    .values({
      householdId: c.householdId,
      itemId: parsed.data.itemId,
      locationId: parsed.data.locationId,
      quantity: parsed.data.quantity,
      purchasedAt: parsed.data.purchasedAt.slice(0, 10),
      expiresAt: parsed.data.expiresAt ? parsed.data.expiresAt.slice(0, 10) : null,
    })
    .returning();
  const [dto] = await toDto([entry!], c.householdId);
  res.status(201).json(AddStockResponse.parse(dto));
});

router.patch("/stock/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateStockBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [existing] = await db
    .select()
    .from(stockEntriesTable)
    .where(
      and(
        eq(stockEntriesTable.id, String(req.params.id)),
        eq(stockEntriesTable.householdId, c.householdId),
      ),
    );
  if (!existing) {
    res.status(404).json({ error: "Stock entry not found" });
    return;
  }

  const updates: Partial<typeof stockEntriesTable.$inferInsert> = {};
  if (parsed.data.quantity !== undefined) {
    if (parsed.data.quantity < 0) {
      res.status(400).json({ error: "Quantity cannot be negative" });
      return;
    }
    updates.quantity = parsed.data.quantity;
    // Quantity decrease = consumption; record a usage event.
    const consumed = existing.quantity - parsed.data.quantity;
    if (consumed > 0) {
      await db.insert(usageEventsTable).values({
        householdId: c.householdId,
        itemId: existing.itemId,
        quantity: consumed,
      });
    }
  }
  if (parsed.data.purchasedAt !== undefined) {
    updates.purchasedAt = parsed.data.purchasedAt.slice(0, 10);
  }
  if (parsed.data.expiresAt !== undefined) {
    updates.expiresAt = parsed.data.expiresAt
      ? parsed.data.expiresAt.slice(0, 10)
      : null;
  }

  const [entry] = await db
    .update(stockEntriesTable)
    .set(updates)
    .where(eq(stockEntriesTable.id, existing.id))
    .returning();
  const [dto] = await toDto([entry!], c.householdId);
  res.json(UpdateStockResponse.parse(dto));
});

router.delete("/stock/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const [entry] = await db
    .delete(stockEntriesTable)
    .where(
      and(
        eq(stockEntriesTable.id, String(req.params.id)),
        eq(stockEntriesTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!entry) {
    res.status(404).json({ error: "Stock entry not found" });
    return;
  }
  res.sendStatus(204);
});

router.post("/stock/:id/transfer", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = TransferStockBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [source] = await db
    .select()
    .from(stockEntriesTable)
    .where(
      and(
        eq(stockEntriesTable.id, String(req.params.id)),
        eq(stockEntriesTable.householdId, c.householdId),
      ),
    );
  if (!source) {
    res.status(404).json({ error: "Stock entry not found" });
    return;
  }
  const locs = await householdLocations(c.householdId);
  if (!locs.some((l) => l.id === parsed.data.toLocationId)) {
    res.status(404).json({ error: "Destination location not found" });
    return;
  }
  const qty = parsed.data.quantity;
  if (qty <= 0 || qty > source.quantity) {
    res.status(400).json({ error: "Transfer quantity must be between 0 and the available amount" });
    return;
  }
  if (parsed.data.toLocationId === source.locationId) {
    res.status(400).json({ error: "Pick a different destination" });
    return;
  }

  const results: StockEntry[] = [];
  if (qty === source.quantity) {
    // Move the whole entry.
    const [moved] = await db
      .update(stockEntriesTable)
      .set({ locationId: parsed.data.toLocationId })
      .where(eq(stockEntriesTable.id, source.id))
      .returning();
    results.push(moved!);
  } else {
    const [remaining] = await db
      .update(stockEntriesTable)
      .set({ quantity: source.quantity - qty })
      .where(eq(stockEntriesTable.id, source.id))
      .returning();
    const [moved] = await db
      .insert(stockEntriesTable)
      .values({
        householdId: c.householdId,
        itemId: source.itemId,
        locationId: parsed.data.toLocationId,
        quantity: qty,
        purchasedAt: source.purchasedAt,
        expiresAt: source.expiresAt,
      })
      .returning();
    results.push(remaining!, moved!);
  }
  res.json(TransferStockResponse.parse(await toDto(results, c.householdId)));
});

export default router;
