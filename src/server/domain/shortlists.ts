import "server-only";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  bookings,
  people,
  shortlistItems,
  shortlists,
  tiers,
  venueBlocks,
  venueNights,
  venues,
} from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { addDays, bkkToday, diffDays, weekOf, type ISODate } from "@/lib/time";
import { add, fromSatang, sub, toSatang } from "@/lib/money";
import { assertStaffForVenue, assertVenueManager } from "./access";
import { RuleError } from "./errors";
import { defaultPrice, lastPricesAt, type DefaultPrice } from "./pricing";
import { slotsUsed, ACTIVE_STATUSES } from "./nights";
import { notifyUsers, venueUserIds } from "./notify";

/**
 * Shortlists: one per venue night, built by founders and PICs, published to the
 * venue up to a month ahead once that night's slots are set. The builder hides
 * Blacklisted and Inactive people, anyone blocked at that venue, and anyone
 * already requested or confirmed elsewhere that night; it sorts by days since
 * last attended, then by venue rating, and shows the venue's budget left.
 */

export async function ensureShortlist(tx: Tx, venueNightId: string, userId: string) {
  const [s] = await tx.select().from(shortlists).where(eq(shortlists.venueNightId, venueNightId));
  if (s) return s;
  const [row] = await tx.insert(shortlists).values({ venueNightId, createdBy: userId }).onConflictDoNothing().returning();
  if (row) return row;
  const [again] = await tx.select().from(shortlists).where(eq(shortlists.venueNightId, venueNightId));
  return again;
}

async function loadNight(tx: Tx, venueNightId: string) {
  const [r] = await tx
    .select({ n: venueNights, v: venues })
    .from(venueNights)
    .innerJoin(venues, eq(venues.id, venueNights.venueId))
    .where(eq(venueNights.id, venueNightId));
  if (!r) throw new RuleError("Night not found");
  return r;
}

/** Venue budget for the week of `night`: weekly budget − booked venue prices. */
export async function weekBudget(tx: Tx, venueId: string, night: ISODate) {
  const [v] = await tx.select({ budget: venues.weeklyBudget }).from(venues).where(eq(venues.id, venueId));
  const w = weekOf(night);
  const [r] = await tx
    .select({ booked: sql<string>`coalesce(sum(${bookings.venuePrice}), 0)` })
    .from(bookings)
    .where(
      and(
        eq(bookings.venueId, venueId),
        sql`${bookings.night} between ${w.start} and ${w.end}`,
        inArray(bookings.status, [...ACTIVE_STATUSES]),
      ),
    );
  const budget = v?.budget ?? null;
  return { week: w, budget, booked: r?.booked ?? "0", left: budget === null ? null : sub(budget, r?.booked ?? "0") };
}

export type Candidate = {
  personId: string;
  nickname: string;
  igHandle: string;
  lists: string[];
  kind: "KOL" | "F&F";
  type: string | null;
  subtype: string | null;
  followers: number | null;
  photoFileId: string | null;
  lastAttended: string | null;
  lastHere: string | null;
  restDays: number | null;
  rating: number | null;
  venuePrice: string | null;
  netPay: string | null;
  priceSource: DefaultPrice["source"];
  /** night the "last" price comes from */
  priceFrom: ISODate | null;
  hidden: null | "blacklisted" | "inactive" | "blocked" | "booked_elsewhere";
  hiddenWhy?: string;
};

function kindOf(lists: string[]): "KOL" | "F&F" {
  return lists.includes("ff") && !lists.includes("kol") && !lists.includes("main") ? "F&F" : "KOL";
}

/**
 * Everything the shortlist builder (F5) needs for one venue night.
 * Run inside withAuth for founders/PICs (they can read all of this under RLS).
 */
