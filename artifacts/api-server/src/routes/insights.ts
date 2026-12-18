import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, shoppingListTable } from "@workspace/db";
import { GetSummaryResponse, ListAlertsResponse } from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import {
  computeAlerts,
  computeDailyUsage,
  computeEstimates,
  loadHouseholdData,
  syncAlertsToShoppingList,
} from "../lib/insights";

const router: IRouter = Router();

router.get("/alerts", async (req, res): Promise<void> => {
  const c = ctx(req);
  const { items, locations, stock, usage } = await loadHouseholdData(
    c.householdId,
  );
  const alerts = computeAlerts(items, locations, stock, computeDailyUsage(usage));
  await syncAlertsToShoppingList(c.householdId, alerts, items);
  res.json(ListAlertsResponse.parse(alerts));
});

router.get("/insights/summary", async (req, res): Promise<void> => {
  const c = ctx(req);
  const { items, locations, stock, usage } = await loadHouseholdData(
    c.householdId,
  );
  const dailyUsage = computeDailyUsage(usage);
  const alerts = computeAlerts(items, locations, stock, dailyUsage);
  const estimates = computeEstimates(items, locations, stock, dailyUsage);
  await syncAlertsToShoppingList(c.householdId, alerts, items);
  const pending = await db
    .select({ id: shoppingListTable.id })
    .from(shoppingListTable)
    .where(
      and(
        eq(shoppingListTable.householdId, c.householdId),
        eq(shoppingListTable.purchased, false),
        eq(shoppingListTable.dismissed, false),
      ),
    );
  res.json(
    GetSummaryResponse.parse({
      totalItems: items.length,
      totalStockEntries: stock.filter((s) => s.quantity > 0).length,
      expiringSoonCount: alerts.filter((a) => a.type === "expiring").length,
      lowStockCount: alerts.filter((a) => a.type === "low_stock").length,
      shoppingListCount: pending.length,
      estimates,
      alerts,
    }),
  );
});

export default router;
