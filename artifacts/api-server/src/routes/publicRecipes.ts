import { Router, type IRouter, type Request } from "express";
import { getAuth } from "@clerk/express";
import { asc, eq } from "drizzle-orm";
import { db, recipePhotosTable, recipesTable, type Recipe } from "@workspace/db";
import { isBanned } from "../lib/moderation";
import { GetSharedRecipeResponse } from "@workspace/api-zod";
import {
  authorNames,
  FALLBACK_AUTHOR,
  appLinkFor,
  publicBaseUrl,
  storage,
  toRecipe,
} from "../lib/recipes";

// Routes reachable without signing in. Only recipes whose owner turned on the
// share link (shareToken) are visible here; the token is the capability.
const router: IRouter = Router();

function tokenParam(req: Request): string {
  const v = req.params.token;
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

async function byToken(token: string): Promise<Recipe | undefined> {
  if (!token || token.length > 64) return undefined;
  const [r] = await db.select().from(recipesTable).where(eq(recipesTable.shareToken, token));
  // Removed recipes and banned accounts' recipes aren't reachable by link.
  if (!r || r.hiddenAt || (await isBanned(r.ownerId))) return undefined;
  return r;
}

router.get("/shared-recipes/:token", async (req, res): Promise<void> => {
  const recipe = await byToken(tokenParam(req));
  if (!recipe) {
    res.status(404).json({ error: "This share link is no longer active" });
    return;
  }
  const viewerId = getAuth(req)?.userId ?? null;
  const viewer = viewerId ? { userId: viewerId, email: "" } : null;
  res.json(GetSharedRecipeResponse.parse(await toRecipe(recipe, viewer, req)));
});

router.get("/r/:token/photo", async (req, res): Promise<void> => {
  const recipe = await byToken(tokenParam(req));
  if (!recipe) {
    res.status(404).end();
    return;
  }
  const [photo] = await db
    .select()
    .from(recipePhotosTable)
    .where(eq(recipePhotosTable.recipeId, recipe.id))
    .orderBy(asc(recipePhotosTable.position))
    .limit(1);
  if (!photo) {
    res.status(404).end();
    return;
  }
  res.set("Cache-Control", "public, max-age=600");
  res.redirect(302, await storage.getObjectEntityReadURL(photo.objectPath, 3600));
});

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function page(title: string, body: string, meta = ""): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${meta}
<style>
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;background:#F9F6F0;color:#2D3A2C;line-height:1.5}
main{max-width:640px;margin:0 auto;padding:0 0 48px}
.hero{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:#E8E3DA}
.wrap{padding:20px}
h1{font-size:28px;margin:0 0 4px}
.by{color:#8C998B;margin:0 0 16px}
.meta{display:flex;gap:12px;flex-wrap:wrap;margin:0 0 16px;color:#4F6F52;font-weight:600;font-size:14px}
h2{font-size:18px;margin:24px 0 8px}
ul,ol{padding-left:22px;margin:0}
li{margin:6px 0}
.cta{position:sticky;bottom:0;background:#fff;border-top:1px solid #E8E3DA;padding:14px 20px;display:flex;flex-direction:column;gap:8px;text-align:center}
.btn{display:block;background:#4F6F52;color:#fff;text-decoration:none;font-weight:600;padding:14px;border-radius:12px}
.hint{font-size:13px;color:#8C998B;margin:0}
</style></head><body><main>${body}</main></body></html>`;
}

router.get("/r/:token", async (req, res): Promise<void> => {
  const token = tokenParam(req);
  const recipe = await byToken(token);
  res.set("Content-Type", "text/html; charset=utf-8");
  if (!recipe) {
    res
      .status(404)
      .send(
        page(
          "Recipe not available",
          `<div class="wrap"><h1>This recipe isn't available</h1><p class="by">The owner may have turned off sharing for this link.</p></div>`,
        ),
      );
    return;
  }
  const author = (await authorNames([recipe.ownerId])).get(recipe.ownerId) ?? FALLBACK_AUTHOR;
  const [photo] = await db
    .select({ id: recipePhotosTable.id })
    .from(recipePhotosTable)
    .where(eq(recipePhotosTable.recipeId, recipe.id))
    .limit(1);
  const base = publicBaseUrl(req);
  const pageUrl = `${base}/api/r/${encodeURIComponent(token)}`;
  const photoUrl = photo ? `${pageUrl}/photo` : null;
  const appLink = appLinkFor(token);
  const description = recipe.description?.trim() || `A recipe shared by ${author} on Food Inventory.`;

  const meta = `
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(recipe.title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(pageUrl)}">
${photoUrl ? `<meta property="og:image" content="${esc(photoUrl)}"><meta name="twitter:card" content="summary_large_image">` : `<meta name="twitter:card" content="summary">`}`;

  const times = [
    recipe.servings ? `Serves ${recipe.servings}` : null,
    recipe.prepMinutes ? `Prep ${recipe.prepMinutes} min` : null,
    recipe.cookMinutes ? `Cook ${recipe.cookMinutes} min` : null,
  ].filter(Boolean) as string[];

  const body = `
${photoUrl ? `<img class="hero" src="${esc(photoUrl)}" alt="${esc(recipe.title)}">` : ""}
<div class="wrap">
<h1>${esc(recipe.title)}</h1>
<p class="by">by ${esc(author)}</p>
${times.length ? `<div class="meta">${times.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
${recipe.description ? `<p>${esc(recipe.description)}</p>` : ""}
${recipe.ingredients.length ? `<h2>Ingredients</h2><ul>${recipe.ingredients.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}
${recipe.steps.length ? `<h2>Steps</h2><ol>${recipe.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
</div>
<div class="cta">
<a class="btn" href="${esc(appLink)}">Open in Food Inventory</a>
<p class="hint">Have the app? Open this recipe there to save it to your own collection.</p>
</div>`;
  res.send(page(`${recipe.title} · Food Inventory`, body, meta));
});

export default router;
