import { randomBytes } from "crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, inArray, isNull, ne, notInArray, sql, type SQL } from "drizzle-orm";
import {
  db,
  recipePhotosTable,
  recipeReportsTable,
  recipeSharesTable,
  recipesTable,
  uploadsTable,
  userBlocksTable,
  usersTable,
  type Recipe,
} from "@workspace/db";
import {
  CreateRecipeBody,
  CreateRecipeResponse,
  DisableRecipeLinkResponse,
  EnableRecipeLinkResponse,
  GetRecipeResponse,
  ListRecipeSharesResponse,
  ListRecipesQueryParams,
  ListRecipesResponse,
  ReportRecipeBody,
  SaveRecipeCopyResponse,
  SaveSharedRecipeResponse,
  ShareRecipeBody,
  ShareRecipeResponse,
  UpdateRecipeBody,
  UpdateRecipeResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import {
  canView,
  copyRecipe,
  sharedWithViewer,
  storage,
  toRecipe,
  toSummaries,
} from "../lib/recipes";
import {
  AUTO_HIDE_REPORTS,
  hiddenUserIds,
  isBanned,
  normalizeUsername,
} from "../lib/moderation";
import { ObjectNotFoundError } from "../lib/objectStorage";

const router: IRouter = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PHOTOS = 6;

function param(req: Request, name: string): string {
  const v = req.params[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

async function findRecipe(id: string): Promise<Recipe | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  const [r] = await db.select().from(recipesTable).where(eq(recipesTable.id, id));
  return r;
}

async function ownedRecipe(req: Request, res: Response): Promise<Recipe | null> {
  const c = ctx(req);
  const recipe = await findRecipe(param(req, "id"));
  if (!recipe || recipe.ownerId !== c.userId) {
    res.status(404).json({ error: "Recipe not found" });
    return null;
  }
  return recipe;
}

const BANNED_MESSAGE = "Your account can't share recipes right now.";

/** Filters for recipes other people can see: not removed, owner not banned, owner not blocked. */
async function visibleToOthers(viewerId: string): Promise<SQL[]> {
  const hidden = [...(await hiddenUserIds(viewerId))];
  const conds: SQL[] = [isNull(recipesTable.hiddenAt), isNull(usersTable.bannedAt)];
  if (hidden.length) conds.push(notInArray(recipesTable.ownerId, hidden));
  return conds;
}

function cleanList(values: string[], maxItems: number, maxLen: number): string[] | string {
  const cleaned = values.map((v) => v.trim()).filter(Boolean);
  if (cleaned.length > maxItems) return `No more than ${maxItems} entries allowed`;
  if (cleaned.some((v) => v.length > maxLen)) return `Each entry must be ${maxLen} characters or fewer`;
  return cleaned;
}

function optionalInt(v: number | null | undefined, max: number): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  return n > 0 && n <= max ? n : null;
}

type ValidRecipe = {
  values: {
    title: string;
    description: string | null;
    ingredients: string[];
    steps: string[];
    servings: number | null;
    prepMinutes: number | null;
    cookMinutes: number | null;
    isPublic: boolean;
  };
  photoPaths: string[];
};

/** Validate input and check every photo was uploaded by this user (or is already on the recipe). */
async function validateInput(
  body: unknown,
  userId: string,
  existing: Recipe | null,
  schema: typeof CreateRecipeBody | typeof UpdateRecipeBody,
): Promise<ValidRecipe | string> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) return parsed.error.message;
  const d = parsed.data;
  const title = d.title.trim();
  if (!title) return "Give your recipe a title";
  if (title.length > 120) return "Title must be 120 characters or fewer";
  const description = d.description?.trim() || null;
  if (description && description.length > 2000) return "Description is too long";
  const ingredients = cleanList(d.ingredients, 100, 300);
  if (typeof ingredients === "string") return `Ingredients: ${ingredients}`;
  const steps = cleanList(d.steps, 100, 2000);
  if (typeof steps === "string") return `Steps: ${steps}`;

  const photoPaths = [...new Set(d.photoPaths)];
  if (photoPaths.length > MAX_PHOTOS) return `Add up to ${MAX_PHOTOS} photos`;
  if (photoPaths.length) {
    const allowed = new Set<string>();
    const uploads = await db
      .select({ objectPath: uploadsTable.objectPath })
      .from(uploadsTable)
      .where(and(eq(uploadsTable.userId, userId), inArray(uploadsTable.objectPath, photoPaths)));
    for (const u of uploads) allowed.add(u.objectPath);
    if (existing) {
      const current = await db
        .select({ objectPath: recipePhotosTable.objectPath })
        .from(recipePhotosTable)
        .where(eq(recipePhotosTable.recipeId, existing.id));
      for (const p of current) allowed.add(p.objectPath);
    }
    for (const p of photoPaths) {
      if (!allowed.has(p)) return "One of the photos could not be found. Try adding it again.";
      try {
        await storage.getObjectEntityFile(p);
      } catch (err) {
        if (err instanceof ObjectNotFoundError) return "A photo didn't finish uploading. Try adding it again.";
        throw err;
      }
    }
  }

  return {
    values: {
      title,
      description,
      ingredients,
      steps,
      servings: optionalInt(d.servings, 1000),
      prepMinutes: optionalInt(d.prepMinutes, 10000),
      cookMinutes: optionalInt(d.cookMinutes, 10000),
      isPublic: d.isPublic,
    },
    photoPaths,
  };
}

