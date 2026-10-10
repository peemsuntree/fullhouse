import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { invoiceLines as invoiceLinesT, venues } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { CompanyChip, MONO, Pill, creditChip } from "@/components/money/bits";
import { BillingActions } from "@/components/money/billing-actions";
import { requireUser, withAuth } from "@/server/auth";
import { companySettings, computeLines, overdueInvoices, peekNumber, venueMissing, venueWeeks, type VenueWeekRow } from "@/server/domain/billing";
import { PaymentsView } from "@/components/money/payments-view";
import { amount, baht, toSatang } from "@/lib/money";
import { companyMissing, invoiceTotals, periodLabel, DEFAULT_WHT_RATE } from "@/lib/tax";
import { addDays, bkkToday, fmtNight } from "@/lib/time";

export const metadata: Metadata = { title: "Billing" };

const COLS = "minmax(0,1.6fr) 96px 40px 40px 90px 136px 124px";

function stateChip(r: VenueWeekRow): { t: string; bg: string; fg: string } {
  const short = (n: string | null) => (n ? n.replace(/^INV-\d{4}-/, "INV-") : "ISSUED");
  switch (r.state) {
    case "review":
      return r.mode === "per_night" ? { t: "ISSUE", bg: "#D6121F", fg: "#fff" } : { t: "REVIEW →", bg: "#FBEDEE", fg: "#D6121F" };
    case "open":
      return { t: r.mode === "per_night" ? "NIGHT OPEN" : "WEEK OPEN", bg: "#EFEAE6", fg: "#6B6360" };
    case "draft":
      return { t: "DRAFT · REVIEW", bg: "#FBEDEE", fg: "#D6121F" };
    case "issued":
      return r.invoice
        ? { t: short(r.invoice.number) + (r.invoice.status === "paid" ? " ✓" : ""), bg: "#141111", fg: "#fff" }
        : { t: short(r.budgetInvoice?.number ?? null) + (r.budgetInvoice?.status === "paid" ? " ✓" : ""), bg: "#141111", fg: "#fff" };
    case "issue_budget":
      return { t: "ISSUE BUDGET", bg: "#D6121F", fg: "#fff" };
    case "reconcile":
      return { t: "RECONCILE", bg: "#FDF3DE", fg: "#9A6400" };
    case "reconciled":
      return { t: `${short(r.budgetInvoice?.number ?? null)} ✓`, bg: "#141111", fg: "#fff" };
    default:
      return { t: "NOTHING TO BILL", bg: "#F5F2EF", fg: "#8A817D" };
  }
}

