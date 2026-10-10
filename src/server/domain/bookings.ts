import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { bookings, people, settings, shortlists, venueBlocks, venueNights, venues } from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { businessNight, isEarly, isLate, lockAt, type ISODate } from "@/lib/time";
import { assertDoor, assertFounder, assertStaffForVenue, assertVenueManager, requireReason } from "./access";
import { RuleError } from "./errors";
import { ensureVenueNight, nightTimes, slotsUsed } from "./nights";
import { dropFromOtherLists, ensureShortlist } from "./shortlists";
import { founderIds, notifyUsers, personUserIds, venueUserIds } from "./notify";
import { onAttendanceChanged } from "./payouts";

/**
 * Booking flow:
 *   venue picks → requested → (PIC confirms with the KOL, or the KOL accepts in
 *   the app) → confirmed → door: attended / no_show / no_entry.
 * If the PIC and the venue record different results → disputed (out of
 * invoices and payouts until a founder decides). Only Attended reaches
 * invoices, payouts and the P&L.
 */

export async function loadBooking(tx: Tx, id: string) {
  const [r] = await tx
    .select({ b: bookings, v: venues, n: venueNights, p: people })
    .from(bookings)
    .innerJoin(venues, eq(venues.id, bookings.venueId))
    .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
    .innerJoin(people, eq(people.id, bookings.personId))
    .where(eq(bookings.id, id));
  if (!r) throw new RuleError("Booking not found");
  return r;
}

async function rules(tx: Tx) {
  const [s] = await tx.select().from(settings).where(eq(settings.id, 1));
  return {
    lateMinutes: s?.lateMinutes ?? 15,
    lockHour: s?.nightLockHour ?? 4,
    afterCheckout: s?.lockAfterCheckoutMinutes ?? 30,
    cutoff: s?.nightCutoffHour ?? 6,
  };
}

/** Has the night locked (04:00 next morning or check-out + 30m)? */
export async function isNightLocked(tx: Tx, n: typeof venueNights.$inferSelect, v: typeof venues.$inferSelect) {
  if (n.lockedAt) return true;
  const r = await rules(tx);
  const t = nightTimes(n, v);
  return Date.now() >= lockAt(n.night, t.checkOut, r.lockHour, r.afterCheckout).getTime();
}

/* ───────────── confirm / decline (PIC) ───────────── */

export async function confirmBooking(u: AuthUser, bookingId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { b, v, p } = await loadBooking(tx, bookingId);
    await assertStaffForVenue(tx, u, v.id, b.picUserId);
    if (b.status !== "requested") throw new RuleError(`Already ${b.status}`);
    if (p.status === "blacklisted") throw new RuleError("Not allowed — blacklisted");
    await tx.update(bookings).set({ status: "confirmed", confirmedBy: u.id, confirmedAt: new Date() }).where(eq(bookings.id, bookingId));
    await dropFromOtherLists(tx, b.personId, b.night, v.id);
    await notifyUsers(tx, await venueUserIds(tx, v.id), {
      kind: "pick_confirmed",
      title: `${p.nickname} confirmed · ${b.night}`,
      link: `/venue/requests`,
    });
    await notifyUsers(tx, await personUserIds(tx, b.personId), {
      kind: "booking_confirmed",
      title: `ยืนยันแล้ว · ${v.name} · ${b.night}`,
      link: `/kol/bookings/${b.id}`,
    });
  });
}

/** KOL can't make it (PIC records it, or the KOL declines in the app). The slot reopens. */
export async function declineBooking(u: AuthUser, bookingId: string, reason?: string | null) {
  return withSystem({ userId: u.id, reason: reason ?? null }, async (tx) => {
    const { b, v, p } = await loadBooking(tx, bookingId);
    if (u.role === "kol") {
      if (u.personId !== b.personId) throw new RuleError("Not your booking");
    } else {
      await assertStaffForVenue(tx, u, v.id, b.picUserId);
    }
    if (b.status !== "requested" && !(b.status === "confirmed" && u.role !== "kol"))
      throw new RuleError(`Can't decline — booking is ${b.status}`);
    await tx.update(bookings).set({ status: "declined", statusReason: reason ?? null }).where(eq(bookings.id, bookingId));
    // the venue can pick again from the same shortlist
    await tx.update(shortlists).set({ status: "published", venueConfirmedAt: null }).where(and(eq(shortlists.venueNightId, b.venueNightId), eq(shortlists.status, "confirmed")));
    await notifyUsers(tx, await venueUserIds(tx, v.id), {
      kind: "pick_declined",
      title: `${p.nickname} can't make it · ${b.night}`,
      body: "The slot is open again — pick another from your shortlist.",
      link: `/venue/nights/${b.night}`,
    });
    if (u.role === "kol") await notifyUsers(tx, [b.picUserId], { kind: "pick_declined", title: `${p.nickname} declined ${v.name} · ${b.night}`, link: "/pic/confirm" });
  });
}