export async function builderData(tx: Tx, venueNightId: string) {
  const { n, v } = await loadNight(tx, venueNightId);
  const [sl] = await tx.select().from(shortlists).where(eq(shortlists.venueNightId, venueNightId));
  const items = sl
    ? await tx
        .select({ i: shortlistItems, p: people })
        .from(shortlistItems)
        .innerJoin(people, eq(people.id, shortlistItems.personId))
        .where(and(eq(shortlistItems.shortlistId, sl.id), isNull(shortlistItems.removedAt)))
        .orderBy(asc(shortlistItems.sortPosition), asc(shortlistItems.createdAt))
    : [];
  const onList = new Set(items.map((x) => x.p.id));

  const pool = await tx
    .select()
    .from(people)
    .where(and(isNull(people.deletedAt), isNull(people.mergedIntoId)));
  const ids = pool.map((p) => p.id);

  const stats = ids.length
    ? await tx.execute<{ person_id: string; last_attended: string | null; last_here: string | null; rating: string | null }>(sql`
        select person_id,
          max(night) filter (where status = 'attended') as last_attended,
          max(night) filter (where status = 'attended' and venue_id = ${v.id}) as last_here,
          round(avg(venue_rating)::numeric, 1) as rating
        from bookings group by person_id`)
    : [];
  const statBy = new Map(stats.map((s) => [s.person_id, s]));

  const blocked = await tx
    .select({ personId: venueBlocks.personId, source: venueBlocks.source })
    .from(venueBlocks)
    .where(and(eq(venueBlocks.venueId, v.id), isNull(venueBlocks.liftedAt)));
  const blockedBy = new Map(blocked.map((b) => [b.personId, b.source]));

  const elsewhere = await tx
    .select({ personId: bookings.personId, venueName: venues.name, status: bookings.status })
    .from(bookings)
    .innerJoin(venues, eq(venues.id, bookings.venueId))
    .where(and(eq(bookings.night, n.night), ne(bookings.venueId, v.id), inArray(bookings.status, ["requested", "confirmed", "attended"])));
  const elsewhereBy = new Map(elsewhere.map((e) => [e.personId, e]));

  // prices: latest rate per person at this venue ≤ night, else tier
  const rateRows = await tx.execute<{ person_id: string; venue_price: string; net_pay: string }>(sql`
    select distinct on (person_id) person_id, venue_price, net_pay from rates
    where venue_id = ${v.id} and effective_from <= ${n.night}
    order by person_id, effective_from desc, created_at desc`);
  const rateBy = new Map(rateRows.map((r) => [r.person_id, r]));
  const lastBy = await lastPricesAt(tx, v.id, n.night);
  const tierRows = await tx.select().from(tiers);
  const tierBy = new Map(tierRows.map((t) => [`${t.offer}:${t.feeTier}`, t]));

  const photos = ids.length
    ? await tx.execute<{ person_id: string; file_id: string }>(sql`
        select distinct on (person_id) person_id, file_id from person_photos
        where deleted_at is null order by person_id, position, created_at`)
    : [];
  const photoBy = new Map(photos.map((p) => [p.person_id, p.file_id]));

  const candidates: Candidate[] = pool
    .filter((p) => !onList.has(p.id))
    .map((p) => {
      const st = statBy.get(p.id);
      const rate = rateBy.get(p.id);
      const tier = tierBy.get(`${p.defaultOffer}:${p.defaultFeeTier}`);
      const lastAttended = st?.last_attended ?? null;
      const el = elsewhereBy.get(p.id);
      const hidden: Candidate["hidden"] =
        p.status === "blacklisted"
          ? "blacklisted"
          : p.status === "inactive"
            ? "inactive"
            : blockedBy.has(p.id)
              ? "blocked"
              : el
                ? "booked_elsewhere"
                : null;
      return {
        personId: p.id,
        nickname: p.nickname,
        igHandle: p.igHandle,
        lists: p.lists,
        kind: kindOf(p.lists),
        type: p.type,
        subtype: p.subtype,
        followers: p.followers,
        photoFileId: photoBy.get(p.id) ?? null,
        lastAttended,
        lastHere: st?.last_here ?? null,
        restDays: lastAttended ? diffDays(n.night, lastAttended) : null,
        rating: st?.rating ? Number(st.rating) : null,
        ...(() => {
          // last same-weekday price here → last price here → rate → tier
          const last = lastBy.get(p.id);
          const l = last?.dow ?? last?.any;
          if (l) return { venuePrice: l.venuePrice, netPay: l.netPay, priceSource: last?.dow ? ("last_dow" as const) : ("last" as const), priceFrom: l.night };
          return {
            venuePrice: rate?.venue_price ?? tier?.venuePrice ?? null,
            netPay: rate?.net_pay ?? tier?.netPay ?? null,
            priceSource: rate ? ("rate" as const) : tier ? ("tier" as const) : ("none" as const),
            priceFrom: null,
          };
        })(),
        hidden,
        hiddenWhy:
          hidden === "blocked"
            ? blockedBy.get(p.id) === "not_a_fit"
              ? "Venue passed: not a fit"
              : "Refused entry at this venue"
            : hidden === "booked_elsewhere"
              ? `${el!.status === "requested" ? "Requested" : "Booked"} at ${el!.venueName}`
              : hidden === "blacklisted"
                ? "Blacklisted"
                : hidden === "inactive"
                  ? "Inactive"
                  : undefined,
      };
    });

  // rest ↓ (never attended first), then rating ↓
  const visible = candidates
    .filter((c) => !c.hidden)
    .sort((a, b) => {
      const ra = a.restDays ?? Number.POSITIVE_INFINITY;
      const rb = b.restDays ?? Number.POSITIVE_INFINITY;
      if (ra !== rb) return rb - ra;
      return (b.rating ?? 0) - (a.rating ?? 0);
    });
  const hidden = candidates.filter((c) => c.hidden && c.hidden !== "inactive" && c.hidden !== "blacklisted").concat(
    candidates.filter((c) => c.hidden === "blacklisted" || c.hidden === "inactive"),
  );

  const used = await slotsUsed(tx, n.id);
  const budget = await weekBudget(tx, v.id, n.night);
  const listTotal = items.reduce((s, x) => add(s, x.i.venuePrice), "0");
  const listMargin = items.reduce((s, x) => add(s, sub(x.i.venuePrice, x.i.netPay)), "0");

  return {
    night: n,
    venue: v,
    shortlist: sl ?? null,
    items: items.map((x) => ({
      item: x.i,
      person: x.p,
      kind: kindOf(x.p.lists),
      photoFileId: photoBy.get(x.p.id) ?? null,
      margin: sub(x.i.venuePrice, x.i.netPay),
    })),
    suggestions: visible,
    hidden,
    slots: { open: n.openSlots, closed: n.closed, ...used },
    budget,
    totals: {
      ifAllPicked: listTotal,
      budgetAfter: budget.budget === null ? null : sub(budget.left, listTotal),
      margin: listMargin,
      avgMargin: items.length ? fromSatang(Math.round(toSatang(listMargin) / items.length)) : null,
    },
  };
}

