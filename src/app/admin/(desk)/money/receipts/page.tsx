import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { MONO, Panel, Pill, Tile, Tiles, creditChip } from "@/components/money/bits";
import { CertActions, ReceiptForm } from "@/components/money/receipt-form";
import { RefundAction } from "@/components/money/venue-credits";
import { requireUser, withAuth } from "@/server/auth";
import { peekNumber, receivables, shortPeriod, venueCreditList } from "@/server/domain/billing";
import { fileUrl } from "@/server/files";
import { amount, baht, toSatang, fromSatang } from "@/lib/money";
import { addDays, fmtNight } from "@/lib/time";

export const metadata: Metadata = { title: "Payments received" };

const COLS = "118px minmax(0,1fr) 88px 72px 88px 64px 92px";

/** F9 — open invoices, receipts (part payments), venue WHT certificates owed / received. */
export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<{ i?: string }> }) {
  await requireUser({ roles: ["founder"] });
  const { i } = await searchParams;
  const { rows, certs, today, next, credits } = await withAuth(async (tx) => {
    const r = await receivables(tx);
    return { ...r, next: await peekNumber(tx, "RC", Number(r.today.slice(0, 4))), credits: await venueCreditList(tx) };
  });
  // open first (refunds owed, carry-overs waiting), then the latest closed ones
  const openCredits = credits.filter((c) => c.status === "open");
  const shownCredits = [...openCredits, ...credits.filter((c) => c.status !== "open").slice(0, 6)];
  const expected = rows.reduce((s, r) => s + toSatang(r.balance.cashLeft), 0);
  const overdue = rows.filter((r) => r.overdueDays > 0);
  const overdueSum = overdue.reduce((s, r) => s + toSatang(r.balance.cashLeft), 0);
  const owed = certs.filter((c) => !c.c.receivedAt);
  const owedSum = owed.reduce((s, c) => s + toSatang(c.c.amount), 0);
  const sel = rows.find((r) => r.id === i) ?? overdue[0] ?? rows.find((r) => r.status === "part_paid") ?? rows[0];
  const selCert = sel ? certs.find((c) => c.c.invoiceId === sel.id) : null;
  const worst = [...overdue].sort((a, b) => b.overdueDays - a.overdueDays)[0];
  return (
    <Page>
      <PageHeader title="PAYMENTS RECEIVED" />
      <Tiles cols={3}>
        <Tile l="OPEN · EXPECTED" v={baht(fromSatang(expected))} sub={`${rows.length} invoice${rows.length === 1 ? "" : "s"}, after venue WHT`} />
        <Tile
          l="OVERDUE"
          v={baht(fromSatang(overdueSum))}
          tone={overdueSum ? "brand" : undefined}
          sub={worst ? `${worst.venue} · ${worst.overdueDays} day${worst.overdueDays === 1 ? "" : "s"}${overdue.length > 1 ? ` · +${overdue.length - 1} more` : ""}` : "nothing overdue"}
        />
        <Tile l="VENUE WHT CERTS OWED" v={`${owed.length} · ${baht(fromSatang(owedSum))}`} sub="needed for Full House's own tax filing" />
      </Tiles>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="OPEN INVOICES">
            <div className="overflow-x-auto">
              <div className="min-w-[600px]">
                <div className="grid gap-2 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
                  <span>NUMBER</span>
                  <span>VENUE</span>
                  <span className="text-right">TOTAL</span>
                  <span className="text-right">WHT</span>
                  <span className="text-right">RECEIVED</span>
                  <span>DUE</span>
                  <span>STATUS</span>
                </div>
                {rows.map((r) => {
                  const st =
                    r.overdueDays > 0
                      ? { t: "OVERDUE", bg: "#FBEDEE", fg: "#D6121F" }
                      : r.status === "part_paid"
                        ? { t: "PART PAID", bg: "#FDF3DE", fg: "#9A6400" }
                        : { t: "ISSUED", bg: "#EFEAE6", fg: "#141111" };
                  return (
                    <Link
                      key={r.id}
                      href={`/admin/money/receipts?i=${r.id}`}
                      scroll={false}
                      className="grid items-center gap-2 border-b border-hair px-4 py-[11px] text-[13px] hover:bg-paper"
                      style={{ gridTemplateColumns: COLS, background: sel?.id === r.id ? "#FBEDEE" : r.overdueDays > 0 ? "#FFF8F8" : undefined }}
                    >
                      <span className="font-mono text-[12px] font-semibold">{r.number}</span>
                      <span className="truncate">{r.venue}</span>
                      <span className="text-right font-mono text-[12px] font-semibold">{baht(r.total)}</span>
                      <span className={`${MONO} text-right text-[12px] text-muted`}>{toSatang(r.wht) ? baht(r.wht) : "—"}</span>
                      <span className={`${MONO} text-right text-[12px]`}>{baht(r.balance.received)}</span>
                      <span className={`${MONO} text-[12px]`}>{r.dueDate ? fmtNight(r.dueDate, "en", { dow: false }).toUpperCase() : "—"}</span>
                      <Pill bg={st.bg} fg={st.fg} className="justify-self-start">
                        {st.t}
                      </Pill>
                    </Link>
                  );
                })}
                {!rows.length && <div className="p-4 text-[13px] text-muted">No open invoices.</div>}
              </div>
            </div>
          </Panel>
          <Panel title="VENUE WHT CERTIFICATES (50 ทวิ TO FULL HOUSE)">
            {certs.map((c) => {
              const overdueInv = c.invStatus !== "paid" && c.dueDate && c.dueDate < today;
              const status = c.c.receivedAt
                ? `✓ Received ${fmtNight(c.c.receivedAt, "en", { dow: false })}${c.c.fileId ? " · file" : ""}`
                : c.invStatus === "part_paid"
                  ? "Owed · payment part-received"
                  : overdueInv
                    ? "Owed · invoice overdue"
                    : "Owed";
              return (
                <div key={c.c.id} className="grid items-center gap-2.5 border-b border-hair px-4 py-[11px] text-[13px] last:border-b-0" style={{ gridTemplateColumns: "118px minmax(0,1fr) 88px 170px 130px" }}>
                  <span className="font-mono text-[12px] font-semibold">{c.number}</span>
                  <span className="truncate">{c.venue}</span>
                  <span className="text-right font-mono text-[12px] font-semibold">฿{amount(c.c.amount)}</span>
                  <span className="text-[12px]" style={{ color: c.c.receivedAt ? "#1F7A45" : overdueInv ? "#D6121F" : "#9A6400" }}>
                    {status}
                  </span>
                  <CertActions id={c.c.id} received={!!c.c.receivedAt} fileHref={c.c.fileId ? fileUrl(c.c.fileId) : null} />
                </div>
              );
            })}
            {!certs.length && <div className="p-4 text-[13px] text-muted">No venue withholding certificates yet.</div>}
          </Panel>
          <Panel title="VENUE CREDITS">
            <div className="overflow-x-auto">
              <div className="min-w-[640px]">
                {shownCredits.map((c) => {
                  const chip = c.kind !== "kept" && c.status === "open" && c.sourceStatus !== "paid" ? { t: "BUDGET UNPAID", bg: "#EFEAE6", fg: "#6B6360" } : creditChip(c);
                  return (
                    <div key={c.id} className="grid items-center gap-2.5 border-b border-hair px-4 py-[11px] text-[13px] last:border-b-0" style={{ gridTemplateColumns: "96px minmax(0,1fr) 118px 88px 150px 130px" }}>
                      <span className={`${MONO} text-[12px]`}>{shortPeriod(c.weekStart, addDays(c.weekStart, 6))}</span>
                      <span className="truncate">{c.venue}</span>
                      <span className="font-mono text-[12px] text-muted">{c.source}</span>
                      <span className="text-right font-mono text-[12px] font-semibold">฿{amount(c.amount)}</span>
                      <Pill bg={chip.bg} fg={chip.fg} className="justify-self-start">
                        {chip.t}
                      </Pill>
                      {c.kind === "refund" && c.status === "open" && c.sourceStatus === "paid" ? (
                        <RefundAction id={c.id} today={today} min={addDays(c.weekStart, 6)} />
                      ) : c.status === "refunded" ? (
                        <span className="flex flex-col items-start font-mono text-[11px] text-muted">
                          <span>
                            {c.refundedAt ? fmtNight(c.refundedAt, "en", { dow: false }).toUpperCase() : ""} · {c.transferRef}
                          </span>
                          {c.slipFileId && (
                            <a href={fileUrl(c.slipFileId) ?? undefined} target="_blank" className="font-semibold text-brand">
                              SLIP
                            </a>
                          )}
                        </span>
                      ) : (
                        <span />
                      )}
                    </div>
                  );
                })}
                {!shownCredits.length && <div className="p-4 text-[13px] text-muted">No venue credits.</div>}
              </div>
            </div>
          </Panel>
        </div>
        {sel ? (
          <ReceiptForm
            inv={{
              id: sel.id,
              number: sel.number,
              venue: sel.venue,
              total: sel.total,
              wht: sel.wht,
              netExpected: sel.netExpected,
              cashLeft: sel.balance.cashLeft,
              whtLeft: sel.balance.whtLeft,
              received: sel.balance.received,
            }}
            nextNumber={next}
            today={today}
            certStatus={selCert ? (selCert.c.receivedAt ? "received" : "not yet — tracked as owed") : toSatang(sel.wht) ? "will be tracked as owed" : "venue doesn't withhold"}
          />
        ) : (
          <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">Nothing to record — every invoice is paid.</div>
        )}
      </div>
    </Page>
  );
}