/** KOL accepts an offer in the app → confirmed (recorded as confirmed by the KOL). */
export async function kolAccept(u: AuthUser, bookingId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { b, v, p } = await loadBooking(tx, bookingId);
    if (u.role !== "kol" || u.personId !== b.personId) throw new RuleError("Not your booking");
    if (b.status !== "requested") throw new RuleError(`Already ${b.status}`);
    await tx
      .update(bookings)
      .set({ status: "confirmed", kolAcceptedAt: new Date(), confirmedBy: u.id, confirmedAt: new Date() })
      .where(eq(bookings.id, bookingId));
    await dropFromOtherLists(tx, b.personId, b.night, v.id);
    await notifyUsers(tx, [b.picUserId], { kind: "pick_confirmed", title: `${p.nickname} accepted ${v.name} · ${b.night}`, link: "/pic/confirm" });
    await notifyUsers(tx, await venueUserIds(tx, v.id), { kind: "pick_confirmed", title: `${p.nickname} confirmed · ${b.night}`, link: "/venue/requests" });
  });
}

/** Venue cancels a request it sent (requested only). Staff can cancel confirmed with a reason. */
export async function cancelBooking(u: AuthUser, bookingId: string, reason?: string | null) {
  return withSystem({ userId: u.id, reason: reason ?? null }, async (tx) => {
    const { b, v, p } = await loadBooking(tx, bookingId);
    if (u.role === "venue") {
      assertVenueManager(u, v.id);
      if (b.status !== "requested") throw new RuleError("Only requests waiting for confirmation can be cancelled here — call your PIC.");
    } else {
      await assertStaffForVenue(tx, u, v.id, b.picUserId);
      if (!["requested", "confirmed"].includes(b.status)) throw new RuleError(`Can't cancel — booking is ${b.status}`);
      requireReason(reason, "cancelling a booking");
    }
    await tx
      .update(bookings)
      .set({ status: "cancelled", statusReason: reason ?? null, cancelledBy: u.id, cancelledAt: new Date() })
      .where(eq(bookings.id, bookingId));
    await tx.update(shortlists).set({ status: "published", venueConfirmedAt: null }).where(and(eq(shortlists.venueNightId, b.venueNightId), eq(shortlists.status, "confirmed")));
    await notifyUsers(tx, await personUserIds(tx, b.personId), { kind: "booking_cancelled", title: `ยกเลิก · ${v.name} · ${b.night}`, link: "/kol" });
    if (u.role === "venue") await notifyUsers(tx, [b.picUserId], { kind: "booking_cancelled", title: `${v.name} cancelled ${p.nickname} · ${b.night}` });
  });
}

/* ───────────── door: check-in / no-show / no entry / check-out ───────────── */

export type DoorMark = "attended" | "no_show" | "no_entry";

function resolveStatus(pic: DoorMark | null, venue: DoorMark | null): typeof bookings.$inferSelect.status {
  if (pic && venue && pic !== venue) return "disputed";
  const m = venue ?? pic;
  return m ?? "confirmed";
}

/**
 * Record what one side saw at the door. The PIC checks in or marks no-show;
 * front of house checks in, checks out, marks no-show or refuses entry.
 * Disagreement → disputed. After the night locks only founders and the venue's
 * PIC can change a status, with a reason; changes after payout become adjustments.
 */