router.get("/recipes", async (req, res): Promise<void> => {
  const c = ctx(req);
  const q = ListRecipesQueryParams.safeParse(req.query);
  if (!q.success) {
    res.status(400).json({ error: "scope must be mine, shared, or public" });
    return;
  }
  let rows: Recipe[];
  if (q.data.scope === "mine") {
    rows = await db
      .select()
      .from(recipesTable)
      .where(eq(recipesTable.ownerId, c.userId))
      .orderBy(desc(recipesTable.updatedAt));
  } else if (q.data.scope === "shared") {
    const seen = new Set<string>();
    rows = (
      await db
        .select({ recipe: recipesTable })
        .from(recipesTable)
        .innerJoin(recipeSharesTable, eq(recipeSharesTable.recipeId, recipesTable.id))
        .innerJoin(usersTable, eq(usersTable.id, recipesTable.ownerId))
        .where(
          and(
            sharedWithViewer(c),
            ne(recipesTable.ownerId, c.userId),
            ...(await visibleToOthers(c.userId)),
          ),
        )
        .orderBy(desc(recipeSharesTable.createdAt))
    )
      .map((r) => r.recipe)
      .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
  } else {
    rows = (
      await db
        .select({ recipe: recipesTable })
        .from(recipesTable)
        .innerJoin(usersTable, eq(usersTable.id, recipesTable.ownerId))
        .where(and(eq(recipesTable.isPublic, true), ...(await visibleToOthers(c.userId))))
        .orderBy(desc(recipesTable.updatedAt))
        .limit(50)
    ).map((r) => r.recipe);
  }
  res.json(ListRecipesResponse.parse(await toSummaries(rows, c.userId)));
});

router.post("/recipes", async (req, res): Promise<void> => {
  const c = ctx(req);
  const valid = await validateInput(req.body, c.userId, null, CreateRecipeBody);
  if (typeof valid === "string") {
    res.status(400).json({ error: valid });
    return;
  }
  if (valid.values.isPublic && (await isBanned(c.userId))) {
    res.status(403).json({ error: BANNED_MESSAGE });
    return;
  }
  const recipe = await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(recipesTable)
      .values({ ownerId: c.userId, ...valid.values })
      .returning();
    if (valid.photoPaths.length) {
      await tx.insert(recipePhotosTable).values(
        valid.photoPaths.map((objectPath, position) => ({ recipeId: r!.id, objectPath, position })),
      );
    }
    return r!;
  });
  res.status(201).json(CreateRecipeResponse.parse(await toRecipe(recipe, c, req)));
});

router.get("/recipes/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const recipe = await findRecipe(param(req, "id"));
  if (!recipe || !(await canView(recipe, c))) {
    res.status(404).json({ error: "Recipe not found" });
    return;
  }
  res.json(GetRecipeResponse.parse(await toRecipe(recipe, c, req)));
});

router.patch("/recipes/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  const valid = await validateInput(req.body, c.userId, existing, UpdateRecipeBody);
  if (typeof valid === "string") {
    res.status(400).json({ error: valid });
    return;
  }
  if (valid.values.isPublic && !existing.isPublic && (await isBanned(c.userId))) {
    res.status(403).json({ error: BANNED_MESSAGE });
    return;
  }
  const recipe = await db.transaction(async (tx) => {
    const [r] = await tx
      .update(recipesTable)
      .set({ ...valid.values, updatedAt: new Date() })
      .where(eq(recipesTable.id, existing.id))
      .returning();
    await tx.delete(recipePhotosTable).where(eq(recipePhotosTable.recipeId, existing.id));
    if (valid.photoPaths.length) {
      await tx.insert(recipePhotosTable).values(
        valid.photoPaths.map((objectPath, position) => ({ recipeId: existing.id, objectPath, position })),
      );
    }
    return r!;
  });
  res.json(UpdateRecipeResponse.parse(await toRecipe(recipe, c, req)));
});