/* ───────────── builder writes (founders + the venue's PIC) ───────────── */

async function itemWithNight(tx: Tx, itemId: string) {
  const [r] = await tx
    .select({ i: shortlistItems, s: shortlists, n: venueNights })
    .from(shortlistItems)
    .innerJoin(shortlists, eq(shortlists.id, shortlistItems.shortlistId))
    .innerJoin(venueNights, eq(venueNights.id, shortlists.venueNightId))
    .where(eq(shortlistItems.id, itemId));
  if (!r) throw new RuleError("Not on the shortlist");
  return r;
}

/** Why a person can't go on this venue's list tonight, or null. */
export async function blockReason(tx: Tx, personId: string, venueId: string, night: ISODate): Promise<string | null> {
  const [p] = await tx.select({ status: people.status }).from(people).where(eq(people.id, personId));
  if (!p) return "Person not found";
  if (p.status === "blacklisted") return "Not allowed — blacklisted";
  if (p.status === "inactive") return "Inactive";
  const [b] = await tx
    .select({ id: venueBlocks.id })
    .from(venueBlocks)
    .where(and(eq(venueBlocks.venueId, venueId), eq(venueBlocks.personId, personId), isNull(venueBlocks.liftedAt)))
    .limit(1);
  if (b) return "Blocked at this venue";
  const [el] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.personId, personId), eq(bookings.night, night), ne(bookings.venueId, venueId), inArray(bookings.status, ["requested", "confirmed", "attended"])))
    .limit(1);
  if (el) return "Already requested or booked at another venue that night";
  return null;
}