export async function markDoor(
  u: AuthUser,
  bookingId: string,
  mark: DoorMark,
  opts: {
    pax?: number;
    noEntry?: { reason: "face" | "dress" | "drunk" | "id" | "other"; note?: string | null; blockHere?: boolean; reportForBlacklist?: boolean };
    reason?: string | null;
  } = {},
) {
  return withSystem({ userId: u.id, reason: opts.reason ?? null }, async (tx) => {
    const { b, v, n, p } = await loadBooking(tx, bookingId);
    const side = await assertDoor(tx, u, v.id, b.picUserId);
    if (side === "pic" && mark === "no_entry") throw new RuleError("Only the venue's door can refuse entry.");
    if (!["confirmed", "attended", "no_show", "no_entry", "disputed"].includes(b.status))
      throw new RuleError(`Not on tonight's list (${b.status})`);
    if (mark === "attended" && p.status === "blacklisted") throw new RuleError("NOT ALLOWED");
    const locked = await isNightLocked(tx, n, v);
    if (locked) {
      if (u.role === "venue") throw new RuleError("This night is locked — only Full House can change it now.");
      requireReason(opts.reason, "changing a locked night");
    }
    const r = await rules(tx);
    const t = nightTimes(n, v);
    const now = new Date();
    const picMark = side === "pic" ? mark : (b.picMark as DoorMark | null);
    const venueMark = side === "venue" ? mark : (b.venueMark as DoorMark | null);
    const status = resolveStatus(picMark, venueMark);
    const arrival = mark === "attended" ? (b.arrivalAt ?? now) : b.arrivalAt;
    await tx
      .update(bookings)
      .set({
        ...(side === "pic" ? { picMark: mark, picMarkAt: now, picMarkBy: u.id } : { venueMark: mark, venueMarkAt: now, venueMarkBy: u.id }),
        status,
        ...(mark === "attended"
          ? { arrivalAt: arrival, arrivalBy: b.arrivalBy ?? u.id, late: isLate(arrival!, b.night, t.checkIn, r.lateMinutes) }
          : {}),
        ...(opts.pax ? { pax: opts.pax } : {}),
        ...(mark === "no_entry"
          ? {
              noEntryReason: opts.noEntry?.reason ?? "other",
              noEntryNote: opts.noEntry?.note ?? null,
              reportedForBlacklist: !!opts.noEntry?.reportForBlacklist,
            }
          : {}),
      })
      .where(eq(bookings.id, bookingId));

    if (mark === "no_entry" && opts.noEntry?.blockHere) {
      await tx.insert(venueBlocks).values({ venueId: v.id, personId: b.personId, source: "no_entry", note: opts.noEntry.note ?? null, bookingId, createdBy: u.id });
    }
    if (mark === "no_entry") {
      await notifyUsers(tx, [b.picUserId], { kind: "no_entry", title: `No entry · ${p.nickname} at ${v.name}`, link: "/pic/check-in" });
      if (opts.noEntry?.reportForBlacklist)
        await notifyUsers(tx, await founderIds(tx), { kind: "blacklist_report", title: `${v.name} reported ${p.nickname} for blacklist review`, link: `/admin/people/${p.id}` });
    }
    if (status === "disputed") {
      await notifyUsers(tx, await founderIds(tx), {
        kind: "dispute",
        title: `Disputed · ${p.nickname} @ ${v.name}`,
        body: `PIC: ${picMark} · Venue: ${venueMark}`,
        link: `/admin/m/disputes/${bookingId}`,
      });
    }
    if (locked) await onAttendanceChanged(tx, bookingId, u.id);
    return { status };
  });
}

/** Undo the caller's own mark (logged with their name). */
export async function undoDoorMark(u: AuthUser, bookingId: string, reason?: string | null) {
  return withSystem({ userId: u.id, reason: reason ?? null }, async (tx) => {
    const { b, v, n } = await loadBooking(tx, bookingId);
    const side = await assertDoor(tx, u, v.id, b.picUserId);
    if (await isNightLocked(tx, n, v)) {
      if (u.role === "venue") throw new RuleError("This night is locked.");
      requireReason(reason, "changing a locked night");
    }
    const picMark = side === "pic" ? null : (b.picMark as DoorMark | null);
    const venueMark = side === "venue" ? null : (b.venueMark as DoorMark | null);
    const status = resolveStatus(picMark, venueMark);
    await tx
      .update(bookings)
      .set({
        ...(side === "pic" ? { picMark: null, picMarkAt: null, picMarkBy: null } : { venueMark: null, venueMarkAt: null, venueMarkBy: null }),
        status,
        ...(status === "confirmed" ? { arrivalAt: null, arrivalBy: null, late: false, exitAt: null, exitBy: null, leftEarly: false, noEntryReason: null, noEntryNote: null } : {}),
      })
      .where(eq(bookings.id, bookingId));
  });
}