router.delete("/recipes/:id", async (req, res): Promise<void> => {
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  await db.delete(recipesTable).where(eq(recipesTable.id, existing.id));
  res.status(204).end();
});

router.get("/recipes/:id/shares", async (req, res): Promise<void> => {
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  const shares = await db
    .select()
    .from(recipeSharesTable)
    .where(eq(recipeSharesTable.recipeId, existing.id))
    .orderBy(recipeSharesTable.createdAt);
  const userIds = shares.map((s) => s.userId).filter((id): id is string => Boolean(id));
  const emails = shares.map((s) => s.email).filter((e): e is string => Boolean(e));
  const byId = new Map<string, string | null>();
  if (userIds.length) {
    const users = await db
      .select({ id: usersTable.id, username: usersTable.username })
      .from(usersTable)
      .where(inArray(usersTable.id, userIds));
    for (const u of users) byId.set(u.id, u.username);
  }
  const knownEmails = new Set<string>();
  if (emails.length) {
    const users = await db
      .select({ email: sql<string>`lower(${usersTable.email})` })
      .from(usersTable)
      .where(inArray(sql`lower(${usersTable.email})`, emails));
    for (const u of users) knownEmails.add(u.email);
  }
  res.json(
    ListRecipeSharesResponse.parse(
      shares.map((s) =>
        s.userId
          ? {
              id: s.id,
              label: byId.get(s.userId) ? `@${byId.get(s.userId)}` : "A Food Inventory user",
              kind: "username",
              hasAccount: true,
            }
          : { id: s.id, label: s.email ?? "", kind: "email", hasAccount: knownEmails.has(s.email ?? "") },
      ),
    ),
  );
});

router.post("/recipes/:id/shares", async (req, res): Promise<void> => {
  const c = ctx(req);
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  const parsed = ShareRecipeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (await isBanned(c.userId)) {
    res.status(403).json({ error: BANNED_MESSAGE });
    return;
  }
  const recipient = parsed.data.recipient.trim();
  const isEmail = !recipient.startsWith("@") && recipient.includes("@");

  if (isEmail) {
    const email = recipient.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "Enter a valid email address" });
      return;
    }
    if (email === c.email.toLowerCase()) {
      res.status(400).json({ error: "This is already your recipe" });
      return;
    }
    await db.insert(recipeSharesTable).values({ recipeId: existing.id, email }).onConflictDoNothing();
    const [share] = await db
      .select()
      .from(recipeSharesTable)
      .where(and(eq(recipeSharesTable.recipeId, existing.id), eq(recipeSharesTable.email, email)));
    const [user] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(sql`lower(${usersTable.email}) = ${email}`);
    res
      .status(201)
      .json(ShareRecipeResponse.parse({ id: share!.id, label: email, kind: "email", hasAccount: Boolean(user) }));
    return;
  }

  const norm = normalizeUsername(recipient);
  const notFound = "No one found with that username";
  if ("error" in norm) {
    res.status(404).json({ error: notFound });
    return;
  }
  const [target] = await db
    .select({ id: usersTable.id, discoverable: usersTable.discoverable, bannedAt: usersTable.bannedAt })
    .from(usersTable)
    .where(eq(usersTable.username, norm.username));
  if (target?.id === c.userId) {
    res.status(400).json({ error: "This is already your recipe" });
    return;
  }
  // Private profiles, banned accounts, and blocks all look the same as "not found".
  if (
    !target ||
    !target.discoverable ||
    target.bannedAt ||
    (await hiddenUserIds(c.userId)).has(target.id)
  ) {
    res.status(404).json({ error: notFound });
    return;
  }
  await db
    .insert(recipeSharesTable)
    .values({ recipeId: existing.id, userId: target.id })
    .onConflictDoNothing();
  const [share] = await db
    .select()
    .from(recipeSharesTable)
    .where(and(eq(recipeSharesTable.recipeId, existing.id), eq(recipeSharesTable.userId, target.id)));
  res.status(201).json(
    ShareRecipeResponse.parse({
      id: share!.id,
      label: `@${norm.username}`,
      kind: "username",
      hasAccount: true,
    }),
  );
});

router.delete("/recipes/:id/shares/:shareId", async (req, res): Promise<void> => {
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  const shareId = param(req, "shareId");
  if (UUID_RE.test(shareId)) {
    await db
      .delete(recipeSharesTable)
      .where(and(eq(recipeSharesTable.id, shareId), eq(recipeSharesTable.recipeId, existing.id)));
  }
  res.status(204).end();
});

