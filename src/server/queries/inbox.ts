import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  bookings,
  joinApplications,
  payouts,
  people,
  settings,
  shortlistItems,
  shortlists,
  users,
  venueNights,
  venues,
} from "@/db/schema";
import type { Tx } from "@/db";
import { addDays, businessNight, type ISODate } from "@/lib/time";
import { marginPct, num } from "@/lib/money";

/**
 * Everything waiting on a founder (M2 inbox, also usable by the F1 dashboard).
 * Pure: pass a founder `tx` from withAuth (fh_founder sees every row).
 * Items are newest first within each kind; kinds are ordered by urgency.
 */

type Base = { key: string; at: string | null };

export type InboxDispute = Base & {
  kind: "dispute";
  bookingId: string;
  personId: string;
  nickname: string;
  venueId: string;
  venueName: string;
  night: ISODate;
  pax: number;
  picMark: string | null;
  picMarkAt: string | null;
  picName: string | null;
  venueMark: string | null;
  venueMarkAt: string | null;
  venueMarkerName: string | null;
  arrivalAt: string | null;
  venuePrice: string | null;
  netPay: string | null;
};

export type InboxApplication = Base & {
  kind: "application";
  appId: string;
  nickname: string;
  igHandle: string;
  type: string | null;
  followers: number | null;
  photoCount: number;
  hasScreenshot: boolean;
  declared20: boolean;
  duplicate: boolean;
  blacklistMatch: boolean;
  referral: string | null;
};

export type InboxHeld = Base & {
  kind: "held";
  appId: string;
  nickname: string;
  igHandle: string;
  matched: { personId: string; nickname: string; igHandle: string }[];
  matchedOn: string[];
};

export type InboxLowMargin = Base & {
  kind: "low_margin";
  itemId: string;
  venueNightId: string;
  venueId: string;
  venueName: string;
  night: ISODate;
  personId: string;
  nickname: string;
  venuePrice: string;
  netPay: string | null;
  pct: number;
  threshold: number;
  picUserId: string | null;
  picName: string | null;
  shortlistStatus: "draft" | "published" | "confirmed";
};

export type InboxPayoutBlocked = Base & {
  kind: "payout_blocked";
  payoutId: string;
  personId: string;
  nickname: string;
  night: ISODate;
  net: string;
  blockReason: string | null;
};

export type InboxSlots = Base & {
  kind: "slots";
  night: ISODate;
  venues: { id: string; name: string }[];
};

