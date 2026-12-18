import { Router, type IRouter } from "express";
import { and, asc, eq } from "drizzle-orm";
import { db, membersTable, userBlocksTable, usersTable } from "@workspace/db";
import {
  GetMeResponse,
  InviteMemberBody,
  InviteMemberResponse,
  ListBlockedUsersResponse,
  ListMembersResponse,
  UpdateMeBody,
  UpdateMeResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import { authorNames } from "../lib/recipes";
import { normalizeUsername, staffRole } from "../lib/moderation";

const router: IRouter = Router();

async function meResponse(req: Parameters<typeof ctx>[0]) {
  const c = ctx(req);
  const [user] = await db
    .select({ username: usersTable.username, discoverable: usersTable.discoverable })
    .from(usersTable)
    .where(eq(usersTable.id, c.userId));
  const role = await staffRole(c);
  return GetMeResponse.parse({
    id: c.userId,
    email: c.email,
    householdId: c.householdId,
    householdName: c.householdName,
    username: user?.username ?? null,
    discoverable: user?.discoverable ?? true,
    isAdmin: role !== null,
    isOwner: role === "owner",
  });
}

router.get("/me", async (req, res): Promise<void> => {
  res.json(await meResponse(req));
});

router.patch("/me", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = UpdateMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const set: { username?: string | null; discoverable?: boolean } = {};
  if (parsed.data.username !== undefined) {
    const raw = parsed.data.username?.trim() ?? "";
    if (!raw) {
      set.username = null;
    } else {
      const norm = normalizeUsername(raw);
      if ("error" in norm) {
        res.status(400).json({ error: norm.error });
        return;
      }
      const [taken] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.username, norm.username));
      if (taken && taken.id !== c.userId) {
        res.status(409).json({ error: "That username is taken" });
        return;
      }
      set.username = norm.username;
    }
  }
  if (parsed.data.discoverable !== undefined) set.discoverable = parsed.data.discoverable;
  if (Object.keys(set).length) {
    try {
      await db.update(usersTable).set(set).where(eq(usersTable.id, c.userId));
    } catch (err) {
      // Unique index race: someone claimed the username between check and update.
      if ((err as { cause?: { code?: string }; code?: string }).code === "23505" ||
          (err as { cause?: { code?: string } }).cause?.code === "23505") {
        res.status(409).json({ error: "That username is taken" });
        return;
      }
      throw err;
    }
  }
  res.json(UpdateMeResponse.parse(await meResponse(req)));
});

router.get("/me/blocks", async (req, res): Promise<void> => {
  const c = ctx(req);
  const rows = await db
    .select()
    .from(userBlocksTable)
    .where(eq(userBlocksTable.blockerId, c.userId))
    .orderBy(asc(userBlocksTable.createdAt));
  const names = await authorNames(rows.map((r) => r.blockedId));
  res.json(
    ListBlockedUsersResponse.parse(
      rows.map((r) => ({ id: r.id, name: names.get(r.blockedId) ?? "A home cook" })),
    ),
  );
});

router.delete("/me/blocks/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const id = String(req.params.id);
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    await db
      .delete(userBlocksTable)
      .where(and(eq(userBlocksTable.id, id), eq(userBlocksTable.blockerId, c.userId)));
  }
  res.status(204).end();
});

router.get("/household/members", async (req, res): Promise<void> => {
  const c = ctx(req);
  const members = await db
    .select()
    .from(membersTable)
    .where(eq(membersTable.householdId, c.householdId))
    .orderBy(membersTable.createdAt);
  res.json(
    ListMembersResponse.parse(
      members.map((m) => ({ id: m.id, email: m.email, status: m.status })),
    ),
  );
});

router.post("/household/invites", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = InviteMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  if (!email.includes("@")) {
    res.status(400).json({ error: "Enter a valid email address" });
    return;
  }
  const [existing] = await db
    .select()
    .from(membersTable)
    .where(
      and(
        eq(membersTable.householdId, c.householdId),
        eq(membersTable.email, email),
      ),
    );
  if (existing) {
    res.status(400).json({ error: "That email is already a member or invited" });
    return;
  }
  const [member] = await db
    .insert(membersTable)
    .values({ householdId: c.householdId, email, status: "invited" })
    .returning();
  res.status(201).json(
    InviteMemberResponse.parse({
      id: member!.id,
      email: member!.email,
      status: member!.status,
    }),
  );
});

router.delete("/household/invites/:id", async (req, res): Promise<void> => {
  const c = ctx(req);
  const id = String(req.params.id);
  const [member] = await db
    .select()
    .from(membersTable)
    .where(
      and(eq(membersTable.id, id), eq(membersTable.householdId, c.householdId)),
    );
  if (!member) {
    res.status(404).json({ error: "Member not found" });
    return;
  }
  if (member.userId === c.userId) {
    res.status(400).json({ error: "You cannot remove yourself" });
    return;
  }
  await db.delete(membersTable).where(eq(membersTable.id, id));
  res.sendStatus(204);
});

export default router;
