import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, itemsTable, storesTable } from "@workspace/db";
import {
  CreateItemBody,
  CreateItemResponse,
  ListItemsResponse,
  UpdateItemBody,
  UpdateItemResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";

const router: IRouter = Router();

function toDto(i: typeof itemsTable.$inferSelect) {
  return {
    id: i.id,
    name: i.name,
    category: i.category,
    unit: i.unit,
    defaultShelfLifeDays: i.defaultShelfLifeDays,
    preferredStoreId: i.preferredStoreId,
    unitsPerCase: i.unitsPerCase,
    restockThreshold: i.restockThreshold,
    alertScope: i.alertScope,
  };
}

async function validStore(
  householdId: string,
  storeId: string | null | undefined,
): Promise<boolean> {
  if (!storeId) return true;
  const [store] = await db
    .select({ id: storesTable.id })
    .from(storesTable)
    .where(
      and(eq(storesTable.id, storeId), eq(storesTable.householdId, householdId)),
    );
  return !!store;
}

router.get("/items", async (req, res): Promise<void> => {
  const c = ctx(req);
  const items = await db
    .select()
    .from(itemsTable)
    .where(eq(itemsTable.householdId, c.householdId))
    .orderBy(itemsTable.name);
  res.json(ListItemsResponse.parse(items.map(toDto)));
});

router.post("/items", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = CreateItemBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Item name and unit are required" });
    return;
  }
  if (!(await validStore(c.householdId, parsed.data.preferredStoreId))) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  const [item] = await db
    .insert(itemsTable)
    .values({
      householdId: c.householdId,
      name: parsed.data.name.trim(),
      category: parsed.data.category ?? null,
      unit: parsed.data.unit,
      defaultShelfLifeDays: parsed.data.defaultShelfLifeDays ?? null,
      preferredStoreId: parsed.data.preferredStoreId ?? null,
      unitsPerCase: parsed.data.unitsPerCase ?? null,
      restockThreshold: parsed.data.restockThreshold ?? null,
      alertScope: parsed.data.alertScope ?? "storage",
    })
    .returning();
  res.status(201).json(CreateItemResponse.parse(toDto(item!)));
});

router.patch("/items/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateItemBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Item name and unit are required" });
    return;
  }
  if (!(await validStore(c.householdId, parsed.data.preferredStoreId))) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  const [item] = await db
    .update(itemsTable)
    .set({
      name: parsed.data.name.trim(),
      category: parsed.data.category ?? null,
      unit: parsed.data.unit,
      defaultShelfLifeDays: parsed.data.defaultShelfLifeDays ?? null,
      preferredStoreId: parsed.data.preferredStoreId ?? null,
      unitsPerCase: parsed.data.unitsPerCase ?? null,
      restockThreshold: parsed.data.restockThreshold ?? null,
      ...(parsed.data.alertScope ? { alertScope: parsed.data.alertScope } : {}),
    })
    .where(
      and(
        eq(itemsTable.id, String(req.params.id)),
        eq(itemsTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!item) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  res.json(UpdateItemResponse.parse(toDto(item)));
});

router.delete("/items/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const [item] = await db
    .delete(itemsTable)
    .where(
      and(
        eq(itemsTable.id, String(req.params.id)),
        eq(itemsTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!item) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
