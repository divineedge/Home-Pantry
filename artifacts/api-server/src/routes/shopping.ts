import { Router, type IRouter } from "express";
import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  itemsTable,
  shoppingListTable,
  storesTable,
  type ShoppingListEntry,
} from "@workspace/db";
import {
  AddShoppingListEntryBody,
  AddShoppingListEntryResponse,
  CreateInstacartShoppingListBody,
  CreateInstacartShoppingListResponse,
  GenerateShoppingListResponse,
  GetShoppingIntegrationsResponse,
  ListShoppingListQueryParams,
  ListShoppingListResponse,
  UpdateShoppingListEntryBody,
  UpdateShoppingListEntryResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import {
  computeDailyUsage,
  daysUntil,
  loadHouseholdData,
} from "../lib/insights";

const router: IRouter = Router();

const INSTACART_PRODUCTION_URL = "https://connect.instacart.com";
const INSTACART_DEVELOPMENT_URL = "https://connect.dev.instacart.tools";

async function ownsItem(householdId: string, itemId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: itemsTable.id })
    .from(itemsTable)
    .where(
      and(eq(itemsTable.id, itemId), eq(itemsTable.householdId, householdId)),
    );
  return !!row;
}

async function ownsStore(householdId: string, storeId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: storesTable.id })
    .from(storesTable)
    .where(
      and(eq(storesTable.id, storeId), eq(storesTable.householdId, householdId)),
    );
  return !!row;
}

async function toDto(entries: ShoppingListEntry[], householdId: string) {
  const stores = await db
    .select()
    .from(storesTable)
    .where(eq(storesTable.householdId, householdId));
  const storeById = new Map(stores.map((s) => [s.id, s.name]));
  return entries.map((e) => ({
    id: e.id,
    name: e.name,
    itemId: e.itemId,
    quantity: e.quantity,
    storeId: e.storeId,
    storeName: e.storeId ? (storeById.get(e.storeId) ?? null) : null,
    source: e.source,
    reason: e.reason,
    purchased: e.purchased,
  }));
}

function integrationStatuses() {
  return GetShoppingIntegrationsResponse.parse({
    instacart: {
      provider: "instacart",
      status: process.env.INSTACART_API_KEY?.trim()
        ? "available"
        : "setup_required",
      message: process.env.INSTACART_API_KEY?.trim()
        ? "Instacart is configured on the server. The generated link opens Instacart for store selection and checkout."
        : "Setup required: add INSTACART_API_KEY as a server-only secret and complete Instacart Developer Platform approval. No cart was created.",
    },
    kroger: {
      provider: "kroger",
      status: "unavailable",
      message:
        "Kroger direct cart is unavailable until developer OAuth and product matching are configured. Use the Kroger product-search links instead.",
    },
  });
}

function getInstacartApiUrl(): string {
  const configured = process.env.INSTACART_API_BASE_URL?.trim();
  if (configured === INSTACART_DEVELOPMENT_URL) return configured;
  if (configured === INSTACART_PRODUCTION_URL) return configured;
  return INSTACART_PRODUCTION_URL;
}

function toInstacartUnit(unit: string | null | undefined): string {
  const normalized = unit?.trim().toLowerCase();
  if (!normalized) return "each";
  if (["each", "lb", "kg", "g", "oz", "gal", "gallon", "liter", "litre"].includes(normalized)) {
    return normalized === "gallon" ? "gal" : normalized === "litre" ? "liter" : normalized;
  }
  return "each";
}

function isSafeInstacartLink(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "instacart.com" ||
        url.hostname === "www.instacart.com" ||
        url.hostname.endsWith(".instacart.com"))
    );
  } catch {
    return false;
  }
}

router.get("/shopping-list/integrations", async (_req, res): Promise<void> => {
  res.json(integrationStatuses());
});

router.get("/shopping-list", async (req, res): Promise<void> => {
  const c = ctx(req);
  const query = ListShoppingListQueryParams.safeParse(req.query);
  const conditions = [
    eq(shoppingListTable.householdId, c.householdId),
    eq(shoppingListTable.dismissed, false),
  ];
  if (query.success && query.data.storeId === "none") {
    conditions.push(isNull(shoppingListTable.storeId));
  } else if (query.success && query.data.storeId) {
    conditions.push(eq(shoppingListTable.storeId, query.data.storeId));
  }
  const entries = await db
    .select()
    .from(shoppingListTable)
    .where(and(...conditions))
    .orderBy(shoppingListTable.createdAt);
  res.json(ListShoppingListResponse.parse(await toDto(entries, c.householdId)));
});