export async function addToShortlist(
  u: AuthUser,
  venueNightId: string,
  personId: string,
  opts: { venuePrice?: string | null; netPay?: string | null; pax?: number; note?: string | null; source?: "builder" | "application"; nightApplicationId?: string } = {},
) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { n, v } = await loadNight(tx, venueNightId);
    await assertStaffForVenue(tx, u, v.id);
    const why = await blockReason(tx, personId, v.id, n.night);
    if (why) throw new RuleError(why);
    const sl = await ensureShortlist(tx, venueNightId, u.id);
    const [dup] = await tx
      .select({ id: shortlistItems.id })
      .from(shortlistItems)
      .where(and(eq(shortlistItems.shortlistId, sl.id), eq(shortlistItems.personId, personId), isNull(shortlistItems.removedAt)));
    if (dup) throw new RuleError("Already on this shortlist");
    const price =
      opts.venuePrice !== undefined
        ? { venuePrice: opts.venuePrice, netPay: opts.netPay ?? null, source: "manual" as const }
        : await defaultPrice(tx, personId, v.id, n.night);
    const [{ max }] = await tx
      .select({ max: sql<number>`coalesce(max(${shortlistItems.sortPosition}), 0)::int` })
      .from(shortlistItems)
      .where(eq(shortlistItems.shortlistId, sl.id));
    const [row] = await tx
      .insert(shortlistItems)
      .values({
        shortlistId: sl.id,
        personId,
        venuePrice: price.venuePrice,
        netPay: price.netPay,
        priceSource: price.source,
        sortPosition: max + 1,
        pax: opts.pax ?? 1,
        note: opts.note ?? null,
        source: opts.source ?? "builder",
        nightApplicationId: opts.nightApplicationId ?? null,
      })
      .returning();
    return row;
  });
}

export async function removeFromShortlist(u: AuthUser, itemId: string, reason = "Removed by staff") {
  return withSystem({ userId: u.id }, async (tx) => {
    const { i, n } = await itemWithNight(tx, itemId);
    await assertStaffForVenue(tx, u, n.venueId);
    if (i.decision === "sent") throw new RuleError("Already sent as a booking — cancel the booking instead.");
    await tx.update(shortlistItems).set({ removedAt: new Date(), removedReason: reason }).where(eq(shortlistItems.id, itemId));
  });
}

export async function moveShortlistItem(u: AuthUser, itemId: string, dir: "up" | "down") {
  return withSystem({ userId: u.id }, async (tx) => {
    const { i, n } = await itemWithNight(tx, itemId);
    await assertStaffForVenue(tx, u, n.venueId);
    const all = await tx
      .select()
      .from(shortlistItems)
      .where(and(eq(shortlistItems.shortlistId, i.shortlistId), isNull(shortlistItems.removedAt)))
      .orderBy(asc(shortlistItems.sortPosition), asc(shortlistItems.createdAt));
    const idx = all.findIndex((x) => x.id === itemId);
    const j = dir === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || j < 0 || j >= all.length) return;
    [all[idx], all[j]] = [all[j], all[idx]];
    for (let k = 0; k < all.length; k++) {
      if (all[k].sortPosition !== k + 1) await tx.update(shortlistItems).set({ sortPosition: k + 1 }).where(eq(shortlistItems.id, all[k].id));
    }
  });
}

/** PIC/founder sets the price for this send (F&F may be 0 / empty). */
export async function setItemPrice(u: AuthUser, itemId: string, venuePrice: string | null, netPay: string | null) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { i, n } = await itemWithNight(tx, itemId);
    await assertStaffForVenue(tx, u, n.venueId);
    if (i.decision === "sent") throw new RuleError("Already sent — the booking keeps the price it was sent with.");
    await tx.update(shortlistItems).set({ venuePrice, netPay, priceSource: "manual" }).where(eq(shortlistItems.id, itemId));
  });
}