router.post("/recipes/:id/link", async (req, res): Promise<void> => {
  const c = ctx(req);
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  if (!existing.shareToken && (await isBanned(c.userId))) {
    res.status(403).json({ error: BANNED_MESSAGE });
    return;
  }
  let recipe = existing;
  if (!existing.shareToken) {
    const [r] = await db
      .update(recipesTable)
      .set({ shareToken: randomBytes(18).toString("base64url") })
      .where(eq(recipesTable.id, existing.id))
      .returning();
    recipe = r!;
  }
  res.json(EnableRecipeLinkResponse.parse(await toRecipe(recipe, c, req)));
});

router.delete("/recipes/:id/link", async (req, res): Promise<void> => {
  const c = ctx(req);
  const existing = await ownedRecipe(req, res);
  if (!existing) return;
  const [r] = await db
    .update(recipesTable)
    .set({ shareToken: null })
    .where(eq(recipesTable.id, existing.id))
    .returning();
  res.json(DisableRecipeLinkResponse.parse(await toRecipe(r!, c, req)));
});

router.post("/recipes/:id/save", async (req, res): Promise<void> => {
  const c = ctx(req);
  const source = await findRecipe(param(req, "id"));
  if (!source || !(await canView(source, c))) {
    res.status(404).json({ error: "Recipe not found" });
    return;
  }
  const copy = await copyRecipe(source, c.userId);
  res.status(201).json(SaveRecipeCopyResponse.parse(await toRecipe(copy, c, req)));
});

router.post("/shared-recipes/:token/save", async (req, res): Promise<void> => {
  const c = ctx(req);
  const token = param(req, "token");
  const [source] = token
    ? await db.select().from(recipesTable).where(eq(recipesTable.shareToken, token))
    : [];
  if (!source || source.hiddenAt || (await isBanned(source.ownerId))) {
    res.status(404).json({ error: "This share link is no longer active" });
    return;
  }
  const copy = await copyRecipe(source, c.userId);
  res.status(201).json(SaveSharedRecipeResponse.parse(await toRecipe(copy, c, req)));
});

router.post("/recipes/:id/report", async (req, res): Promise<void> => {
  const c = ctx(req);
  const recipe = await findRecipe(param(req, "id"));
  if (!recipe || !(await canView(recipe, c))) {
    res.status(404).json({ error: "Recipe not found" });
    return;
  }
  if (recipe.ownerId === c.userId) {
    res.status(400).json({ error: "You can't report your own recipe" });
    return;
  }
  const parsed = ReportRecipeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a reason for the report" });
    return;
  }
  const details = parsed.data.details?.trim().slice(0, 1000) || null;
  await db
    .insert(recipeReportsTable)
    .values({ recipeId: recipe.id, reporterId: c.userId, reason: parsed.data.reason, details })
    .onConflictDoUpdate({
      target: [recipeReportsTable.recipeId, recipeReportsTable.reporterId],
      set: { reason: parsed.data.reason, details, resolvedAt: null, createdAt: new Date() },
    });
  const [open] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(recipeReportsTable)
    .where(and(eq(recipeReportsTable.recipeId, recipe.id), isNull(recipeReportsTable.resolvedAt)));
  if ((open?.n ?? 0) >= AUTO_HIDE_REPORTS && !recipe.hiddenAt) {
    await db.update(recipesTable).set({ hiddenAt: new Date() }).where(eq(recipesTable.id, recipe.id));
    req.log.info({ recipeId: recipe.id }, "Recipe auto-hidden after reports");
  }
  res.status(204).end();
});

router.post("/recipes/:id/block-author", async (req, res): Promise<void> => {
  const c = ctx(req);
  const recipe = await findRecipe(param(req, "id"));
  if (!recipe || !(await canView(recipe, c))) {
    res.status(404).json({ error: "Recipe not found" });
    return;
  }
  if (recipe.ownerId === c.userId) {
    res.status(400).json({ error: "You can't block yourself" });
    return;
  }
  await db
    .insert(userBlocksTable)
    .values({ blockerId: c.userId, blockedId: recipe.ownerId })
    .onConflictDoNothing();
  res.status(204).end();
});

router.delete("/recipes/:id/shared-with-me", async (req, res): Promise<void> => {
  const c = ctx(req);
  const id = param(req, "id");
  if (UUID_RE.test(id)) {
    await db
      .delete(recipeSharesTable)
      .where(and(eq(recipeSharesTable.recipeId, id), sharedWithViewer(c)));
  }
  res.status(204).end();
});

export default router;