router.post("/shopping-list", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = AddShoppingListEntryBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim()) {
    res.status(400).json({ error: "Name is required" });
    return;
  }
  if (parsed.data.itemId && !(await ownsItem(c.householdId, parsed.data.itemId))) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  if (parsed.data.storeId && !(await ownsStore(c.householdId, parsed.data.storeId))) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  let [entry] = await db
    .insert(shoppingListTable)
    .values({
      householdId: c.householdId,
      name: parsed.data.name.trim(),
      itemId: parsed.data.itemId ?? null,
      quantity: parsed.data.quantity ?? null,
      storeId: parsed.data.storeId ?? null,
      source: "manual",
      reason: null,
      purchased: false,
    })
    .onConflictDoNothing()
    .returning();
  if (!entry && parsed.data.itemId) {
    // Item already has an unpurchased entry; return it instead of duplicating.
    [entry] = await db
      .select()
      .from(shoppingListTable)
      .where(
        and(
          eq(shoppingListTable.householdId, c.householdId),
          eq(shoppingListTable.itemId, parsed.data.itemId),
          eq(shoppingListTable.purchased, false),
        ),
      )
      .limit(1);
    // Re-adding a previously removed auto entry brings it back.
    if (entry?.dismissed) {
      [entry] = await db
        .update(shoppingListTable)
        .set({ dismissed: false })
        .where(eq(shoppingListTable.id, entry.id))
        .returning();
    }
  }
  if (!entry) {
    res.status(409).json({ error: "Entry already exists" });
    return;
  }
  const [dto] = await toDto([entry], c.householdId);
  res.status(201).json(AddShoppingListEntryResponse.parse(dto));
});

router.patch("/shopping-list/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateShoppingListEntryBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (
    parsed.data.storeId != null &&
    !(await ownsStore(c.householdId, parsed.data.storeId))
  ) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  const updates: Partial<typeof shoppingListTable.$inferInsert> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
  if (parsed.data.quantity !== undefined) updates.quantity = parsed.data.quantity;
  if (parsed.data.storeId !== undefined) updates.storeId = parsed.data.storeId;
  if (parsed.data.purchased !== undefined) updates.purchased = parsed.data.purchased;
  const [entry] = await db
    .update(shoppingListTable)
    .set(updates)
    .where(
      and(
        eq(shoppingListTable.id, String(req.params.id)),
        eq(shoppingListTable.householdId, c.householdId),
      ),
    )
    .returning();
  if (!entry) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  const [dto] = await toDto([entry], c.householdId);
  res.json(UpdateShoppingListEntryResponse.parse(dto));
});

router.delete("/shopping-list/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const [existing] = await db
    .select()
    .from(shoppingListTable)
    .where(
      and(
        eq(shoppingListTable.id, String(req.params.id)),
        eq(shoppingListTable.householdId, c.householdId),
      ),
    );
  if (!existing) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  if (
    (existing.source === "alert" || existing.source === "auto") &&
    !existing.purchased &&
    existing.itemId
  ) {
    // Keep a tombstone so the alert sync doesn't instantly re-add it;
    // it's cleaned up automatically once the alert resolves.
    await db
      .update(shoppingListTable)
      .set({ dismissed: true })
      .where(eq(shoppingListTable.id, existing.id));
  } else {
    await db
      .delete(shoppingListTable)
      .where(eq(shoppingListTable.id, existing.id));
  }
  res.sendStatus(204);
});

