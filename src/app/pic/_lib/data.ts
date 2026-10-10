import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { bookings, people, personPhotos, shortlistItems, shortlists, venueNights } from "@/db/schema";
import type { Tx } from "@/db";
import { fileUrl } from "@/server/files";
import { nightTime, hm, type ISODate } from "@/lib/time";

export const DOOR_STATUSES = ["confirmed", "attended", "no_show", "no_entry", "disputed"] as const;

export function kindOf(lists: string[]): "KOL" | "F&F" {
  return lists.includes("ff") && !lists.includes("kol") && !lists.includes("main") ? "F&F" : "KOL";
}

/** First photo per person → signed URL (staff views: no watermark). */
export async function photoUrls(tx: Tx, personIds: string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(personIds)];
  if (!ids.length) return new Map();
  const rows = await tx
    .select({ personId: personPhotos.personId, fileId: personPhotos.fileId, position: personPhotos.position })
    .from(personPhotos)
    .where(and(inArray(personPhotos.personId, ids), isNull(personPhotos.deletedAt)))
    .orderBy(asc(personPhotos.position), asc(personPhotos.createdAt));
  const m = new Map<string, string | null>();
  for (const r of rows) if (!m.has(r.personId)) m.set(r.personId, fileUrl(r.fileId));
  return m;
}

/** Door list rows for one or more venue nights. */
export async function doorGuests(tx: Tx, venueNightIds: string[]) {
  if (!venueNightIds.length) return [];
  return tx
    .select({
      id: bookings.id,
      venueNightId: bookings.venueNightId,
      personId: bookings.personId,
      nickname: people.nickname,
      igHandle: people.igHandle,
      lists: people.lists,
      personStatus: people.status,
      status: bookings.status,
      pax: bookings.pax,
      source: bookings.source,
      venuePrice: bookings.venuePrice,
      netPay: bookings.netPay,
      arrivalAt: bookings.arrivalAt,
      exitAt: bookings.exitAt,
      late: bookings.late,
      picMark: bookings.picMark,
      picMarkAt: bookings.picMarkAt,
      venueMark: bookings.venueMark,
      venueMarkAt: bookings.venueMarkAt,
      noEntryReason: bookings.noEntryReason,
    })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .where(and(inArray(bookings.venueNightId, venueNightIds), inArray(bookings.status, [...DOOR_STATUSES])))
    .orderBy(asc(bookings.confirmedAt), asc(bookings.createdAt));
}

export type DoorGuest = Awaited<ReturnType<typeof doorGuests>>[number];

/** Minutes late vs the night's check-in time ("+19"). */
export function lateBy(arrival: Date | null, night: ISODate, checkIn: string | null): number | null {
  if (!arrival || !checkIn) return null;
  const m = Math.round((arrival.getTime() - nightTime(night, hm(checkIn)).getTime()) / 60000);
  return m > 0 ? m : null;
}

export type ShortlistState = {
  venueNightId: string;
  status: "none" | "draft" | "published" | "confirmed";
  items: number;
  picked: number;
};

export async function shortlistStates(tx: Tx, venueNightIds: string[]): Promise<Map<string, ShortlistState>> {
  const m = new Map<string, ShortlistState>();
  if (!venueNightIds.length) return m;
  const rows = await tx
    .select({
      venueNightId: shortlists.venueNightId,
      status: shortlists.status,
      items: sql<number>`count(${shortlistItems.id}) filter (where ${shortlistItems.removedAt} is null)::int`,
      picked: sql<number>`count(${shortlistItems.id}) filter (where ${shortlistItems.removedAt} is null and ${shortlistItems.decision} in ('picked','sent'))::int`,
    })
    .from(shortlists)
    .leftJoin(shortlistItems, eq(shortlistItems.shortlistId, shortlists.id))
    .where(inArray(shortlists.venueNightId, venueNightIds))
    .groupBy(shortlists.venueNightId, shortlists.status);
  for (const r of rows) m.set(r.venueNightId, { venueNightId: r.venueNightId, status: r.status, items: r.items, picked: r.picked });
  return m;
}

/** Venue nights for my venues between from..to (not closed). */
export async function venueNightsBetween(tx: Tx, venueIds: string[], from: ISODate, to: ISODate) {
  if (!venueIds.length) return [];
  return tx
    .select({
      id: venueNights.id,
      venueId: venueNights.venueId,
      night: venueNights.night,
      openSlots: venueNights.openSlots,
      closed: venueNights.closed,
      checkIn: venueNights.checkIn,
      checkOut: venueNights.checkOut,
      dressCode: venueNights.dressCode,
      lockedAt: venueNights.lockedAt,
    })
    .from(venueNights)
    .where(and(inArray(venueNights.venueId, venueIds), gte(venueNights.night, from), lte(venueNights.night, to), ne(venueNights.closed, true)))
    .orderBy(asc(venueNights.night));
}

/** Slots used (pax of requested/confirmed/attended/disputed) per venue night. */
export async function slotsUsedMap(tx: Tx, venueNightIds: string[]) {
  const m = new Map<string, { used: number; confirmed: number; requested: number }>();
  if (!venueNightIds.length) return m;
  const rows = await tx
    .select({
      id: bookings.venueNightId,
      used: sql<number>`coalesce(sum(${bookings.pax}), 0)::int`,
      confirmed: sql<number>`coalesce(sum(${bookings.pax}) filter (where ${bookings.status} in ('confirmed','attended','disputed')), 0)::int`,
      requested: sql<number>`coalesce(sum(${bookings.pax}) filter (where ${bookings.status} = 'requested'), 0)::int`,
    })
    .from(bookings)
    .where(and(inArray(bookings.venueNightId, venueNightIds), inArray(bookings.status, ["requested", "confirmed", "attended", "disputed"])))
    .groupBy(bookings.venueNightId);
  for (const r of rows) m.set(r.id, { used: r.used, confirmed: r.confirmed, requested: r.requested });
  return m;
}

/** "วันนี้ 14:31" / "เมื่อวาน" / "8 ต.ค." */
export function agoLabel(at: Date | null, lang: "th" | "en", today: ISODate, fmtTime: (d: Date) => string, fmtDay: (d: ISODate) => string) {
  if (!at) return "—";
  const d = new Date(at.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  if (d === today) return `${lang === "th" ? "วันนี้" : "Today"} ${fmtTime(at)}`;
  const y = new Date(Date.parse(today + "T00:00:00Z") - 86400_000).toISOString().slice(0, 10);
  if (d === y) return lang === "th" ? "เมื่อวาน" : "Yesterday";
  return fmtDay(d);
}