export type InboxItem = InboxDispute | InboxApplication | InboxHeld | InboxLowMargin | InboxPayoutBlocked | InboxSlots;
export type InboxKind = InboxItem["kind"];

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export async function founderInbox(tx: Tx, opts: { now?: Date } = {}): Promise<InboxItem[]> {
  const now = opts.now ?? new Date();
  const [s] = await tx.select({ low: settings.lowMarginPct, cutoff: settings.nightCutoffHour }).from(settings).where(eq(settings.id, 1));
  const threshold = num(s?.low ?? "25");
  const tonight = businessNight(now, s?.cutoff ?? 6);

  /* disputes */
  const picU = alias(users, "pic_u");
  const venueU = alias(users, "venue_u");
  const disputes = await tx
    .select({
      id: bookings.id,
      personId: bookings.personId,
      nickname: people.nickname,
      venueId: bookings.venueId,
      venueName: venues.name,
      night: bookings.night,
      pax: bookings.pax,
      picMark: bookings.picMark,
      picMarkAt: bookings.picMarkAt,
      picName: picU.name,
      venueMark: bookings.venueMark,
      venueMarkAt: bookings.venueMarkAt,
      venueMarkerName: venueU.name,
      arrivalAt: bookings.arrivalAt,
      venuePrice: bookings.venuePrice,
      netPay: bookings.netPay,
      updatedAt: bookings.updatedAt,
    })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .innerJoin(venues, eq(venues.id, bookings.venueId))
    .leftJoin(picU, eq(picU.id, bookings.picMarkBy))
    .leftJoin(venueU, eq(venueU.id, bookings.venueMarkBy))
    .where(eq(bookings.status, "disputed"))
    .orderBy(desc(bookings.night), desc(bookings.updatedAt));

  /* applications + held sign-ups */
  const apps = await tx
    .select({
      id: joinApplications.id,
      nickname: joinApplications.nickname,
      igHandle: joinApplications.igHandle,
      type: joinApplications.type,
      followers: joinApplications.followers,
      photoFileIds: joinApplications.photoFileIds,
      igScreenshotFileId: joinApplications.igScreenshotFileId,
      declared20: joinApplications.declared20,
      status: joinApplications.status,
      matchFlags: joinApplications.matchFlags,
      referral: joinApplications.referral,
      createdAt: joinApplications.createdAt,
    })
    .from(joinApplications)
    .where(inArray(joinApplications.status, ["pending", "held"]))
    .orderBy(asc(joinApplications.createdAt));

  type Flags = { duplicatePersonIds?: string[]; blacklistPersonIds?: string[]; matchedOn?: string[] };
  const matchIds = [...new Set(apps.flatMap((a) => (a.matchFlags as Flags)?.blacklistPersonIds ?? []))];
  const matchedPeople = matchIds.length
    ? await tx.select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle }).from(people).where(inArray(people.id, matchIds))
    : [];
  // live duplicate check by handle (the roster may have changed since the application)
  const handles = apps.map((a) => a.igHandle);
  const dupHandles = handles.length
    ? new Set(
        (
          await tx
            .select({ h: people.igHandle })
            .from(people)
            .where(and(inArray(people.igHandle, handles), isNull(people.deletedAt), isNull(people.mergedIntoId)))
        ).map((r) => r.h),
      )
    : new Set<string>();

  /* low-margin sends on draft / published shortlists */
  const picV = alias(users, "pic_v");
  const lowRows = await tx
    .select({
      itemId: shortlistItems.id,
      venueNightId: venueNights.id,
      venueId: venues.id,
      venueName: venues.name,
      night: venueNights.night,
      personId: people.id,
      nickname: people.nickname,
      venuePrice: shortlistItems.venuePrice,
      netPay: shortlistItems.netPay,
      picUserId: venues.picUserId,
      picName: picV.name,
      status: shortlists.status,
      updatedAt: shortlistItems.updatedAt,
    })
    .from(shortlistItems)
    .innerJoin(shortlists, eq(shortlists.id, shortlistItems.shortlistId))
    .innerJoin(venueNights, eq(venueNights.id, shortlists.venueNightId))
    .innerJoin(venues, eq(venues.id, venueNights.venueId))
    .innerJoin(people, eq(people.id, shortlistItems.personId))
    .leftJoin(picV, eq(picV.id, venues.picUserId))
    .where(
      and(
        inArray(shortlists.status, ["draft", "published"]),
        gte(venueNights.night, tonight),
        isNull(shortlistItems.removedAt),
        isNull(shortlistItems.decision),
        sql`coalesce(${shortlistItems.venuePrice}, 0) > 0`,
        sql`(${shortlistItems.venuePrice} - coalesce(${shortlistItems.netPay}, 0)) * 100 < ${threshold} * ${shortlistItems.venuePrice}`,
      ),
    )
    .orderBy(asc(venueNights.night), asc(venues.name));

  /* blocked payouts */
  const blocked = await tx
    .select({
      id: payouts.id,
      personId: payouts.personId,
      nickname: people.nickname,
      night: payouts.night,
      net: payouts.net,
      blockReason: payouts.blockReason,
      updatedAt: payouts.updatedAt,
    })
    .from(payouts)
    .innerJoin(people, eq(people.id, payouts.personId))
    .where(eq(payouts.status, "blocked"))
    .orderBy(asc(payouts.night));

  /* venue nights in the next 7 days with no slots set (active + trial venues) */
  const from = addDays(tonight, 1);
  const to = addDays(tonight, 7);
  const live = await tx
    .select({ id: venues.id, name: venues.name })
    .from(venues)
    .where(and(inArray(venues.stage, ["active", "trial"]), isNull(venues.deletedAt)))
    .orderBy(asc(venues.name));
  const nights = live.length
    ? await tx
        .select({ venueId: venueNights.venueId, night: venueNights.night, openSlots: venueNights.openSlots, closed: venueNights.closed })
        .from(venueNights)
        .where(and(inArray(venueNights.venueId, live.map((v) => v.id)), gte(venueNights.night, from), lte(venueNights.night, to)))
    : [];
  const setKeys = new Set(nights.filter((n) => n.closed || n.openSlots !== null).map((n) => `${n.venueId}|${n.night}`));
  const slotNights: InboxSlots[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const missing = live.filter((v) => !setKeys.has(`${v.id}|${d}`));
    if (missing.length) slotNights.push({ kind: "slots", key: `slots:${d}`, at: null, night: d, venues: missing });
  }

  const items: InboxItem[] = [];
  for (const d of disputes)
    items.push({
      kind: "dispute",
      key: `dispute:${d.id}`,
      at: iso(d.venueMarkAt ?? d.picMarkAt ?? d.updatedAt),
      bookingId: d.id,
      personId: d.personId,
      nickname: d.nickname,
      venueId: d.venueId,
      venueName: d.venueName,
      night: d.night,
      pax: d.pax,
      picMark: d.picMark,
      picMarkAt: iso(d.picMarkAt),
      picName: d.picName,
      venueMark: d.venueMark,
      venueMarkAt: iso(d.venueMarkAt),
      venueMarkerName: d.venueMarkerName,
      arrivalAt: iso(d.arrivalAt),
      venuePrice: d.venuePrice,
      netPay: d.netPay,
    });
  for (const a of apps) {
    const f = (a.matchFlags as Flags) ?? {};
    if (a.status === "held") {
      items.push({
        kind: "held",
        key: `held:${a.id}`,
        at: iso(a.createdAt),
        appId: a.id,
        nickname: a.nickname,
        igHandle: a.igHandle,
        matched: (f.blacklistPersonIds ?? [])
          .map((id) => matchedPeople.find((p) => p.id === id))
          .filter((p): p is { id: string; nickname: string; igHandle: string } => !!p)
          .map((p) => ({ personId: p.id, nickname: p.nickname, igHandle: p.igHandle })),
        matchedOn: f.matchedOn ?? [],
      });
    } else {
      items.push({
        kind: "application",
        key: `application:${a.id}`,
        at: iso(a.createdAt),
        appId: a.id,
        nickname: a.nickname,
        igHandle: a.igHandle,
        type: a.type,
        followers: a.followers,
        photoCount: a.photoFileIds?.length ?? 0,
        hasScreenshot: !!a.igScreenshotFileId,
        declared20: a.declared20,
        duplicate: (f.duplicatePersonIds?.length ?? 0) > 0 || dupHandles.has(a.igHandle),
        blacklistMatch: (f.blacklistPersonIds?.length ?? 0) > 0,
        referral: a.referral,
      });
    }
  }
  for (const r of lowRows)
    items.push({
      kind: "low_margin",
      key: `low_margin:${r.itemId}:${r.venuePrice}:${r.netPay ?? ""}`,
      at: iso(r.updatedAt),
      itemId: r.itemId,
      venueNightId: r.venueNightId,
      venueId: r.venueId,
      venueName: r.venueName,
      night: r.night,
      personId: r.personId,
      nickname: r.nickname,
      venuePrice: r.venuePrice!,
      netPay: r.netPay,
      pct: marginPct(r.venuePrice, r.netPay),
      threshold,
      picUserId: r.picUserId,
      picName: r.picName,
      shortlistStatus: r.status,
    });
  for (const p of blocked)
    items.push({
      kind: "payout_blocked",
      key: `payout:${p.id}`,
      at: iso(p.updatedAt),
      payoutId: p.id,
      personId: p.personId,
      nickname: p.nickname,
      night: p.night,
      net: p.net,
      blockReason: p.blockReason,
    });
  items.push(...slotNights);
  return items;
}

/** "1 dispute · 2 applications · 1 low-margin send" */
export function inboxSummary(items: InboxItem[]): string {
  const c = (k: InboxKind) => items.filter((i) => i.kind === k).length;
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => n && parts.push(`${n} ${n === 1 ? one : many}`);
  add(c("dispute"), "dispute", "disputes");
  add(c("application"), "application", "applications");
  add(c("held"), "held sign-up", "held sign-ups");
  add(c("low_margin"), "low-margin send", "low-margin sends");
  add(c("payout_blocked"), "blocked payout", "blocked payouts");
  add(c("slots"), "night without slots", "nights without slots");
  return parts.join(" · ");
}
