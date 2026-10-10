import "server-only";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { bookings, settings, users, venueNights, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { isNightLocked } from "@/server/domain/bookings";
import { nightTimes } from "@/server/domain/nights";
import { addDays, businessNight, fmtTime, lockAt, nightTime, type ISODate } from "@/lib/time";
import type { DoorGuest, DoorNight, DoorState, NoEntryReason } from "@/components/door/types";

/**
 * Tonight's door list for the signed-in venue user. Runs under RLS as fh_door
 * (front of house) or fh_venue (owner / manager), so only columns both roles
 * may read are selected — never prices. People come from venue_person_cards.
 */

type Card = {
  person_id: string;
  nickname: string;
  kind: "KOL" | "F&F";
  ig_handle: string | null;
  photo_file_ids: string[] | null;
};

const LIST_STATUSES = ["confirmed", "attended", "no_show", "no_entry", "disputed"] as const;

function doorState(b: { status: string; venueMark: string | null; exitAt: Date | null }): { state: DoorState; byPic: boolean } {
  const mark = b.venueMark ?? (b.status === "attended" || b.status === "no_show" || b.status === "no_entry" ? b.status : null);
  const byPic = !b.venueMark && !!mark;
  if (mark === "no_entry") return { state: "no_entry", byPic };
  if (mark === "no_show") return { state: "no_show", byPic };
  if (mark === "attended") return { state: b.exitAt ? "out" : "inside", byPic };
  return { state: "waiting", byPic: false };
}

export type DoorData = Awaited<ReturnType<typeof loadDoor>>;

export async function loadDoor() {
  return withAuth(async (tx, u) => {
    if (!u.venueId) return null;
    const [s] = await tx
      .select({ cutoff: settings.nightCutoffHour, lockHour: settings.nightLockHour, afterCheckout: settings.lockAfterCheckoutMinutes })
      .from(settings)
      .where(eq(settings.id, 1));
    const night: ISODate = businessNight(new Date(), s?.cutoff ?? 6);
    const [v] = await tx
      .select({
        id: venues.id,
        name: venues.name,
        defaultCheckIn: venues.defaultCheckIn,
        defaultCheckOut: venues.defaultCheckOut,
        picUserId: venues.picUserId,
      })
      .from(venues)
      .where(eq(venues.id, u.venueId));
    if (!v) return null;
    const [vn] = await tx.select().from(venueNights).where(and(eq(venueNights.venueId, v.id), eq(venueNights.night, night)));
    const times = nightTimes(vn ?? { checkIn: null, checkOut: null }, v);
    const locked = vn ? await isNightLocked(tx, vn, v as typeof venues.$inferSelect) : false;

    const rows = await tx
      .select({
        id: bookings.id,
        personId: bookings.personId,
        pax: bookings.pax,
        status: bookings.status,
        arrivalAt: bookings.arrivalAt,
        exitAt: bookings.exitAt,
        late: bookings.late,
        leftEarly: bookings.leftEarly,
        venueMark: bookings.venueMark,
        noEntryReason: bookings.noEntryReason,
        createdAt: bookings.createdAt,
      })
      .from(bookings)
      .where(and(eq(bookings.venueId, v.id), eq(bookings.night, night), inArray(bookings.status, [...LIST_STATUSES])))
      .orderBy(asc(bookings.createdAt));

    const ids = rows.map((r) => r.personId);
    const cards = ids.length
      ? ((await tx.execute(
          sql`select person_id, nickname, kind, ig_handle, photo_file_ids from venue_person_cards where person_id in ${ids}`,
        )) as unknown as Card[])
      : [];
    const byPerson = new Map(cards.map((c) => [c.person_id, c]));

    const guests: DoorGuest[] = rows.map((r) => {
      const c = byPerson.get(r.personId);
      const { state, byPic } = doorState(r);
      return {
        id: r.id,
        nickname: c?.nickname ?? "Guest",
        kind: c?.kind ?? "KOL",
        ig: c?.ig_handle ?? null,
        pax: r.pax,
        state,
        inAt: r.arrivalAt && (state === "inside" || state === "out") ? fmtTime(r.arrivalAt) : null,
        outAt: r.exitAt && state === "out" ? fmtTime(r.exitAt) : null,
        late: r.late,
        early: r.leftEarly,
        disputed: r.status === "disputed",
        venueMarked: !!r.venueMark,
        byPic,
        noEntryReason: (r.noEntryReason as NoEntryReason | null) ?? null,
        photo: fileUrl(c?.photo_file_ids?.[0], { watermark: true }),
      };
    });

    // PIC tonight (venue's PIC) — name + phone are readable by the door per policy.
    let pic: DoorNight["pic"] = null;
    if (v.picUserId) {
      const [p] = await tx.select({ name: users.name, phone: users.phone }).from(users).where(eq(users.id, v.picUserId));
      if (p) pic = p;
    }

    // Next open night (H3 "picks still being confirmed").
    const [next] = await tx
      .select({ night: venueNights.night })
      .from(venueNights)
      .where(and(eq(venueNights.venueId, v.id), gt(venueNights.night, night), eq(venueNights.closed, false)))
      .orderBy(asc(venueNights.night))
      .limit(1);
    let nextConfirmed: number | null = null;
    if (next && next.night <= addDays(night, 1)) {
      const [c] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(bookings)
        .where(and(eq(bookings.venueId, v.id), eq(bookings.night, next.night), inArray(bookings.status, [...LIST_STATUSES])));
      nextConfirmed = c?.n ?? 0;
    }

    const now = Date.now();
    const checkInAt = nightTime(night, times.checkIn).getTime();
    const opensAt = checkInAt - 60 * 60_000;
    const checkOutAt = nightTime(night, times.checkOut).getTime();

    const nightInfo: DoorNight = { night, venueName: v.name, checkIn: times.checkIn, checkOut: times.checkOut, locked, pic };
    return {
      user: { name: u.name, venueRole: u.venueRole },
      nightInfo,
      hasNight: !!vn && !vn.closed,
      guests,
      next: next ? { night: next.night, confirmed: nextConfirmed } : null,
      clock: {
        now,
        opensAt,
        checkOutAt,
        opensLabel: fmtTime(new Date(opensAt)),
        lockLabel: fmtTime(lockAt(night, times.checkOut, s?.lockHour ?? 4, s?.afterCheckout ?? 30)),
      },
    };
  });
}

/** Counts used by the header, H3 and H4. */
export function tally(guests: DoorGuest[]) {
  const c = { waiting: 0, inside: 0, out: 0, noShow: 0, noEntry: 0, attendedPax: 0 };
  for (const g of guests) {
    if (g.state === "waiting") c.waiting++;
    if (g.state === "inside") c.inside++;
    if (g.state === "out") c.out++;
    if (g.state === "no_show") c.noShow++;
    if (g.state === "no_entry") c.noEntry++;
    if (g.state === "inside" || g.state === "out") c.attendedPax += g.pax;
  }
  return { ...c, total: guests.length, attended: c.inside + c.out };
}
