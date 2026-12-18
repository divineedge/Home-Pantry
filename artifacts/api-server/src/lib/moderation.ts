import { eq, or } from "drizzle-orm";
import { db, userBlocksTable, usersTable } from "@workspace/db";

/** Open reports needed before a community recipe is hidden automatically. */
export const AUTO_HIDE_REPORTS = 3;

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const RESERVED = new Set([
  "admin",
  "administrator",
  "moderator",
  "support",
  "help",
  "foodinventory",
  "food_inventory",
  "pantrymanager",
  "official",
  "staff",
  "you",
]);

/** Normalize "@Chef_Ana" → "chef_ana". Returns an error message when invalid. */
export function normalizeUsername(raw: string): { username: string } | { error: string } {
  const username = raw.trim().replace(/^@/, "").toLowerCase();
  if (!USERNAME_RE.test(username)) {
    return { error: "Usernames are 3–20 characters: letters, numbers, and underscores" };
  }
  if (RESERVED.has(username)) return { error: "That username isn't available" };
  return { username };
}

export function displayUsername(username: string | null | undefined): string | null {
  return username ? `@${username}` : null;
}

/** The app owner(s) are configured by email in ADMIN_EMAILS (comma separated). */
export function isOwnerEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email) && list.includes(email.toLowerCase());
}

/** User ids hidden from this viewer: people they blocked and people who blocked them. */
export async function hiddenUserIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ blockerId: userBlocksTable.blockerId, blockedId: userBlocksTable.blockedId })
    .from(userBlocksTable)
    .where(or(eq(userBlocksTable.blockerId, userId), eq(userBlocksTable.blockedId, userId)));
  const ids = new Set<string>();
  for (const r of rows) ids.add(r.blockerId === userId ? r.blockedId : r.blockerId);
  return ids;
}

export async function isBanned(userId: string): Promise<boolean> {
  const [u] = await db
    .select({ bannedAt: usersTable.bannedAt })
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  return Boolean(u?.bannedAt);
}

export type StaffRole = "owner" | "moderator" | null;

/** Owner comes from ADMIN_EMAILS; moderators are appointed by the owner in the app. */
export async function staffRole(viewer: { userId: string; email: string }): Promise<StaffRole> {
  if (isOwnerEmail(viewer.email)) return "owner";
  const [u] = await db
    .select({ moderatorSince: usersTable.moderatorSince, bannedAt: usersTable.bannedAt })
    .from(usersTable)
    .where(eq(usersTable.id, viewer.userId));
  return u?.moderatorSince && !u.bannedAt ? "moderator" : null;
}