/** Front of house records the exit time. Leaving before check-out time is flagged early. */
export async function checkOut(u: AuthUser, bookingId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { b, v, n } = await loadBooking(tx, bookingId);
    const side = await assertDoor(tx, u, v.id, b.picUserId);
    if (side !== "venue" && u.role !== "founder") throw new RuleError("Front of house checks guests out.");
    if (b.status !== "attended" && b.status !== "disputed") throw new RuleError("Check in first");
    if (b.exitAt) throw new RuleError("Already checked out");
    const now = new Date();
    const t = nightTimes(n, v);
    await tx
      .update(bookings)
      .set({
        exitAt: now,
        exitBy: u.id,
        leftEarly: isEarly(now, b.night, t.checkOut),
        ...(side === "venue" && !b.venueMark ? { venueMark: "attended" as const, venueMarkAt: now, venueMarkBy: u.id } : {}),
      })
      .where(eq(bookings.id, bookingId));
  });
}

/** Founder decides a disputed booking (reason required, logged). */
export async function resolveDispute(u: AuthUser, bookingId: string, outcome: "attended" | "no_show", reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "deciding a dispute");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const { b, v, p } = await loadBooking(tx, bookingId);
    if (b.status !== "disputed") throw new RuleError("Not disputed");
    await tx
      .update(bookings)
      .set({ status: outcome, disputeResolvedBy: u.id, disputeResolvedAt: new Date(), disputeReason: why, ...(outcome === "attended" && !b.arrivalAt ? { arrivalAt: b.picMarkAt ?? new Date() } : {}) })
      .where(eq(bookings.id, bookingId));
    await notifyUsers(tx, [...(await venueUserIds(tx, v.id)), b.picUserId], {
      kind: "dispute_resolved",
      title: `${p.nickname} · ${b.night} set to ${outcome === "attended" ? "Attended" : "No-show"}`,
    });
    await onAttendanceChanged(tx, bookingId, u.id);
  });
}

/* ───────────── walk-in F&F (PIC) ───────────── */

/**
 * PIC adds a walk-in guest from the roster (F&F or KOL) and checks them in.
 * Allowed over the night's slots (the PIC tells the venue first).
 */
export async function addWalkIn(
  u: AuthUser,
  venueId: string,
  personId: string,
  opts: { pax: number; venuePrice?: string | null; netPay?: string | null; night?: ISODate },
) {
  return withSystem({ userId: u.id }, async (tx) => {
    await assertStaffForVenue(tx, u, venueId);
    const r = await rules(tx);
    const night = opts.night ?? businessNight(new Date(), r.cutoff);
    const [p] = await tx.select().from(people).where(eq(people.id, personId));
    if (!p) throw new RuleError("Person not found");
    if (p.status === "blacklisted") throw new RuleError("NOT ALLOWED");
    const vn = await ensureVenueNight(tx, venueId, night);
    const [v] = await tx.select().from(venues).where(eq(venues.id, venueId));
    const [other] = await tx
      .select({ id: bookings.id, venueId: bookings.venueId })
      .from(bookings)
      .where(and(eq(bookings.personId, personId), eq(bookings.night, night), inArray(bookings.status, ["requested", "confirmed", "attended", "disputed"])));
    if (other) throw new RuleError(other.venueId === venueId ? "Already on tonight's list" : "Booked at another venue tonight");
    await ensureShortlist(tx, vn.id, u.id);
    const now = new Date();
    const t = nightTimes(vn, v);
    const [b] = await tx
      .insert(bookings)
      .values({
        night,
        venueId,
        venueNightId: vn.id,
        personId,
        source: "staff_added",
        pax: Math.max(1, opts.pax),
        status: "attended",
        offer: p.defaultOffer,
        feeTier: p.defaultFeeTier,
        venuePrice: opts.venuePrice ?? null,
        netPay: opts.netPay ?? null,
        picUserId: u.id,
        requestedBy: u.id,
        requestedAt: now,
        confirmedBy: u.id,
        confirmedAt: now,
        arrivalAt: now,
        arrivalBy: u.id,
        late: isLate(now, night, t.checkIn, r.lateMinutes),
        picMark: "attended",
        picMarkAt: now,
        picMarkBy: u.id,
      })
      .returning();
    const used = await slotsUsed(tx, vn.id);
    await notifyUsers(tx, await venueUserIds(tx, venueId, { door: true }), {
      kind: "walk_in",
      title: `Walk-in added · ${p.nickname} · pax ${b.pax}`,
      link: "/door",
    });
    return { booking: b, overSlots: vn.openSlots !== null && used.used > (vn.openSlots ?? 0) };
  });
}

