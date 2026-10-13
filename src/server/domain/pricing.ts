import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { bookings, people, rates, tiers } from "@/db/schema";
import type { Tx } from "@/db";
import { addDays, type ISODate } from "@/lib/time";

/**
 * Pricing. The real price is per shortlist item (per KOL, per venue, per night) and PICs set it.
 * The starting price (`defaultPrice`) is, in order:
 *  1. this KOL's last price at this venue on the same weekday;
 *  2. their last price at this venue on any day;
 *  3. the rate for this KOL at this venue (latest effective_from <= night);
 *  4. the tier default for the KOL's offer and fee tier.
 * Once on a list the price is copied onto the item and the booking — never recalculated after publish.
 * Global average = mean venue price of attended bookings across all venues, last 90 days.
 */
export type Price = { venuePrice: string | null; netPay: string | null; source: "rate" | "tier" | "none" };
/** last_dow = this KOL's last price at this venue on the same weekday; last = last price at this venue on any day */
export type DefaultPrice = { venuePrice: string | null; netPay: string | null; source: "last_dow" | "last" | "rate" | "tier" | "none" };
type Last = { venuePrice: string; netPay: string | null; night: ISODate };

/** Bookings that carried a real price to the venue (picked, booked, attended or contested). */
const PRICED = sql`status in ('requested', 'confirmed', 'attended', 'no_show', 'no_entry', 'disputed')`;

/**
 * Per person: the last price at this venue on the same weekday as `night`, and the last on any day
 * (bookings before `night`). Prices vary by day, so the same weekday is the best starting point.
 */
export async function lastPricesAt(tx: Tx, venueId: string, night: ISODate, personIds?: string[]) {
  if (personIds && !personIds.length) return new Map<string, { dow?: Last; any?: Last }>();
  const rows = await tx.execute<{ person_id: string; same: boolean; venue_price: string; net_pay: string | null; night: string }>(sql`
    select distinct on (person_id, same) person_id, same, venue_price, net_pay, night from (
      select person_id, (extract(dow from night) = extract(dow from ${night}::date)) as same, venue_price, net_pay, night, created_at
      from bookings
      where venue_id = ${venueId} and night < ${night} and venue_price is not null and ${PRICED}
        ${personIds ? sql`and person_id in (${sql.join(personIds.map((id) => sql`${id}`), sql`, `)})` : sql``}
    ) b
    order by person_id, same, night desc, created_at desc`);
  const out = new Map<string, { dow?: Last; any?: Last }>();
  for (const r of rows) {
    const e = out.get(r.person_id) ?? {};
    const v: Last = { venuePrice: r.venue_price, netPay: r.net_pay, night: String(r.night).slice(0, 10) };
    if (r.same) e.dow = v;
    if (!e.any || v.night > e.any.night) e.any = v;
    out.set(r.person_id, e);
  }
  return out;
}

/** Starting price for a KOL on a shortlist: last same-weekday price here → last price here → rate → tier. */
export async function defaultPrice(tx: Tx, personId: string, venueId: string, night: ISODate): Promise<DefaultPrice> {
  const last = (await lastPricesAt(tx, venueId, night, [personId])).get(personId);
  if (last?.dow) return { venuePrice: last.dow.venuePrice, netPay: last.dow.netPay, source: "last_dow" };
  if (last?.any) return { venuePrice: last.any.venuePrice, netPay: last.any.netPay, source: "last" };
  return priceFor(tx, personId, venueId, night);
}

export async function priceFor(tx: Tx, personId: string, venueId: string, night: ISODate): Promise<Price> {
  const [rate] = await tx
    .select({ venuePrice: rates.venuePrice, netPay: rates.netPay })
    .from(rates)
    .where(and(eq(rates.personId, personId), eq(rates.venueId, venueId), lte(rates.effectiveFrom, night)))
    .orderBy(desc(rates.effectiveFrom), desc(rates.createdAt))
    .limit(1);
  if (rate) return { ...rate, source: "rate" };
  const [p] = await tx.select({ offer: people.defaultOffer, feeTier: people.defaultFeeTier }).from(people).where(eq(people.id, personId));
  if (!p) return { venuePrice: null, netPay: null, source: "none" };
  const [tier] = await tx
    .select({ venuePrice: tiers.venuePrice, netPay: tiers.netPay })
    .from(tiers)
    .where(and(eq(tiers.offer, p.offer), eq(tiers.feeTier, p.feeTier)));
  if (tier) return { ...tier, source: "tier" };
  return { venuePrice: null, netPay: null, source: "none" };
}

export type GlobalAverage = { venuePrice: string | null; netPay: string | null; margin: string | null; nights: number };

/** 90-day averages from attended bookings. Pass venueIds to restrict (PIC KPI). */
export async function globalAverage(tx: Tx, personId: string, today: ISODate): Promise<GlobalAverage> {
  const [r] = await tx
    .select({
      vp: sql<string | null>`round(avg(${bookings.venuePrice}), 2)`,
      np: sql<string | null>`round(avg(${bookings.netPay}), 2)`,
      m: sql<string | null>`round(avg(${bookings.venuePrice} - ${bookings.netPay}), 2)`,
      n: sql<number>`count(*)::int`,
    })
    .from(bookings)
    .where(and(eq(bookings.personId, personId), eq(bookings.status, "attended"), gte(bookings.night, addDays(today, -90))));
  return { venuePrice: r?.vp ?? null, netPay: r?.np ?? null, margin: r?.m ?? null, nights: r?.n ?? 0 };
}