// Auto-build the list for the next month from storage inventory,
// usage rates, low stock, expiring items, and shelf-life rebuy timing.
router.post("/shopping-list/generate", async (req, res): Promise<void> => {
  const c = ctx(req);
  const { items, locations, stock, usage } = await loadHouseholdData(
    c.householdId,
  );
  const dailyUsage = computeDailyUsage(usage);
  const locById = new Map(locations.map((l) => [l.id, l]));

  // Existing unpurchased entries so we don't duplicate.
  const existing = await db
    .select()
    .from(shoppingListTable)
    .where(
      and(
        eq(shoppingListTable.householdId, c.householdId),
        eq(shoppingListTable.purchased, false),
      ),
    );
  const alreadyListed = new Set(
    existing.filter((e) => e.itemId).map((e) => e.itemId as string),
  );

  const totalQty = new Map<string, number>();
  const usableQty = new Map<string, number>(); // excludes stock expiring within a week
  const storageQty = new Map<string, number>();
  const lastPurchase = new Map<string, string>();
  for (const s of stock) {
    totalQty.set(s.itemId, (totalQty.get(s.itemId) ?? 0) + s.quantity);
    const d = daysUntil(s.expiresAt);
    if (d === null || d > 7) {
      usableQty.set(s.itemId, (usableQty.get(s.itemId) ?? 0) + s.quantity);
    }
    const loc = locById.get(s.locationId);
    if (loc?.kind === "storage") {
      storageQty.set(s.itemId, (storageQty.get(s.itemId) ?? 0) + s.quantity);
    }
    const prev = lastPurchase.get(s.itemId);
    if (!prev || s.purchasedAt > prev) lastPurchase.set(s.itemId, s.purchasedAt);
  }

  const created: ShoppingListEntry[] = [];
  for (const item of items) {
    if (alreadyListed.has(item.id)) continue;

    const rate = dailyUsage.get(item.id) ?? 0;
    const usable = usableQty.get(item.id) ?? 0;
    const inStorage = storageQty.get(item.id) ?? 0;
    let suggestedQty: number | null = null;
    let reason: string | null = null;

    // 1. Usage-based: not enough to cover the next 30 days.
    if (rate > 0) {
      const monthNeed = rate * 30;
      if (usable < monthNeed) {
        suggestedQty = Math.max(1, Math.ceil(monthNeed - usable));
        reason =
          usable <= 0
            ? `You're out — you use about ${monthNeed.toFixed(1)} ${item.unit} a month`
            : `Only ${usable} ${item.unit} left; you use about ${monthNeed.toFixed(1)} ${item.unit} a month`;
      }
    }

    // 2. Storage low-stock thresholds.
    if (!reason) {
      for (const loc of locations) {
        if (loc.kind !== "storage" || loc.lowStockThreshold == null) continue;
        const qtyHere = stock
          .filter((s) => s.locationId === loc.id && s.itemId === item.id)
          .reduce((sum, s) => sum + s.quantity, 0);
        const everStockedHere = stock.some(
          (s) => s.locationId === loc.id && s.itemId === item.id,
        );
        if (everStockedHere && qtyHere <= loc.lowStockThreshold) {
          suggestedQty = Math.max(1, Math.ceil(loc.lowStockThreshold * 2 - qtyHere));
          reason = `Running low in ${loc.name}`;
          break;
        }
      }
    }

    // 3. Shelf-life rebuy timing (milk-style items).
    if (!reason && item.defaultShelfLifeDays && item.defaultShelfLifeDays > 0) {
      const bought = lastPurchase.get(item.id);
      if (bought) {
        const daysSince = -1 * (daysUntil(bought) ?? 0);
        if (daysSince >= item.defaultShelfLifeDays * 0.8) {
          suggestedQty = 1;
          reason = `You bought ${item.name.toLowerCase()} ${daysSince} days ago — likely time for more`;
        }
      } else if ((totalQty.get(item.id) ?? 0) <= 0 && inStorage <= 0) {
        // Known item with no stock anywhere.
        suggestedQty = 1;
        reason = "Not in stock anywhere";
      }
    }

    if (suggestedQty !== null && reason) {
      const [entry] = await db
        .insert(shoppingListTable)
        .values({
          householdId: c.householdId,
          name: item.name,
          itemId: item.id,
          quantity: suggestedQty,
          storeId: item.preferredStoreId ?? null,
          source: "auto",
          reason,
          purchased: false,
        })
        .onConflictDoNothing()
        .returning();
      if (entry) created.push(entry);
    }
  }

  req.log.info({ count: created.length }, "Generated shopping list suggestions");
  res.json(GenerateShoppingListResponse.parse(await toDto(created, c.householdId)));
});