/** Venue rates last night's guests 1–5 with an optional comment. */
export async function rateBooking(u: AuthUser, bookingId: string, rating: number, comment?: string | null) {
  if (rating < 1 || rating > 5) throw new RuleError("Rate 1 to 5");
  return withSystem({ userId: u.id }, async (tx) => {
    const { b, v } = await loadBooking(tx, bookingId);
    assertVenueManager(u, v.id);
    if (b.status !== "attended") throw new RuleError("Only guests who attended can be rated");
    await tx.update(bookings).set({ venueRating: rating, venueComment: comment ?? null, ratedBy: u.id, ratedAt: new Date() }).where(eq(bookings.id, bookingId));
  });
}

/** Bookings that still need a PIC (confirm queue P3). */
export function confirmQueueWhere(picUserId: string | null) {
  return and(
    eq(bookings.status, "requested"),
    picUserId ? sql`(${bookings.picUserId} = ${picUserId} or ${bookings.venueId} in (select id from venues where pic_user_id = ${picUserId}))` : undefined,
  );
}


/* ───────────── undo confirm / decline (PIC queue, KOL offers) ───────────── */

const UNDO_MINUTES = 15;

async function assertUndoActor(tx: Tx, u: AuthUser, b: typeof bookings.$inferSelect, venueId: string, at: Date | null) {
  if (u.role === "kol") {
    if (u.personId !== b.personId) throw new RuleError("Not your booking");
    if (!at || Date.now() - at.getTime() > UNDO_MINUTES * 60_000) throw new RuleError("Too late to undo — contact your PIC");
    return;
  }
  await assertStaffForVenue(tx, u, venueId, b.picUserId);
}

/** Back to "requested" after a confirm (or a KOL's in-app accept). Not once the door has marked them. */
export async function undoConfirm(u: AuthUser, bookingId: string) {
  return withSystem({ userId: u.id, reason: "Undo confirm" }, async (tx) => {
    const { b, v, n } = await loadBooking(tx, bookingId);
    await assertUndoActor(tx, u, b, v.id, b.kolAcceptedAt ?? b.confirmedAt);
    if (b.status !== "confirmed") throw new RuleError(`Can't undo — booking is ${b.status}`);
    if (b.picMark || b.venueMark || b.arrivalAt) throw new RuleError("Already at the door");
    if (await isNightLocked(tx, n, v)) throw new RuleError("This night is locked");
    // note: other venues' shortlist items dropped on confirm stay dropped
    await tx
      .update(bookings)
      .set({ status: "requested", confirmedBy: null, confirmedAt: null, kolAcceptedAt: null })
      .where(eq(bookings.id, bookingId));
  });
}

/** Back to "requested" after a decline, if the slot and the person are still free. */
export async function undoDecline(u: AuthUser, bookingId: string) {
  return withSystem({ userId: u.id, reason: "Undo decline" }, async (tx) => {
    const { b, v, n } = await loadBooking(tx, bookingId);
    await assertUndoActor(tx, u, b, v.id, b.updatedAt);
    if (b.status !== "declined") throw new RuleError(`Can't undo — booking is ${b.status}`);
    if (await isNightLocked(tx, n, v)) throw new RuleError("This night is locked");
    const used = await slotsUsed(tx, n.id);
    if (used.used + b.pax > (n.openSlots ?? 0)) throw new RuleError("The venue has filled that slot");
    const [other] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.personId, b.personId), eq(bookings.night, b.night), inArray(bookings.status, ["requested", "confirmed", "attended", "disputed"])));
    if (other) throw new RuleError("Booked elsewhere that night");
    await tx.update(bookings).set({ status: "requested", statusReason: null }).where(eq(bookings.id, bookingId));
    const after = await slotsUsed(tx, n.id);
    if (after.used >= (n.openSlots ?? 0))
      await tx.update(shortlists).set({ status: "confirmed", venueConfirmedAt: new Date() }).where(and(eq(shortlists.venueNightId, n.id), eq(shortlists.status, "published")));
  });
}
