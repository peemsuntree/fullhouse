import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { bookings, people, rates, tiers } from "@/db/schema";
import type { Tx } from "@/db";
import { addDays, type ISODate } from "@/lib/time";

/**
 * Pricing:
 *  1. Use the rate for this KOL at this venue, if one is set (latest effective_from <= night).
 *  2. Otherwise the tier default for the KOL's offer and fee tier.
 *  3. The price is copied onto shortlist items and bookings — never recalculated.
 * Global average = mean venue price of attended bookings across all venues, last 90 days.
 */
export type Price = { venuePrice: string | null; netPay: string | null; source: "rate" | "tier" | "none" };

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
