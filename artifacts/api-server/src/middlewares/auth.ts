import type { NextFunction, Request, Response } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import { and, eq } from "drizzle-orm";
import {
  db,
  householdsTable,
  housesTable,
  locationsTable,
  membersTable,
  storesTable,
  usersTable,
} from "@workspace/db";

export interface AuthContext {
  userId: string;
  email: string;
  householdId: string;
  householdName: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authContext?: AuthContext;
    }
  }
}

const DEFAULT_LOCATIONS: {
  name: string;
  kind: string;
  lowStockThreshold: number | null;
}[] = [
  { name: "Pantry", kind: "final", lowStockThreshold: null },
  { name: "Kitchen Fridge", kind: "final", lowStockThreshold: null },
  { name: "Freezer", kind: "storage", lowStockThreshold: 2 },
  { name: "Storage Room", kind: "storage", lowStockThreshold: 2 },
];

async function provisionUser(userId: string): Promise<AuthContext> {
  const [existing] = await db
    .select({
      userId: usersTable.id,
      email: usersTable.email,
      householdId: usersTable.householdId,
      householdName: householdsTable.name,
    })
    .from(usersTable)
    .innerJoin(
      householdsTable,
      eq(usersTable.householdId, householdsTable.id),
    )
    .where(eq(usersTable.id, userId));

  if (existing) return existing;

  // First request from this user — look up their email in Clerk.
  const clerkUser = await clerkClient.users.getUser(userId);
  const email = (
    clerkUser.primaryEmailAddress?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    ""
  ).toLowerCase();

  // If this email was invited to an existing household, join it.
  const [invite] = email
    ? await db
        .select()
        .from(membersTable)
        .where(
          and(eq(membersTable.email, email), eq(membersTable.status, "invited")),
        )
    : [];

  let householdId: string;
  let householdName: string;

  if (invite) {
    householdId = invite.householdId;
    await db
      .update(membersTable)
      .set({ status: "active", userId })
      .where(eq(membersTable.id, invite.id));
    const [hh] = await db
      .select()
      .from(householdsTable)
      .where(eq(householdsTable.id, householdId));
    householdName = hh?.name ?? "Household";
  } else {
    const [hh] = await db
      .insert(householdsTable)
      .values({ name: "Our Household" })
      .returning();
    if (!hh) throw new Error("Failed to create household");
    householdId = hh.id;
    householdName = hh.name;

    await db
      .insert(membersTable)
      .values({ householdId, email, userId, status: "active" });

    // Bootstrap a first house with common locations and a couple of stores.
    const [house] = await db
      .insert(housesTable)
      .values({ householdId, name: "Main House" })
      .returning();
    if (house) {
      await db.insert(locationsTable).values(
        DEFAULT_LOCATIONS.map((l) => ({
          houseId: house.id,
          name: l.name,
          kind: l.kind,
          lowStockThreshold: l.lowStockThreshold,
        })),
      );
    }
    await db
      .insert(storesTable)
      .values([{ householdId, name: "Grocery Store" }]);
  }

  await db.insert(usersTable).values({ id: userId, email, householdId });

  return { userId, email, householdId, householdName };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuth(req);
    const userId = auth?.userId;
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.authContext = await provisionUser(userId);
    next();
  } catch (err) {
    req.log.error({ err }, "Auth provisioning failed");
    res.status(500).json({ error: "Authentication failed" });
  }
}

export function ctx(req: Request): AuthContext {
  if (!req.authContext) throw new Error("Missing auth context");
  return req.authContext;
}
