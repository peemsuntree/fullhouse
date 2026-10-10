import "server-only";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { notifications, users } from "@/db/schema";
import type { Tx } from "@/db";

/**
 * Notifications go to the in-app outbox; the jobs runner (scripts/jobs.ts)
 * sends email and LINE (via the Full House LINE Official Account) when configured.
 * Kinds: shortlist_published, pick_requested, pick_confirmed, pick_declined,
 * booking_reminder, payment_sent, invoice_issued, no_longer_available, …
 */
export type Note = { kind: string; title: string; body?: string; link?: string };

export async function notifyUsers(tx: Tx, userIds: (string | null | undefined)[], note: Note) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  await tx.insert(notifications).values(ids.map((userId) => ({ userId, ...note })));
}

/** Venue users (owners + managers, optionally the door). */
export async function venueUserIds(tx: Tx, venueId: string, opts: { door?: boolean } = {}) {
  const roles = opts.door ? (["owner", "manager", "front_of_house"] as const) : (["owner", "manager"] as const);
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.venueId, venueId), inArray(users.venueRole, [...roles]), eq(users.status, "active"), isNull(users.deletedAt)));
  return rows.map((r) => r.id);
}

export async function founderIds(tx: Tx) {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "founder"), eq(users.status, "active"), isNull(users.deletedAt)));
  return rows.map((r) => r.id);
}

/** The KOL's own user account, if they have one. */
export async function personUserIds(tx: Tx, personId: string) {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.personId, personId), or(eq(users.status, "active"), eq(users.status, "invited")), isNull(users.deletedAt)));
  return rows.map((r) => r.id);
}
