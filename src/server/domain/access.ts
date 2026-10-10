import "server-only";
import { eq } from "drizzle-orm";
import { venues } from "@/db/schema";
import type { Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { RuleError } from "./errors";

/**
 * Explicit authorization for domain functions that run as fh_system.
 * Reads elsewhere are protected by RLS; these checks guard the writes.
 */
export function isFounder(u: AuthUser) {
  return u.role === "founder";
}

export function isStaff(u: AuthUser) {
  return u.role === "founder" || u.role === "pic";
}

/** Founder, or the PIC assigned to this venue (or to this booking). */
export async function assertStaffForVenue(tx: Tx, u: AuthUser, venueId: string, bookingPicId?: string | null) {
  if (u.role === "founder") return;
  if (u.role !== "pic") throw new RuleError("Only Full House staff can do this.");
  if (bookingPicId && bookingPicId === u.id) return;
  const [v] = await tx.select({ pic: venues.picUserId }).from(venues).where(eq(venues.id, venueId));
  if (!v || v.pic !== u.id) throw new RuleError("This venue isn't assigned to you.");
}

/** Venue owner/manager of this venue (or a founder acting on its behalf). */
export function assertVenueManager(u: AuthUser, venueId: string) {
  if (u.role === "founder") return;
  if (u.role === "venue" && u.venueId === venueId && (u.venueRole === "owner" || u.venueRole === "manager")) return;
  throw new RuleError("Only the venue's owner or manager can do this.");
}

/** Anyone working the door for this venue: venue users, its PIC, founders. */
export async function assertDoor(tx: Tx, u: AuthUser, venueId: string, bookingPicId?: string | null) {
  if (u.role === "venue" && u.venueId === venueId) return "venue" as const;
  await assertStaffForVenue(tx, u, venueId, bookingPicId);
  return "pic" as const;
}

export function assertFounder(u: AuthUser) {
  if (u.role !== "founder") throw new RuleError("Only founders can do this.");
}

export function requireReason(reason: string | null | undefined, what = "this change") {
  const r = (reason ?? "").trim();
  if (r.length < 3) throw new RuleError(`A reason is required for ${what}.`);
  return r;
}
