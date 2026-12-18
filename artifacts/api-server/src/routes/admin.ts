import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { and, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { db, recipeReportsTable, recipesTable, usersTable } from "@workspace/db";
import {
  AddModeratorBody,
  AddModeratorResponse,
  ListModeratorsResponse,
  ListReportedRecipesResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import { displayUsername, normalizeUsername, staffRole } from "../lib/moderation";
import { authorNames, toSummaries } from "../lib/recipes";

// Moderation tools. The app owner (ADMIN_EMAILS) can do everything, including bans
// and appointing moderators; moderators can review reports and remove/restore recipes.
const router: IRouter = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
  const role = await staffRole(ctx(req));
  if (!role) {
    res.status(403).json({ error: "Admins only" });
    return;
  }
  res.locals.staffRole = role;
  next();
}

function requireOwner(_req: Request, res: Response, next: NextFunction): void {
  if (res.locals.staffRole !== "owner") {
    res.status(403).json({ error: "Only the app owner can do that" });
    return;
  }
  next();
}

router.use("/admin", requireStaff);
router.use("/admin/users", requireOwner);
router.use("/admin/moderators", requireOwner);

function idParam(req: Request): string {
  const v = req.params.id;
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

router.get("/admin/reports", async (req, res): Promise<void> => {
  // Recipes with open reports, plus anything currently removed (so it can be restored).
  const reported = await db
    .selectDistinct({ id: recipeReportsTable.recipeId })
    .from(recipeReportsTable)
    .where(isNull(recipeReportsTable.resolvedAt));
  const ids = reported.map((r) => r.id);
  const recipes = await db
    .select()
    .from(recipesTable)
    .where(
      ids.length
        ? or(inArray(recipesTable.id, ids), isNotNull(recipesTable.hiddenAt))
        : isNotNull(recipesTable.hiddenAt),
    )
    .orderBy(desc(recipesTable.updatedAt))
    .limit(100);
  if (!recipes.length) {
    res.json([]);
    return;
  }
  const recipeIds = recipes.map((r) => r.id);
  const reports = await db
    .select()
    .from(recipeReportsTable)
    .where(and(inArray(recipeReportsTable.recipeId, recipeIds), isNull(recipeReportsTable.resolvedAt)))
    .orderBy(desc(recipeReportsTable.createdAt));
  const owners = await db
    .select({ id: usersTable.id, bannedAt: usersTable.bannedAt })
    .from(usersTable)
    .where(inArray(usersTable.id, recipes.map((r) => r.ownerId)));
  const banned = new Set(owners.filter((o) => o.bannedAt).map((o) => o.id));
  const names = await authorNames(recipes.map((r) => r.ownerId));
  const summaries = await toSummaries(recipes, ctx(req).userId);

  const result = recipes
    .map((r, i) => {
      const mine = reports.filter((p) => p.recipeId === r.id);
      return {
        recipe: summaries[i]!,
        authorId: r.ownerId,
        authorName: names.get(r.ownerId) ?? "A home cook",
        authorBanned: banned.has(r.ownerId),
        openReportCount: mine.length,
        reports: mine.map((p) => ({
          reason: p.reason,
          details: p.details,
          createdAt: p.createdAt.toISOString(),
        })),
      };
    })
    // Most-reported first, then removed items with no open reports.
    .sort((a, b) => b.openReportCount - a.openReportCount);
  res.json(ListReportedRecipesResponse.parse(result));
});

async function resolveReports(recipeId: string): Promise<void> {
  await db
    .update(recipeReportsTable)
    .set({ resolvedAt: new Date() })
    .where(and(eq(recipeReportsTable.recipeId, recipeId), isNull(recipeReportsTable.resolvedAt)));
}

router.post("/admin/recipes/:id/remove", async (req, res): Promise<void> => {
  const id = idParam(req);
  if (UUID_RE.test(id)) {
    await db.update(recipesTable).set({ hiddenAt: new Date() }).where(eq(recipesTable.id, id));
    await resolveReports(id);
  }
  res.status(204).end();
});

router.post("/admin/recipes/:id/restore", async (req, res): Promise<void> => {
  const id = idParam(req);
  if (UUID_RE.test(id)) {
    await db.update(recipesTable).set({ hiddenAt: null }).where(eq(recipesTable.id, id));
    await resolveReports(id);
  }
  res.status(204).end();
});

router.post("/admin/recipes/:id/dismiss-reports", async (req, res): Promise<void> => {
  const id = idParam(req);
  if (UUID_RE.test(id)) {
    // Dismissing also un-hides anything that was hidden automatically by reports.
    await db.update(recipesTable).set({ hiddenAt: null }).where(eq(recipesTable.id, id));
    await resolveReports(id);
  }
  res.status(204).end();
});

router.post("/admin/users/:id/ban", async (req, res): Promise<void> => {
  const id = idParam(req);
  if (id === ctx(req).userId) {
    res.status(400).json({ error: "You can't ban yourself" });
    return;
  }
  await db.update(usersTable).set({ bannedAt: new Date() }).where(eq(usersTable.id, id));
  res.status(204).end();
});

router.delete("/admin/users/:id/ban", async (req, res): Promise<void> => {
  await db.update(usersTable).set({ bannedAt: null }).where(eq(usersTable.id, idParam(req)));
  res.status(204).end();
});

function moderatorDto(u: { id: string; username: string | null; email: string }) {
  return { id: u.id, name: displayUsername(u.username) ?? u.email, email: u.email };
}

router.get("/admin/moderators", async (_req, res): Promise<void> => {
  const rows = await db
    .select({ id: usersTable.id, username: usersTable.username, email: usersTable.email })
    .from(usersTable)
    .where(isNotNull(usersTable.moderatorSince))
    .orderBy(usersTable.moderatorSince);
  res.json(ListModeratorsResponse.parse(rows.map(moderatorDto)));
});

router.post("/admin/moderators", async (req, res): Promise<void> => {
  const parsed = AddModeratorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter an @username or email" });
    return;
  }
  const raw = parsed.data.recipient.trim();
  let where;
  if (raw.includes("@") && !raw.startsWith("@")) {
    where = eq(usersTable.email, raw.toLowerCase());
  } else {
    const norm = normalizeUsername(raw);
    if ("error" in norm) {
      res.status(400).json({ error: norm.error });
      return;
    }
    where = eq(usersTable.username, norm.username);
  }
  const [user] = await db
    .select({ id: usersTable.id, username: usersTable.username, email: usersTable.email, bannedAt: usersTable.bannedAt })
    .from(usersTable)
    .where(where);
  if (!user) {
    res.status(404).json({ error: "No account found. They need to sign up first." });
    return;
  }
  if (user.bannedAt) {
    res.status(400).json({ error: "That account is banned" });
    return;
  }
  await db.update(usersTable).set({ moderatorSince: new Date() }).where(eq(usersTable.id, user.id));
  res.status(201).json(AddModeratorResponse.parse(moderatorDto(user)));
});

router.delete("/admin/moderators/:id", async (req, res): Promise<void> => {
  await db.update(usersTable).set({ moderatorSince: null }).where(eq(usersTable.id, idParam(req)));
  res.status(204).end();
});

export default router;
