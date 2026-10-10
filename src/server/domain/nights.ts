import "server-only";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { bookings, shortlists, venueNights, venueSlotPatterns, venues } from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { addDays, bkkToday, dow, hm, type ISODate } from "@/lib/time";
import { assertVenueManager } from "./access";
import { RuleError } from "./errors";

/**
 * Opening slots. Each venue gives Full House a number of open slots per night;
 * KOLs and F&F guests both count (every person in a group counts). No slots set
 * → no shortlist. Requested + confirmed can never exceed open slots.
 */

export const ACTIVE_STATUSES = ["requested", "confirmed", "attended", "disputed"] as const;

/** Slots used on a venue night = pax of requested/confirmed/attended/disputed bookings. */
export async function slotsUsed(tx: Tx, venueNightId: string) {
  const [r] = await tx
    .select({
      used: sql<number>`coalesce(sum(${bookings.pax}), 0)::int`,
      confirmed: sql<number>`coalesce(sum(${bookings.pax}) filter (where ${bookings.status} in ('confirmed','attended','disputed')), 0)::int`,
      requested: sql<number>`coalesce(sum(${bookings.pax}) filter (where ${bookings.status} = 'requested'), 0)::int`,
    })
    .from(bookings)
    .where(and(eq(bookings.venueNightId, venueNightId), inArray(bookings.status, [...ACTIVE_STATUSES])));
  return { used: r?.used ?? 0, confirmed: r?.confirmed ?? 0, requested: r?.requested ?? 0 };
}

/** Get or create the venue_nights row (times default from the venue). */
export async function ensureVenueNight(tx: Tx, venueId: string, night: ISODate) {
  const [found] = await tx.select().from(venueNights).where(and(eq(venueNights.venueId, venueId), eq(venueNights.night, night)));
  if (found) return found;
  const [v] = await tx.select().from(venues).where(eq(venues.id, venueId));
  if (!v) throw new RuleError("Venue not found");
  const [pat] = await tx
    .select()
    .from(venueSlotPatterns)
    .where(and(eq(venueSlotPatterns.venueId, venueId), eq(venueSlotPatterns.dow, dow(night))));
  const [row] = await tx
    .insert(venueNights)
    .values({
      venueId,
      night,
      checkIn: pat?.checkIn ?? v.defaultCheckIn,
      checkOut: pat?.checkOut ?? v.defaultCheckOut,
    })
    .onConflictDoNothing()
    .returning();
  if (row) return row;
  const [again] = await tx.select().from(venueNights).where(and(eq(venueNights.venueId, venueId), eq(venueNights.night, night)));
  return again;
}

export type NightInput = {
  openSlots?: number | null;
  closed?: boolean;
  checkIn?: string | null;
  checkOut?: string | null;
  dressCode?: string | null;
  notes?: string | null;
  tagHandles?: string | null;
};

/**
 * Venue owner/manager (or a founder on the venue's behalf) sets a night.
 * - Up to a month ahead, not in the past.
 * - The venue can change slots until it confirms its picks (founders can always).
 * - Can't go below the number already confirmed without cancelling first.
 */
export async function setNight(u: AuthUser, venueId: string, night: ISODate, input: NightInput) {
  assertVenueManager(u, venueId);
  const today = bkkToday();
  if (night < addDays(today, -1)) throw new RuleError("That night has passed.");
  if (night > addDays(today, 62)) throw new RuleError("Slots can be set up to two months ahead.");
  return withSystem({ userId: u.id }, async (tx) => {
    const vn = await ensureVenueNight(tx, venueId, night);
    if (input.openSlots !== undefined && input.openSlots !== null) {
      if (input.openSlots < 0 || input.openSlots > 200) throw new RuleError("Slots must be between 0 and 200.");
      const used = await slotsUsed(tx, vn.id);
      if (input.openSlots < used.confirmed)
        throw new RuleError(`${used.confirmed} already confirmed — cancel a booking before going lower.`);
      if (u.role !== "founder") {
        const [sl] = await tx.select().from(shortlists).where(eq(shortlists.venueNightId, vn.id));
        if (sl?.venueConfirmedAt && input.openSlots !== vn.openSlots)
          throw new RuleError("Picks are confirmed for this night — ask your PIC to change slots.");
      }
    }
    if (input.closed) {
      const used = await slotsUsed(tx, vn.id);
      if (used.confirmed + used.requested > 0) throw new RuleError("Guests are booked this night — cancel them before closing.");
    }
    const [row] = await tx
      .update(venueNights)
      .set({
        ...(input.openSlots !== undefined ? { openSlots: input.closed ? 0 : input.openSlots } : {}),
        ...(input.closed !== undefined ? { closed: input.closed, ...(input.closed ? { openSlots: 0 } : {}) } : {}),
        ...(input.checkIn !== undefined ? { checkIn: input.checkIn } : {}),
        ...(input.checkOut !== undefined ? { checkOut: input.checkOut } : {}),
        ...(input.dressCode !== undefined ? { dressCode: input.dressCode } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.tagHandles !== undefined ? { tagHandles: input.tagHandles } : {}),
        manual: true,
        setBy: u.id,
        setAt: new Date(),
      })
      .where(eq(venueNights.id, vn.id))
      .returning();
    return row;
  });
}

