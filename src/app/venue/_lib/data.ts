import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { bookings, shortlistItems, shortlists, venueNights, venueSlotPatterns, venues } from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import { fileUrl } from "@/server/files";
import type { AuthUser } from "@/server/auth";
import { requireUser } from "@/server/auth";
import { forbidden, redirect } from "next/navigation";
import { addDays, dow, type ISODate } from "@/lib/time";
import type { NightInfo } from "@/components/venue/helpers";

/**
 * Venue portal reads. Everything here runs inside withAuth (fh_venue role,
 * grants + RLS) and selects explicit, granted columns only — never net pay,
 * margin, another venue's price, or IG handles before a booking is confirmed.
 */

export type VenueUser = AuthUser & { venueId: string };

/** Owners and managers. Front of house has its own app at /door. */
export async function requireVenueManager(): Promise<VenueUser> {
  const u = await requireUser({ roles: ["venue"] });
  if (u.venueRole === "front_of_house") redirect("/door");
  if (u.venueRole !== "owner" && u.venueRole !== "manager") forbidden();
  if (!u.venueId) forbidden();
  return u as VenueUser;
}

export const ACTIVE = ["requested", "confirmed", "attended", "disputed"] as const;
export const ON_LIST = ["confirmed", "attended", "no_show", "no_entry", "disputed"] as const;

/** Booking columns the venue role may read. */
export const B = {
  id: bookings.id,
  night: bookings.night,
  venueNightId: bookings.venueNightId,
  personId: bookings.personId,
  shortlistItemId: bookings.shortlistItemId,
  source: bookings.source,
  pax: bookings.pax,
  status: bookings.status,
  statusReason: bookings.statusReason,
  venuePrice: bookings.venuePrice,
  requestedAt: bookings.requestedAt,
  confirmedAt: bookings.confirmedAt,
  cancelledAt: bookings.cancelledAt,
  arrivalAt: bookings.arrivalAt,
  exitAt: bookings.exitAt,
  late: bookings.late,
  leftEarly: bookings.leftEarly,
  venueMark: bookings.venueMark,
  noEntryReason: bookings.noEntryReason,
  venueRating: bookings.venueRating,
  venueComment: bookings.venueComment,
  ratedAt: bookings.ratedAt,
};
export type VBooking = {
  id: string;
  night: string;
  venueNightId: string;
  personId: string;
  shortlistItemId: string | null;
  source: string;
  pax: number;
  status: (typeof bookings.$inferSelect)["status"];
  statusReason: string | null;
  venuePrice: string | null;
  requestedAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  arrivalAt: Date | null;
  exitAt: Date | null;
  late: boolean;
  leftEarly: boolean;
  venueMark: "attended" | "no_show" | "no_entry" | null;
  noEntryReason: string | null;
  venueRating: number | null;
  venueComment: string | null;
  ratedAt: Date | null;
};

/** Shortlist item columns the venue role may read (no net pay). */
export const I = {
  id: shortlistItems.id,
  shortlistId: shortlistItems.shortlistId,
  personId: shortlistItems.personId,
  venuePrice: shortlistItems.venuePrice,
  sortPosition: shortlistItems.sortPosition,
  note: shortlistItems.note,
  pax: shortlistItems.pax,
  source: shortlistItems.source,
  decision: shortlistItems.decision,
  passReason: shortlistItems.passReason,
  passNote: shortlistItems.passNote,
  decidedAt: shortlistItems.decidedAt,
  createdAt: shortlistItems.createdAt,
};

export const S = {
  id: shortlists.id,
  venueNightId: shortlists.venueNightId,
  status: shortlists.status,
  publishedAt: shortlists.publishedAt,
  venueConfirmedAt: shortlists.venueConfirmedAt,
};

export async function venueInfo(tx: Tx, venueId: string) {
  const [v] = await tx
    .select({
      id: venues.id,
      name: venues.name,
      weeklyBudget: venues.weeklyBudget,
      unspentPolicy: venues.unspentPolicy,
      billingMode: venues.billingMode,
      termsDays: venues.termsDays,
      withholdsWht: venues.withholdsWht,
      defaultCheckIn: venues.defaultCheckIn,
      defaultCheckOut: venues.defaultCheckOut,
      picUserId: venues.picUserId,
    })
    .from(venues)
    .where(eq(venues.id, venueId));
  return v;
}

export type PersonCard = {
  person_id: string;
  nickname: string;
  kind: "KOL" | "F&F";
  type: string | null;
  subtype: string | null;
  followers: number | null;
  ig_handle: string | null;
  photo_file_ids: string[];
  nights_here: number;
  rating_here: string | null;
  not_allowed: boolean;
};

/** People data for the venue — only through the venue_person_cards view. */
export async function personCards(tx: Tx, ids: string[]): Promise<Map<string, PersonCard>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map();
  const rows = await tx.execute<PersonCard>(
    sql`select * from venue_person_cards where person_id in (${sql.join(
      uniq.map((i) => sql`${i}::uuid`),
      sql`, `,
    )})`,
  );
  return new Map(rows.map((r) => [r.person_id, { ...r, photo_file_ids: r.photo_file_ids ?? [] }]));
}

/** Watermarked signed photo URLs for a card (venue views always carry the mark). */
export function cardPhotos(c: PersonCard | undefined, n = 3): (string | null)[] {
  const ids = c?.photo_file_ids ?? [];
  return Array.from({ length: n }, (_, i) => fileUrl(ids[i], { watermark: true }));
}

