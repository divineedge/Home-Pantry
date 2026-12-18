import type { Request } from "express";
import { and, asc, count, eq, inArray, or } from "drizzle-orm";
import {
  db,
  recipePhotosTable,
  recipeSharesTable,
  recipesTable,
  usersTable,
  type Recipe,
} from "@workspace/db";
import { ObjectStorageService } from "./objectStorage";
import { displayUsername, hiddenUserIds, isBanned, staffRole } from "./moderation";

export const storage = new ObjectStorageService();

export const APP_SCHEME = "pantrymanager";
export const FALLBACK_AUTHOR = "A home cook";

export interface Viewer {
  userId: string;
  email: string;
}

export function publicBaseUrl(req: Request): string {
  const host = req.get("x-forwarded-host") ?? req.get("host") ?? "";
  return `https://${host}`;
}

export function shareUrlFor(req: Request, token: string): string {
  return `${publicBaseUrl(req)}/api/r/${encodeURIComponent(token)}`;
}

export function appLinkFor(token: string): string {
  return `${APP_SCHEME}://shared/${encodeURIComponent(token)}`;
}

/** Share rows that give this viewer access (shared by their email or their username). */
export function sharedWithViewer(viewer: Viewer) {
  return or(
    eq(recipeSharesTable.email, viewer.email.toLowerCase()),
    eq(recipeSharesTable.userId, viewer.userId),
  );
}

async function isSharedWith(recipeId: string, viewer: Viewer): Promise<boolean> {
  const [share] = await db
    .select({ id: recipeSharesTable.id })
    .from(recipeSharesTable)
    .where(and(eq(recipeSharesTable.recipeId, recipeId), sharedWithViewer(viewer)));
  return Boolean(share);
}

/**
 * Can this signed-in viewer see the recipe? Owners always can, and so can the
 * app owner and moderators (to moderate). Everyone else needs it to be public or shared with them, and
 * it must not be removed, from a banned account, or from someone they blocked
 * (or who blocked them).
 */
export async function canView(recipe: Recipe, viewer: Viewer): Promise<boolean> {
  if (recipe.ownerId === viewer.userId) return true;
  if (await staffRole(viewer)) return true;
  if (recipe.hiddenAt) return false;
  if (await isBanned(recipe.ownerId)) return false;
  if ((await hiddenUserIds(viewer.userId)).has(recipe.ownerId)) return false;
  return recipe.isPublic || (await isSharedWith(recipe.id, viewer));
}

/** Public name for each user: "@username", or a generic fallback. Never the email. */
export async function authorNames(ownerIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ownerIds.length === 0) return map;
  const rows = await db
    .select({ id: usersTable.id, username: usersTable.username })
    .from(usersTable)
    .where(inArray(usersTable.id, [...new Set(ownerIds)]));
  for (const r of rows) map.set(r.id, displayUsername(r.username) ?? FALLBACK_AUTHOR);
  return map;
}

async function signPhoto(objectPath: string): Promise<string> {
  return storage.getObjectEntityReadURL(objectPath, 3600);
}

export async function toSummaries(recipes: Recipe[], viewerId: string | null) {
  const ids = recipes.map((r) => r.id);
  const photos = ids.length
    ? await db
        .select()
        .from(recipePhotosTable)
        .where(inArray(recipePhotosTable.recipeId, ids))
        .orderBy(asc(recipePhotosTable.position))
    : [];
  const cover = new Map<string, string>();
  for (const p of photos) if (!cover.has(p.recipeId)) cover.set(p.recipeId, p.objectPath);
  const names = await authorNames(recipes.map((r) => r.ownerId));

  return Promise.all(
    recipes.map(async (r) => {
      const coverPath = cover.get(r.id);
      return {
        id: r.id,
        title: r.title,
        description: r.description,
        coverPhotoUrl: coverPath ? await signPhoto(coverPath) : null,
        authorName: r.ownerId === viewerId ? "You" : (names.get(r.ownerId) ?? FALLBACK_AUTHOR),
        isOwner: r.ownerId === viewerId,
        isPublic: r.isPublic,
        isHidden: Boolean(r.hiddenAt),
        updatedAt: r.updatedAt.toISOString(),
      };
    }),
  );
}

export async function toRecipe(recipe: Recipe, viewer: Viewer | null, req: Request) {
  const isOwner = recipe.ownerId === viewer?.userId;
  const photos = await db
    .select()
    .from(recipePhotosTable)
    .where(eq(recipePhotosTable.recipeId, recipe.id))
    .orderBy(asc(recipePhotosTable.position));
  const names = await authorNames([recipe.ownerId]);
  let sharedWithCount = 0;
  if (isOwner) {
    const [row] = await db
      .select({ n: count() })
      .from(recipeSharesTable)
      .where(eq(recipeSharesTable.recipeId, recipe.id));
    sharedWithCount = Number(row?.n ?? 0);
  }
  return {
    id: recipe.id,
    title: recipe.title,
    description: recipe.description,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    photos: await Promise.all(
      photos.map(async (p) => ({
        id: p.id,
        objectPath: p.objectPath,
        url: await signPhoto(p.objectPath),
      })),
    ),
    authorName: isOwner ? "You" : (names.get(recipe.ownerId) ?? FALLBACK_AUTHOR),
    isOwner,
    isPublic: recipe.isPublic,
    shareUrl: isOwner && recipe.shareToken ? shareUrlFor(req, recipe.shareToken) : null,
    appLink: isOwner && recipe.shareToken ? appLinkFor(recipe.shareToken) : null,
    sharedWithCount,
    isHidden: Boolean(recipe.hiddenAt),
    isSharedWithMe: !isOwner && viewer ? await isSharedWith(recipe.id, viewer) : false,
    updatedAt: recipe.updatedAt.toISOString(),
  };
}

/** Copy a recipe (and its photo references) into the viewer's own recipes. */
export async function copyRecipe(source: Recipe, userId: string): Promise<Recipe> {
  return db.transaction(async (tx) => {
    const [copy] = await tx
      .insert(recipesTable)
      .values({
        ownerId: userId,
        title: source.title,
        description: source.description,
        ingredients: source.ingredients,
        steps: source.steps,
        servings: source.servings,
        prepMinutes: source.prepMinutes,
        cookMinutes: source.cookMinutes,
        isPublic: false,
        savedFromRecipeId: source.id,
      })
      .returning();
    const photos = await tx
      .select()
      .from(recipePhotosTable)
      .where(eq(recipePhotosTable.recipeId, source.id))
      .orderBy(asc(recipePhotosTable.position));
    if (photos.length) {
      await tx.insert(recipePhotosTable).values(
        photos.map((p) => ({
          recipeId: copy!.id,
          objectPath: p.objectPath,
          position: p.position,
        })),
      );
    }
    return copy!;
  });
}
