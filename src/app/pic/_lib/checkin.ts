import "server-only";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { venueNights, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { fmtTime, hm, lockAt } from "@/lib/time";
import { myVenues, scopeAll } from "./scope";
import { doorGuests, kindOf, lateBy, photoUrls, slotsUsedMap, venueNightsBetween } from "./data";

export type CheckInGuest = {
  id: string;
  personId: string;
  nickname: string;
  handle: string;
  kind: "KOL" | "F&F";
  photo: string | null;
  status: "confirmed" | "attended" | "no_show" | "no_entry" | "disputed";
  pax: number;
  arrival: string | null;
  lateBy: number | null;
  exit: string | null;
  picMark: string | null;
  picMarkAt: string | null;
  venueMark: string | null;
  venueMarkAt: string | null;
  noEntryReason: string | null;
  walkIn: boolean;
};

export type CheckInData = Awaited<ReturnType<typeof loadCheckIn>>;

/** Everything P2 / P4 need for one venue night. */
export async function loadCheckIn(venueNightId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(venueNightId)) notFound();
  return withAuth(async (tx, u) => {
    const [r] = await tx
      .select({
        id: venueNights.id,
        venueId: venueNights.venueId,
        night: venueNights.night,
        openSlots: venueNights.openSlots,
        checkIn: venueNights.checkIn,
        checkOut: venueNights.checkOut,
        dressCode: venueNights.dressCode,
        lockedAt: venueNights.lockedAt,
        venueName: venues.name,
        picUserId: venues.picUserId,
        defaultCheckIn: venues.defaultCheckIn,
        defaultCheckOut: venues.defaultCheckOut,
      })
      .from(venueNights)
      .innerJoin(venues, eq(venues.id, venueNights.venueId))
      .where(eq(venueNights.id, venueNightId));
    if (!r) notFound();
    if (u.role !== "founder" && r.picUserId !== u.id) notFound();
    const checkIn = hm(r.checkIn ?? r.defaultCheckIn);
    const checkOut = hm(r.checkOut ?? r.defaultCheckOut);
    const rows = await doorGuests(tx, [r.id]);
    const photos = await photoUrls(tx, rows.map((g) => g.personId));
    const used = (await slotsUsedMap(tx, [r.id])).get(r.id)?.used ?? 0;
    const all = await scopeAll(u);
    const vs = await myVenues(tx, u, all);
    const siblings = (await venueNightsBetween(tx, vs.map((v) => v.id), r.night, r.night)).map((n) => ({
      id: n.id,
      name: vs.find((v) => v.id === n.venueId)?.name ?? "",
    }));
    const lock = lockAt(r.night, checkOut);
    const guests: CheckInGuest[] = rows.map((g) => ({
      id: g.id,
      personId: g.personId,
      nickname: g.nickname,
      handle: g.igHandle,
      kind: kindOf(g.lists),
      photo: photos.get(g.personId) ?? null,
      status: g.status as CheckInGuest["status"],
      pax: g.pax,
      arrival: g.arrivalAt ? fmtTime(g.arrivalAt) : null,
      lateBy: g.late ? lateBy(g.arrivalAt, r.night, checkIn) : null,
      exit: g.exitAt ? fmtTime(g.exitAt) : null,
      picMark: g.picMark,
      picMarkAt: g.picMarkAt ? fmtTime(g.picMarkAt) : null,
      venueMark: g.venueMark,
      venueMarkAt: g.venueMarkAt ? fmtTime(g.venueMarkAt) : null,
      noEntryReason: g.noEntryReason,
      walkIn: g.source === "staff_added",
    }));
    return {
      night: {
        id: r.id,
        night: r.night,
        venueId: r.venueId,
        venueName: r.venueName,
        checkIn,
        checkOut,
        dressCode: r.dressCode,
        openSlots: r.openSlots,
        used,
        lockTime: fmtTime(lock),
        locked: !!r.lockedAt || Date.now() >= lock.getTime(),
      },
      guests,
      siblings,
    };
  });
}