/** Back to the weekly pattern for one night (V10 "Back to pattern"). */
export async function resetNightToPattern(u: AuthUser, venueId: string, night: ISODate) {
  assertVenueManager(u, venueId);
  return withSystem({ userId: u.id }, async (tx) => {
    const vn = await ensureVenueNight(tx, venueId, night);
    const [v] = await tx.select().from(venues).where(eq(venues.id, venueId));
    const [pat] = await tx
      .select()
      .from(venueSlotPatterns)
      .where(and(eq(venueSlotPatterns.venueId, venueId), eq(venueSlotPatterns.dow, dow(night))));
    const slots = pat?.slots ?? null;
    const used = await slotsUsed(tx, vn.id);
    if (slots !== null && slots < used.confirmed) throw new RuleError(`${used.confirmed} already confirmed.`);
    await tx
      .update(venueNights)
      .set({
        openSlots: slots,
        closed: slots === 0,
        checkIn: pat?.checkIn ?? v.defaultCheckIn,
        checkOut: pat?.checkOut ?? v.defaultCheckOut,
        manual: false,
        setBy: u.id,
        setAt: new Date(),
      })
      .where(eq(venueNights.id, vn.id));
  });
}

/** Weekly pattern row: slots 0 = closed that weekday. */
export async function setPattern(u: AuthUser, venueId: string, d: number, slots: number, checkIn?: string | null, checkOut?: string | null) {
  assertVenueManager(u, venueId);
  if (d < 0 || d > 6) throw new RuleError("Bad weekday");
  if (slots < 0 || slots > 200) throw new RuleError("Slots must be between 0 and 200.");
  await withSystem({ userId: u.id }, (tx) =>
    tx
      .insert(venueSlotPatterns)
      .values({ venueId, dow: d, slots, checkIn: checkIn ?? null, checkOut: checkOut ?? null })
      .onConflictDoUpdate({
        target: [venueSlotPatterns.venueId, venueSlotPatterns.dow],
        set: { slots, checkIn: checkIn ?? null, checkOut: checkOut ?? null, updatedAt: new Date() },
      }),
  );
}

/**
 * Fill nights from the weekly pattern between from..to. Nights changed by hand,
 * and nights with confirmed guests, are left alone. Returns nights filled.
 */
export async function applyPattern(u: AuthUser, venueId: string, from: ISODate, to: ISODate) {
  assertVenueManager(u, venueId);
  const today = bkkToday();
  const start = from < today ? today : from;
  return withSystem({ userId: u.id }, async (tx) => {
    const pats = await tx.select().from(venueSlotPatterns).where(eq(venueSlotPatterns.venueId, venueId));
    if (!pats.length) throw new RuleError("Set a weekly pattern first.");
    const byDow = new Map(pats.map((p) => [p.dow, p]));
    const [v] = await tx.select().from(venues).where(eq(venues.id, venueId));
    const existing = await tx
      .select()
      .from(venueNights)
      .where(and(eq(venueNights.venueId, venueId), gte(venueNights.night, start), lte(venueNights.night, to)));
    const byNight = new Map(existing.map((n) => [n.night, n]));
    let filled = 0;
    for (let d = start; d <= to; d = addDays(d, 1)) {
      const p = byDow.get(dow(d));
      if (!p) continue;
      const vn = byNight.get(d);
      if (vn?.manual) continue;
      if (vn) {
        const used = await slotsUsed(tx, vn.id);
        if (used.confirmed + used.requested > 0) continue;
        await tx
          .update(venueNights)
          .set({
            openSlots: p.slots,
            closed: p.slots === 0,
            checkIn: p.checkIn ?? v.defaultCheckIn,
            checkOut: p.checkOut ?? v.defaultCheckOut,
            setBy: u.id,
            setAt: new Date(),
          })
          .where(eq(venueNights.id, vn.id));
      } else {
        await tx.insert(venueNights).values({
          venueId,
          night: d,
          openSlots: p.slots,
          closed: p.slots === 0,
          checkIn: p.checkIn ?? v.defaultCheckIn,
          checkOut: p.checkOut ?? v.defaultCheckOut,
          setBy: u.id,
          setAt: new Date(),
        });
      }
      filled++;
    }
    return filled;
  });
}

/** Effective times for a night (night override → venue default). */
export function nightTimes(vn: { checkIn: string | null; checkOut: string | null }, v: { defaultCheckIn: string; defaultCheckOut: string }) {
  return { checkIn: hm(vn.checkIn ?? v.defaultCheckIn), checkOut: hm(vn.checkOut ?? v.defaultCheckOut) };
}