export async function nightsBetween(tx: Tx, venueId: string, from: ISODate, to: ISODate) {
  return tx
    .select()
    .from(venueNights)
    .where(and(eq(venueNights.venueId, venueId), gte(venueNights.night, from), lte(venueNights.night, to)))
    .orderBy(asc(venueNights.night));
}

export async function patterns(tx: Tx, venueId: string) {
  return tx.select().from(venueSlotPatterns).where(eq(venueSlotPatterns.venueId, venueId));
}

export async function shortlistsFor(tx: Tx, venueNightIds: string[]) {
  if (!venueNightIds.length) return [];
  return tx.select(S).from(shortlists).where(inArray(shortlists.venueNightId, venueNightIds));
}

export async function itemsFor(tx: Tx, shortlistIds: string[]) {
  if (!shortlistIds.length) return [];
  return tx
    .select(I)
    .from(shortlistItems)
    .where(and(inArray(shortlistItems.shortlistId, shortlistIds), isNull(shortlistItems.removedAt)))
    .orderBy(asc(shortlistItems.sortPosition), asc(shortlistItems.createdAt));
}

export async function bookingsBetween(tx: Tx, venueId: string, from: ISODate, to: ISODate): Promise<VBooking[]> {
  return (await tx
    .select(B)
    .from(bookings)
    .where(and(eq(bookings.venueId, venueId), gte(bookings.night, from), lte(bookings.night, to)))
    .orderBy(asc(bookings.night), asc(bookings.requestedAt))) as VBooking[];
}

/** Slots used = pax of requested / confirmed / attended / disputed bookings. */
export function slotStats(list: VBooking[]) {
  let used = 0,
    confirmed = 0,
    requested = 0;
  for (const b of list) {
    if (!(ACTIVE as readonly string[]).includes(b.status)) continue;
    used += b.pax;
    if (b.status === "requested") requested += b.pax;
    else confirmed += b.pax;
  }
  return { used, confirmed, requested };
}

export type NightState = {
  tone: "brand" | "ink" | "warn" | "muted" | "ok";
  state: string;
  sub: string;
};

/**
 * Group guests coming with a KOL (K8 applications). The venue may see the
 * guests of items on its own published shortlists, but the item → application
 * link isn't granted to the venue role, so the mapping is read as fh_system —
 * only for a shortlist the caller already loaded under RLS. Photos only.
 */
export async function guestPhotosForShortlist(u: VenueUser, shortlistId: string): Promise<Map<string, (string | null)[]>> {
  const rows = await withSystem({ userId: u.id }, (tx) =>
    tx.execute<{ item_id: string; photo_file_id: string | null }>(sql`
      select i.id as item_id, g.photo_file_id
      from shortlist_items i
      join shortlists s on s.id = i.shortlist_id
      join venue_nights n on n.id = s.venue_night_id
      join group_guests g on (i.night_application_id is not null and g.night_application_id = i.night_application_id)
        or g.booking_id in (select b.id from bookings b where b.shortlist_item_id = i.id)
      where i.shortlist_id = ${shortlistId} and i.removed_at is null
        and s.status <> 'draft' and n.venue_id = ${u.venueId}
      order by i.id, g.position, g.created_at`),
  );
  const out = new Map<string, (string | null)[]>();
  for (const r of rows) {
    const list = out.get(r.item_id) ?? [];
    list.push(fileUrl(r.photo_file_id, { watermark: true }));
    out.set(r.item_id, list);
  }
  return out;
}

export function isISODate(s: string | undefined | null): s is ISODate {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
}

export const UNSPENT: Record<string, [string, string]> = {
  refund: ["งบที่เหลือคืนให้", "unspent budget is refunded"],
  carry_over: ["งบที่เหลือยกไปสัปดาห์หน้า", "unspent budget carries over"],
  keep: ["งบที่เหลือไม่คืน", "unspent budget is kept"],
};

export function str(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Everything the home screen and the slots calendar need for a range of nights. */
export async function nightInfos(tx: Tx, venueId: string, from: ISODate, to: ISODate) {
  const [rows, pats, bks] = await Promise.all([
    nightsBetween(tx, venueId, from, to),
    patterns(tx, venueId),
    bookingsBetween(tx, venueId, from, to),
  ]);
  const sls = await shortlistsFor(
    tx,
    rows.map((r) => r.id),
  );
  const items = await itemsFor(
    tx,
    sls.map((s) => s.id),
  );
  const rowBy = new Map(rows.map((r) => [r.night, r]));
  const patBy = new Map(pats.map((p) => [p.dow, p]));
  const slBy = new Map(sls.map((s) => [s.venueNightId, s]));
  const infos = new Map<string, NightInfo>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = rowBy.get(d);
    const sl = r ? slBy.get(r.id) : undefined;
    const its = sl ? items.filter((i) => i.shortlistId === sl.id) : [];
    const st = slotStats(bks.filter((b) => b.night === d));
    infos.set(d, {
      night: d,
      hasRow: !!r,
      openSlots: r?.openSlots ?? null,
      closed: r?.closed ?? false,
      manual: r?.manual ?? false,
      patternSlots: patBy.get(dow(d))?.slots ?? null,
      shortlist: sl
        ? {
            status: sl.status,
            people: its.length,
            picked: its.filter((i) => i.decision === "picked" || i.decision === "sent").length,
            venueConfirmed: !!sl.venueConfirmedAt,
          }
        : null,
      ...st,
    });
  }
  return { infos, rows, rowBy, pats, patBy, bookings: bks, shortlists: sls, items };
}