/**
 * Publish to the venue. Needs open slots for that night; up to a month ahead.
 * Prices are copied onto items now (manual prices are kept).
 */
export async function publishShortlist(u: AuthUser, venueNightId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { n, v } = await loadNight(tx, venueNightId);
    await assertStaffForVenue(tx, u, v.id);
    const today = bkkToday();
    if (n.night < today) throw new RuleError("That night has passed.");
    if (n.night > addDays(today, 31)) throw new RuleError("Shortlists go out up to a month ahead.");
    if (n.closed || !n.openSlots) throw new RuleError("The venue hasn't set open slots for this night.");
    const sl = await ensureShortlist(tx, venueNightId, u.id);
    const items = await tx
      .select()
      .from(shortlistItems)
      .where(and(eq(shortlistItems.shortlistId, sl.id), isNull(shortlistItems.removedAt)));
    if (!items.length) throw new RuleError("Add people before publishing.");
    for (const it of items) {
      if (it.priceSource === "manual" || it.decision === "sent") continue;
      const p = await defaultPrice(tx, it.personId, v.id, n.night);
      await tx
        .update(shortlistItems)
        .set({ venuePrice: p.venuePrice, netPay: p.netPay, priceSource: p.source })
        .where(eq(shortlistItems.id, it.id));
    }
    const first = sl.status === "draft";
    await tx
      .update(shortlists)
      .set({ status: sl.status === "confirmed" ? "confirmed" : "published", publishedAt: sl.publishedAt ?? new Date(), publishedBy: u.id })
      .where(eq(shortlists.id, sl.id));
    if (first) {
      await notifyUsers(tx, await venueUserIds(tx, v.id), {
        kind: "shortlist_published",
        title: `Shortlist ready · ${n.night}`,
        body: `${items.length} people on your Full House shortlist. Pick and send by the night.`,
        link: `/venue/nights/${n.night}`,
      });
    }
    return { published: true, count: items.length };
  });
}

/* ───────────── venue side: pick / pass / send ───────────── */

export const PASS_REASONS = ["not_a_fit", "not_tonight", "too_expensive", "other"] as const;

export async function venueDecide(
  u: AuthUser,
  itemId: string,
  decision: "picked" | "passed" | null,
  pass?: { reason: (typeof PASS_REASONS)[number]; note?: string | null },
) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { i, s, n } = await itemWithNight(tx, itemId);
    assertVenueManager(u, n.venueId);
    if (s.status === "draft") throw new RuleError("Not published yet");
    if (i.removedAt) throw new RuleError("No longer available");
    if (i.decision === "sent") throw new RuleError("Already sent");
    if (decision === "passed" && !pass?.reason) throw new RuleError("Pick a reason");
    await tx
      .update(shortlistItems)
      .set({
        decision,
        passReason: decision === "passed" ? pass!.reason : null,
        passNote: decision === "passed" ? (pass?.note ?? null) : null,
        decidedBy: u.id,
        decidedAt: new Date(),
      })
      .where(eq(shortlistItems.id, itemId));
    // "Not a fit" blocks that KOL from this venue's shortlists until a founder lifts it.
    if (decision === "passed" && pass!.reason === "not_a_fit") {
      await tx.insert(venueBlocks).values({
        venueId: n.venueId,
        personId: i.personId,
        source: "not_a_fit",
        note: pass?.note ?? null,
        shortlistItemId: i.id,
        createdBy: u.id,
      });
    }
  });
}

/**
 * Send picks → bookings (status requested) with venue price AND net pay copied
 * from the shortlist item. Requested + confirmed can never exceed open slots.
 * Over the weekly budget: warn but allow (returns overBudget).
 */
