import "server-only";
import { eq } from "drizzle-orm";
import { forbidden, notFound } from "next/navigation";
import { bookings, payoutLines, payments, payouts, settings, venues } from "@/db/schema";
import type { Tx } from "@/db";
import { withSystem } from "@/db";
import type { Company, DocVenue } from "./docs";
import { fmtNight } from "@/lib/time";

export async function companyFor(tx: Tx): Promise<Company> {
  const [s] = await tx
    .select({
      companyNameTh: settings.companyNameTh,
      companyNameEn: settings.companyNameEn,
      taxId: settings.taxId,
      branch: settings.branch,
      addressTh: settings.addressTh,
      addressEn: settings.addressEn,
      bankForVenues: settings.bankForVenues,
      vatRegistered: settings.vatRegistered,
    })
    .from(settings)
    .where(eq(settings.id, 1));
  return s ?? { companyNameTh: null, companyNameEn: null, taxId: null, branch: null, addressTh: null, addressEn: null, bankForVenues: null, vatRegistered: false };
}

/** Explicit columns — venue users only have column grants on these. */
export async function docVenue(tx: Tx, venueId: string): Promise<DocVenue> {
  const [v] = await tx
    .select({ name: venues.name, legalName: venues.legalName, legalNameTh: venues.legalNameTh, address: venues.address, taxId: venues.taxId, branch: venues.branch })
    .from(venues)
    .where(eq(venues.id, venueId));
  if (!v) notFound();
  return v;
}

/** RLS "permission denied" → 403; anything else rethrows. */
export function denied(e: unknown): never {
  const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === "42501") forbidden();
  if (code === "22P02") notFound(); // not a uuid
  throw e;
}

/** "Mint · Maison Noir · Fri 9 Oct" for the 50 ทวิ income line — read after the caller proved access to the certificate. */
export async function certDetail(paymentId: string, nickname: string) {
  return withSystem({ userId: null }, async (tx) => {
    const rows = await tx
      .select({ night: payouts.night, venue: venues.name })
      .from(payments)
      .innerJoin(payouts, eq(payouts.id, payments.payoutId))
      .innerJoin(payoutLines, eq(payoutLines.payoutId, payouts.id))
      .innerJoin(bookings, eq(bookings.id, payoutLines.bookingId))
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(eq(payments.id, paymentId));
    const vs = [...new Set(rows.map((r) => r.venue))].join(", ");
    const night = rows[0]?.night;
    return [nickname, vs, night ? fmtNight(night, "en", { year: true }) : null].filter(Boolean).join(" · ");
  });
}
