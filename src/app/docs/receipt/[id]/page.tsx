import type { Metadata } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { invoices, receipts } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { companyMissing, invoiceBalance } from "@/lib/tax";
import { BlockedDoc, DocDesk, ReceiptPaper } from "@/components/money/docs";
import { companyFor, denied, docVenue } from "@/components/money/doc-data";

export const metadata: Metadata = { title: "Receipt" };

/** D2 — ใบเสร็จรับเงิน. Founders, the accountant, and the venue's own users (RLS). */
export default async function ReceiptDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await withAuth(async (tx, u) => {
    const [rc] = await tx.select().from(receipts).where(eq(receipts.id, id));
    if (!rc) return null;
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, rc.invoiceId));
    if (!inv) return null;
    const all = await tx
      .select()
      .from(receipts)
      .where(and(eq(receipts.invoiceId, inv.id), isNull(receipts.voidedAt)))
      .orderBy(asc(receipts.date), asc(receipts.number));
    const idx = all.findIndex((r) => r.id === rc.id);
    const upto = idx >= 0 ? all.slice(0, idx + 1) : [...all, rc];
    return { rc, inv, prior: upto.slice(0, -1), bal: invoiceBalance(inv, upto), c: await companyFor(tx), v: await docVenue(tx, inv.venueId), founder: u.role === "founder" };
  }).catch(denied);
  if (!d) notFound();
  const miss = companyMissing(d.c);
  if (miss.length) return <BlockedDoc missing={miss} founder={d.founder} />;
  return (
    <DocDesk title={`${d.rc.number} · ${d.v.name}`}>
      <ReceiptPaper
        c={d.c}
        v={d.v}
        r={{
          number: d.rc.number,
          date: d.rc.date,
          amount: d.rc.amount,
          whtDeducted: d.rc.whtDeducted,
          method: d.rc.method,
          reference: d.rc.reference,
          voided: !!d.rc.voidedAt,
          invoice: { number: d.inv.number, periodStart: d.inv.periodStart, periodEnd: d.inv.periodEnd, total: d.inv.total },
          prior: d.prior,
          balanceAfter: d.bal.left,
        }}
      />
    </DocDesk>
  );
}