export async function sendPicks(u: AuthUser, venueNightId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { n, v } = await loadNight(tx, venueNightId);
    assertVenueManager(u, v.id);
    const [sl] = await tx.select().from(shortlists).where(eq(shortlists.venueNightId, venueNightId));
    if (!sl || sl.status === "draft") throw new RuleError("No shortlist for this night");
    const picks = await tx
      .select({ i: shortlistItems, p: people })
      .from(shortlistItems)
      .innerJoin(people, eq(people.id, shortlistItems.personId))
      .where(and(eq(shortlistItems.shortlistId, sl.id), eq(shortlistItems.decision, "picked"), isNull(shortlistItems.removedAt)));
    if (!picks.length) throw new RuleError("Pick someone first");
    const used = await slotsUsed(tx, n.id);
    const want = picks.reduce((s, x) => s + x.i.pax, 0);
    const open = n.openSlots ?? 0;
    if (used.used + want > open)
      throw new RuleError(`Only ${Math.max(0, open - used.used)} slot(s) left tonight — you picked ${want}.`);

    const created: string[] = [];
    for (const { i, p } of picks) {
      const why = await blockReason(tx, p.id, v.id, n.night);
      if (why) throw new RuleError(`${p.nickname}: ${why}`);
      const [b] = await tx
        .insert(bookings)
        .values({
          night: n.night,
          venueId: v.id,
          venueNightId: n.id,
          personId: p.id,
          shortlistItemId: i.id,
          source: i.source === "application" ? "application" : "shortlist",
          pax: i.pax,
          status: "requested",
          offer: p.defaultOffer,
          feeTier: p.defaultFeeTier,
          venuePrice: i.venuePrice,
          netPay: i.netPay,
          picUserId: v.picUserId,
          requestedBy: u.id,
          requestedAt: new Date(),
        })
        .returning({ id: bookings.id });
      created.push(b.id);
      await tx.update(shortlistItems).set({ decision: "sent", decidedBy: u.id, decidedAt: new Date() }).where(eq(shortlistItems.id, i.id));
      // move group guests from the application onto the booking
      if (i.nightApplicationId) {
        await tx.execute(sql`update group_guests set booking_id = ${b.id} where night_application_id = ${i.nightApplicationId}`);
      }
    }
    const after = await slotsUsed(tx, n.id);
    if (after.used >= open) {
      await tx.update(shortlists).set({ status: "confirmed", venueConfirmedAt: new Date(), venueConfirmedBy: u.id }).where(eq(shortlists.id, sl.id));
    }
    await notifyUsers(tx, [v.picUserId], {
      kind: "pick_requested",
      title: `${v.name} picked ${picks.length} · ${n.night}`,
      body: picks.map((x) => x.p.nickname).join(", "),
      link: "/pic/confirm",
    });
    const b = await weekBudget(tx, v.id, n.night);
    return { created, overBudget: b.left !== null && toSatang(b.left) < 0, budgetLeft: b.left };
  });
}

/** Venue closes the shortlist ("done picking"). Reopens automatically if a KOL declines. */
export async function confirmShortlist(u: AuthUser, venueNightId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const { v } = await loadNight(tx, venueNightId);
    assertVenueManager(u, v.id);
    await tx
      .update(shortlists)
      .set({ status: "confirmed", venueConfirmedAt: new Date(), venueConfirmedBy: u.id })
      .where(and(eq(shortlists.venueNightId, venueNightId), ne(shortlists.status, "draft")));
  });
}

/** When a person is booked at one venue, they drop off other venues' lists that night. */
export async function dropFromOtherLists(tx: Tx, personId: string, night: ISODate, keepVenueId: string) {
  await tx.execute(sql`
    update shortlist_items i set removed_at = now(), removed_reason = 'Booked elsewhere'
    from shortlists s join venue_nights n on n.id = s.venue_night_id
    where i.shortlist_id = s.id and i.person_id = ${personId} and n.night = ${night}
      and n.venue_id <> ${keepVenueId} and i.removed_at is null and i.decision is distinct from 'sent'`);
  await tx.execute(sql`
    update night_applications a set status = 'declined', decline_reason = 'Booked elsewhere', updated_at = now()
    from venue_nights n
    where a.venue_night_id = n.id and a.person_id = ${personId} and n.night = ${night}
      and n.venue_id <> ${keepVenueId} and a.status = 'pending'`);
}

/* re-exported for pages */
export { kindOf };
export type BuilderData = Awaited<ReturnType<typeof builderData>>;
