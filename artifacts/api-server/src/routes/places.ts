import { Router, type IRouter } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { db, housesTable, locationsTable, storesTable } from "@workspace/db";
import {
  CreateHouseBody,
  CreateHouseResponse,
  CreateLocationBody,
  CreateLocationResponse,
  CreateStoreBody,
  CreateStoreResponse,
  ListHousesResponse,
  ListLocationsQueryParams,
  ListLocationsResponse,
  ListStoresResponse,
  UpdateHouseBody,
  UpdateHouseResponse,
  UpdateLocationBody,
  UpdateLocationResponse,
  UpdateStoreBody,
  UpdateStoreResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";

const router: IRouter = Router();

async function householdHouseIds(householdId: string): Promise<string[]> {
  const houses = await db
    .select({ id: housesTable.id })
    .from(housesTable)
    .where(eq(housesTable.householdId, householdId));
  return houses.map((h) => h.id);
}

// ---- Houses ----

router.get("/houses", async (req, res): Promise<void> => {
  const c = ctx(req);
  const houses = await db
    .select()
    .from(housesTable)
    .where(eq(housesTable.householdId, c.householdId))
    .orderBy(housesTable.createdAt);
  res.json(ListHousesResponse.parse(houses.map((h) => ({ id: h.id, name: h.name }))));
});

router.post("/houses", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = CreateHouseBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "House name is required" });
    return;
  }
  const [house] = await db
    .insert(housesTable)
    .values({ householdId: c.householdId, name: parsed.data.name.trim() })
    .returning();
  res.status(201).json(CreateHouseResponse.parse({ id: house!.id, name: house!.name }));
});

router.patch("/houses/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateHouseBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "House name is required" });
    return;
  }
  const [house] = await db
    .update(housesTable)
    .set({ name: parsed.data.name.trim() })
    .where(
      and(
        eq(housesTable.id, String(req.params.id)),
        eq(housesTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!house) {
    res.status(404).json({ error: "House not found" });
    return;
  }
  res.json(UpdateHouseResponse.parse({ id: house.id, name: house.name }));
});

router.delete("/houses/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const [house] = await db
    .delete(housesTable)
    .where(
      and(
        eq(housesTable.id, String(req.params.id)),
        eq(housesTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!house) {
    res.status(404).json({ error: "House not found" });
    return;
  }
  res.sendStatus(204);
});

// ---- Locations ----

router.get("/locations", async (req, res): Promise<void> => {
  const c = ctx(req);
  const query = ListLocationsQueryParams.safeParse(req.query);
  const houseIds = await householdHouseIds(c.householdId);
  if (houseIds.length === 0) {
    res.json([]);
    return;
  }
  const wanted =
    query.success && query.data.houseId
      ? houseIds.filter((id) => id === query.data.houseId)
      : houseIds;
  if (wanted.length === 0) {
    res.json([]);
    return;
  }
  const locations = await db
    .select()
    .from(locationsTable)
    .where(inArray(locationsTable.houseId, wanted))
    .orderBy(locationsTable.createdAt);
  res.json(
    ListLocationsResponse.parse(
      locations.map((l) => ({
        id: l.id,
        houseId: l.houseId,
        name: l.name,
        kind: l.kind,
        lowStockThreshold: l.lowStockThreshold,
      })),
    ),
  );
});

router.post("/locations", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = CreateLocationBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Location name, house, and kind are required" });
    return;
  }
  const houseIds = await householdHouseIds(c.householdId);
  if (!houseIds.includes(parsed.data.houseId)) {
    res.status(404).json({ error: "House not found" });
    return;
  }
  const [loc] = await db
    .insert(locationsTable)
    .values({
      houseId: parsed.data.houseId,
      name: parsed.data.name.trim(),
      kind: parsed.data.kind,
      lowStockThreshold: parsed.data.lowStockThreshold ?? null,
    })
    .returning();
  res.status(201).json(
    CreateLocationResponse.parse({
      id: loc!.id,
      houseId: loc!.houseId,
      name: loc!.name,
      kind: loc!.kind,
      lowStockThreshold: loc!.lowStockThreshold,
    }),
  );
});

router.patch("/locations/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateLocationBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Location name, house, and kind are required" });
    return;
  }
  const houseIds = await householdHouseIds(c.householdId);
  if (!houseIds.includes(parsed.data.houseId)) {
    res.status(404).json({ error: "House not found" });
    return;
  }
  const [loc] = await db
    .update(locationsTable)
    .set({
      houseId: parsed.data.houseId,
      name: parsed.data.name.trim(),
      kind: parsed.data.kind,
      lowStockThreshold: parsed.data.lowStockThreshold ?? null,
    })
    .where(
      and(
        eq(locationsTable.id, String(req.params.id)),
        inArray(locationsTable.houseId, houseIds),
      ),
    )
    .returning();
  if (!loc) {
    res.status(404).json({ error: "Location not found" });
    return;
  }
  res.json(
    UpdateLocationResponse.parse({
      id: loc.id,
      houseId: loc.houseId,
      name: loc.name,
      kind: loc.kind,
      lowStockThreshold: loc.lowStockThreshold,
    }),
  );
});

router.delete("/locations/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const houseIds = await householdHouseIds(c.householdId);
  if (houseIds.length === 0) {
    res.status(404).json({ error: "Location not found" });
    return;
  }
  const [loc] = await db
    .delete(locationsTable)
    .where(
      and(
        eq(locationsTable.id, String(req.params.id)),
        inArray(locationsTable.houseId, houseIds),
      ),
    )
    .returning();
  if (!loc) {
    res.status(404).json({ error: "Location not found" });
    return;
  }
  res.sendStatus(204);
});

// ---- Stores ----

router.get("/stores", async (req, res): Promise<void> => {
  const c = ctx(req);
  const stores = await db
    .select()
    .from(storesTable)
    .where(eq(storesTable.householdId, c.householdId))
    .orderBy(storesTable.createdAt);
  res.json(ListStoresResponse.parse(stores.map((s) => ({ id: s.id, name: s.name }))));
});

router.post("/stores", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = CreateStoreBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Store name is required" });
    return;
  }
  const [store] = await db
    .insert(storesTable)
    .values({ householdId: c.householdId, name: parsed.data.name.trim() })
    .returning();
  res.status(201).json(CreateStoreResponse.parse({ id: store!.id, name: store!.name }));
});

router.patch("/stores/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateStoreBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Store name is required" });
    return;
  }
  const [store] = await db
    .update(storesTable)
    .set({ name: parsed.data.name.trim() })
    .where(
      and(
        eq(storesTable.id, String(req.params.id)),
        eq(storesTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!store) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  res.json(UpdateStoreResponse.parse({ id: store.id, name: store.name }));
});

router.delete("/stores/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const [store] = await db
    .delete(storesTable)
    .where(
      and(
        eq(storesTable.id, String(req.params.id)),
        eq(storesTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!store) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