// Instacart Developer Platform products link API:
// https://docs.instacart.com/developer_platform_api/api/products/create_shopping_list_page
router.post("/shopping-list/instacart", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = CreateInstacartShoppingListBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const apiKey = process.env.INSTACART_API_KEY?.trim();
  if (!apiKey) {
    res.json(
      CreateInstacartShoppingListResponse.parse({
        status: "setup_required",
        productsLinkUrl: null,
        message:
          "Instacart setup is required: configure the server-only INSTACART_API_KEY and complete Developer Platform approval. No cart or shopping link was created.",
      }),
    );
    return;
  }

  const requestedStoreId = parsed.data.storeId;
  if (
    requestedStoreId != null &&
    !(await ownsStore(c.householdId, requestedStoreId))
  ) {
    res.status(404).json({ error: "Store not found" });
    return;
  }

  const [entries, stores, items] = await Promise.all([
    db
      .select()
      .from(shoppingListTable)
      .where(
        and(
          eq(shoppingListTable.householdId, c.householdId),
          eq(shoppingListTable.purchased, false),
          eq(shoppingListTable.dismissed, false),
        ),
      )
      .orderBy(shoppingListTable.createdAt),
    db
      .select({ id: storesTable.id, name: storesTable.name })
      .from(storesTable)
      .where(eq(storesTable.householdId, c.householdId)),
    db
      .select({
        id: itemsTable.id,
        preferredStoreId: itemsTable.preferredStoreId,
        unit: itemsTable.unit,
      })
      .from(itemsTable)
      .where(eq(itemsTable.householdId, c.householdId)),
  ]);

  const preferredByItem = new Map(
    items.map((item) => [
      item.id,
      { storeId: item.preferredStoreId, unit: item.unit },
    ]),
  );
  const storeById = new Map(stores.map((store) => [store.id, store.name]));
  const selectedEntries = entries.filter((entry) => {
    const effectiveStoreId =
      entry.storeId ?? preferredByItem.get(entry.itemId ?? "")?.storeId ?? null;
    if (requestedStoreId === undefined) return true;
    return effectiveStoreId === requestedStoreId;
  });

  if (selectedEntries.length === 0) {
    res.json(
      CreateInstacartShoppingListResponse.parse({
        status: "no_items",
        productsLinkUrl: null,
        message:
          "There are no unpurchased items in this store group. Nothing was sent to Instacart.",
      }),
    );
    return;
  }

  const lineItems = selectedEntries.map((entry) => {
    const item = preferredByItem.get(entry.itemId ?? "");
    return {
      name: entry.name,
      ...(entry.quantity != null && entry.quantity > 0
        ? { quantity: entry.quantity }
        : {}),
      unit: toInstacartUnit(item?.unit),
    };
  });

  const selectedStoreIds = new Set(
    selectedEntries
      .map(
        (entry) =>
          entry.storeId ??
          preferredByItem.get(entry.itemId ?? "")?.storeId ??
          null,
      )
      .filter((storeId): storeId is string => !!storeId),
  );
  const storeLabel =
    requestedStoreId == null
      ? "unassigned"
      : storeById.get(requestedStoreId) ??
        (selectedStoreIds.size === 1
          ? storeById.get([...selectedStoreIds][0])
          : undefined);

  try {
    const response = await fetch(
      `${getInstacartApiUrl()}/idp/v1/products/products_link`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Language": "en-US",
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          line_items: lineItems,
          ...(storeLabel
            ? {
                instructions: [
                  `Shopping list${storeLabel ? ` for ${storeLabel}` : ""}.`,
                ],
              }
            : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const responseBody: unknown = await response.json().catch(() => null);
    const productsLinkUrl =
      responseBody &&
      typeof responseBody === "object" &&
      "products_link_url" in responseBody
        ? responseBody.products_link_url
        : null;

    if (!response.ok || !isSafeInstacartLink(productsLinkUrl)) {
      req.log.warn(
        { providerStatus: response.status },
        "Instacart products link was not created",
      );
      res.json(
        CreateInstacartShoppingListResponse.parse({
          status: "failed",
          productsLinkUrl: null,
          message:
            "Instacart did not return a valid shopping link. No cart was created. Check the server API key, endpoint approval, and provider response.",
        }),
      );
      return;
    }

    res.json(
      CreateInstacartShoppingListResponse.parse({
        status: "created",
        productsLinkUrl,
        message:
          "Instacart shopping link created. Review the matched items and store in Instacart before checkout.",
      }),
    );
  } catch (error) {
    req.log.warn({ err: error }, "Instacart products link request failed");
    res.json(
      CreateInstacartShoppingListResponse.parse({
        status: "failed",
        productsLinkUrl: null,
        message:
          "Instacart could not be reached. No cart was created; use the store search links or try again later.",
      }),
    );
  }
});

export default router;
