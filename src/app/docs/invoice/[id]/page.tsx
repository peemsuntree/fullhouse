import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { invoiceLines, invoices } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { companyMissing } from "@/lib/tax";
import { BlockedDoc, DocDesk, InvoicePaper } from "@/components/money/docs";
import { companyFor, denied, docVenue } from "@/components/money/doc-data";

export const metadata: Metadata = { title: "Invoice" };

/** D1 — ใบแจ้งหนี้. Founders, the accountant, and the venue's own users (issued only — RLS). */
export default async function InvoiceDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await withAuth(async (tx, u) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id));
    if (!inv) return null;
    const lines = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id)).orderBy(asc(invoiceLines.position));
    return { inv, lines, c: await companyFor(tx), v: await docVenue(tx, inv.venueId), founder: u.role === "founder" };
  }).catch(denied);
  if (!d) notFound();
  const miss = companyMissing(d.c);
  if (miss.length) return <BlockedDoc missing={miss} founder={d.founder} />;
  return (
    <DocDesk title={`${d.inv.number ?? "DRAFT"} · ${d.v.name}`}>
      <InvoicePaper c={d.c} v={d.v} inv={{ ...d.inv, lines: d.lines }} />
    </DocDesk>
  );
}