/** F8 — venue-weeks → review → issue invoice. */
export default async function BillingPage({ searchParams }: { searchParams: Promise<{ k?: string; tab?: string; i?: string }> }) {
  await requireUser({ roles: ["founder"] });
  const { k, tab, i } = await searchParams;
  const payments = tab === "payments";
  const overdueCount = await withAuth(async (tx) => (await overdueInvoices(tx)).length);
  const tabs = (
    <div className="grid grid-cols-2 border border-line bg-white">
      <Link href="/admin/money/billing" scroll={false} className={`flex h-10 items-center justify-center px-5 text-[13px] font-semibold ${payments ? "text-muted" : "bg-ink text-white"}`}>
        Invoice
      </Link>
      <Link
        href="/admin/money/billing?tab=payments"
        scroll={false}
        className={`flex h-10 items-center justify-center gap-1.5 px-5 text-[13px] font-semibold ${payments ? "bg-ink text-white" : "text-muted"}`}
      >
        Payments
        {overdueCount > 0 && <span className={`font-mono text-[10.5px] ${payments ? "text-white" : "text-brand"}`}>{overdueCount}</span>}
      </Link>
    </div>
  );
  if (payments)
    return (
      <Page>
        <PageHeader title="BILLING" right={tabs} />
        <PaymentsView i={i} />
      </Page>
    );
  const data = await withAuth(async (tx) => {
    const rows = await venueWeeks(tx);
    const s = await companySettings(tx);
    const sel = rows.find((r) => r.key === k) ?? rows.find((r) => r.state === "review" || r.state === "reconcile" || r.state === "draft") ?? rows[0];
    let panel = null;
    if (sel) {
      const [v] = await tx.select().from(venues).where(eq(venues.id, sel.venueId));
      const invId = sel.invoice?.id ?? (sel.mode === "prepaid_weekly" ? sel.budgetInvoice?.id : null) ?? null;
      let lines: { description: string; qty: string | number; amount: string; kind: string }[];
      let warn: string[] = [];
      if (invId) {
        lines = await tx.select().from(invoiceLinesT).where(eq(invoiceLinesT.invoiceId, invId)).orderBy(invoiceLinesT.position);
      } else if (sel.mode === "prepaid_weekly" && sel.state === "issue_budget") {
        lines = [{ description: `Weekly KOL budget · ${periodLabel(sel.start, sel.end)}`, qty: 1, amount: v.weeklyBudget ?? "0", kind: "budget" }];
      } else {
        const r = await computeLines(tx, sel.venueId, sel.start, sel.end);
        lines = r.lines;
        if (r.disputed.length) warn.push(`${r.disputed.length} disputed (${r.disputed.map((d) => d.nickname).join(", ")}) — decide first.`);
        if (r.unmarked.length) warn.push(`${r.unmarked.length} confirmed booking${r.unmarked.length > 1 ? "s" : ""} never checked in (${r.unmarked.map((d) => d.nickname).join(", ")}) — not charged.`);
      }
      const subtotal = lines.reduce((a, l) => a + toSatang(l.amount), 0) / 100;
      const t = invoiceTotals(subtotal, { venueWithholds: v.withholdsWht, vatRegistered: !!s?.vatRegistered, vatRate: Number(s?.vatRate ?? 0.07), whtRate: DEFAULT_WHT_RATE });
      const vm = venueMissing(v);
      if (vm.length) warn.push(`${v.name} needs a ${vm.join(", ")} before issuing.`);
      const cm = companyMissing(s);
      if (cm.length) warn = [`Company settings incomplete (${cm.join(", ")}) — documents can't be issued.`, ...warn];
      const today = bkkToday();
      panel = {
        v,
        lines,
        t,
        warn,
        canIssue: !cm.length && !vm.length,
        nextNumber: await peekNumber(tx, "INV", Number(today.slice(0, 4))),
        today,
        due: addDays(today, v.termsDays),
        invoice: sel.invoice,
        budget: sel.budgetInvoice,
      };
    }
    return { rows, s, sel, panel };
  });
  const { rows, s, sel, panel } = data;
  const modeLabel = (m: string) => (m === "after_week" ? "after the week" : m === "per_night" ? "per night" : "prepaid weekly budget");
  return (
    <Page>
      <PageHeader
        title="BILLING"
        sub="Venue charged the sum of venue prices on Attended bookings. No fee on top, no-shows never charged."
        right={
          <div className="flex items-center gap-3">
            <CompanyChip s={s ?? {}} />
            {tabs}
          </div>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="overflow-x-auto border border-line bg-white">
          <div className="min-w-[640px]">
            <div className="grid gap-2 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
              <span>VENUE · TERMS</span>
              <span>WEEK</span>
              <span className="text-right">KOL</span>
              <span className="text-right">F&amp;F</span>
              <span className="text-right">AMOUNT</span>
              <span className="text-right">UNSPENT</span>
              <span />
            </div>
            {rows.map((r) => {
              const c = stateChip(r);
              const on = sel?.key === r.key;
              return (
                <Link
                  key={r.key}
                  href={`/admin/money/billing?k=${encodeURIComponent(r.key)}`}
                  scroll={false}
                  className="grid items-center gap-2 border-b border-hair px-4 py-[9px] text-[13px] hover:bg-paper"
                  style={{ gridTemplateColumns: COLS, background: on ? "#FBEDEE" : undefined }}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="display truncate text-[18px] uppercase">{r.venue}</span>
                    <span className="truncate text-[11px] text-muted">
                      {r.terms}
                      {r.disputed ? <span className="font-semibold text-warn-ink"> · {r.disputed} disputed</span> : null}
                    </span>
                  </span>
                  <span className={`${MONO} text-[12px]`}>{r.label}</span>
                  <span className={`${MONO} text-right text-[12px]`}>{r.kol}</span>
                  <span className={`${MONO} text-right text-[12px]`}>{r.ff}</span>
                  <span className="text-right font-mono text-[13px] font-semibold">{baht(r.amount)}</span>
                  {r.credit ? (
                    <span className="flex flex-col items-end gap-0.5">
                      <span className="font-mono text-[12px] font-semibold">{baht(r.credit.amount)}</span>
                      <Pill bg={creditChip(r.credit).bg} fg={creditChip(r.credit).fg} className="text-[9.5px]">
                        {creditChip(r.credit).t}
                      </Pill>
                    </span>
                  ) : (
                    <span className={`${MONO} text-right text-[12px] text-muted`}>{r.unspent ?? "—"}</span>
                  )}
                  <Pill bg={c.bg} fg={c.fg} className="py-1.5 text-center text-[11px]">
                    {c.t}
                  </Pill>
                </Link>
              );
            })}
            {!rows.length && <div className="p-4 text-[13px] text-muted">No venue bookings in the last six weeks.</div>}
          </div>
        </div>

        {sel && panel && (
          <div className="flex flex-col border-2 border-ink bg-white">
            <div className="border-b border-line p-4">
              <div className="label" style={{ fontSize: 11 }}>
                {panel.invoice && panel.invoice.status !== "draft"
                  ? `${panel.invoice.number} · ${panel.invoice.status.replace("_", " ").toUpperCase()}`
                  : sel.mode === "prepaid_weekly" && panel.budget && panel.budget.status !== "draft"
                    ? `BUDGET ${panel.budget.number} · ${panel.budget.status.replace("_", " ").toUpperCase()}`
                    : "DRAFT · NUMBER ASSIGNED ON ISSUE"}
              </div>
              <div className="display text-[30px] uppercase leading-tight">
                {sel.venue} · {sel.label}
              </div>
              <div className="text-[12px] text-muted">
                {s?.vatRegistered ? "ใบแจ้งหนี้ / Invoice (VAT)" : "ใบแจ้งหนี้ / Invoice"} · {modeLabel(sel.mode)} · {panel.v.termsDays} days
                {panel.v.withholdsWht ? " · withholds 3%" : ""}
              </div>
            </div>
            {panel.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_40px_90px] gap-2 border-b border-hair px-4 py-2 text-[12px]">
                <span>{l.description}</span>
                <span className={`${MONO} text-right text-[12px]`}>{Number(l.qty)}</span>
                <span className="text-right font-mono text-[12px] font-semibold">{baht(l.amount)}</span>
              </div>
            ))}
            {!panel.lines.length && <div className="border-b border-hair px-4 py-3 text-[12px] text-muted">Nothing billable yet.</div>}
            <div className="flex flex-col gap-1.5 px-4 py-3 text-[13px]">
              <Row l="Subtotal" v={`฿${amount(panel.t.subtotal)}`} />
              <Row l="VAT" v={s?.vatRegistered ? `฿${amount(panel.t.vat)}` : "not registered"} muted={!s?.vatRegistered} />
              <Row l="Total" v={`฿${amount(panel.t.total)}`} />
              {panel.v.withholdsWht && <Row l="Venue withholds 3%" v={`− ฿${amount(panel.t.wht)}`} />}
              <div className="flex justify-between border-t border-ink pt-2">
                <span className="font-bold">Expected payment</span>
                <span className="display text-[24px]">฿{amount(panel.t.netExpected)}</span>
              </div>
              {sel.credit ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted">Unspent this week</span>
                  <span className="flex items-center gap-2">
                    <Pill bg={creditChip(sel.credit).bg} fg={creditChip(sel.credit).fg}>
                      {creditChip(sel.credit).t}
                    </Pill>
                    <span className="font-mono text-[13px] font-semibold">฿{amount(sel.credit.amount)}</span>
                  </span>
                </div>
              ) : (
                sel.unspent && sel.mode === "prepaid_weekly" && <Row l="Unspent this week" v={sel.unspent} />
              )}
              <div className="flex justify-between">
                <span className="text-muted">Invoice date · due</span>
                <span className={`${MONO} text-[12px]`}>
                  {panel.invoice?.status && panel.invoice.status !== "draft"
                    ? "issued"
                    : `${fmtNight(panel.today, "en", { dow: false }).toUpperCase()} · ${fmtNight(panel.due, "en", { dow: false }).toUpperCase()}`}
                </span>
              </div>
              {panel.budget?.notes && <div className="bg-paper px-3 py-2 text-[12px] text-muted">{panel.budget.notes}</div>}
            </div>
            {panel.warn.map((w) => (
              <div key={w} className="mx-4 mb-2 bg-warn-soft px-3 py-2 text-[12px] text-warn-ink">
                {w}
              </div>
            ))}
            <BillingActions
              state={sel.state}
              mode={sel.mode}
              venueId={sel.venueId}
              start={sel.start}
              end={sel.end}
              invoiceId={sel.invoice?.id ?? null}
              invoiceStatus={sel.invoice?.status ?? null}
              budgetInvoiceId={sel.budgetInvoice?.id ?? null}
              budgetStatus={sel.budgetInvoice?.status ?? null}
              nextNumber={panel.nextNumber}
              canIssue={panel.canIssue}
            />
          </div>
        )}
      </div>
    </Page>
  );
}

function Row({ l, v, muted }: { l: string; v: string; muted?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{l}</span>
      <span className={`font-mono text-[13px] ${muted ? "font-medium text-faint" : "font-semibold"}`}>{v}</span>
    </div>
  );
}
