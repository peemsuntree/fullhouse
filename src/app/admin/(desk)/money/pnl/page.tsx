import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { settings } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { requireUser, withAuth } from "@/server/auth";
import { cashGap, pnlRows, pnlYear } from "@/server/domain/tax-filing";
import { baht, bahtShort, fromSatang } from "@/lib/money";
import { bkkToday, monthLabel } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "P&L and cash" };

/** F13 — monthly P&L (accrual, by night) and cash view, any year, months from the data. */
export default async function PnlPage({ searchParams }: { searchParams: Promise<{ view?: string; year?: string }> }) {
  await requireUser({ roles: ["founder"] });
  const sp = await searchParams;
  const view = sp.view === "cash" ? "cash" : "pl";
  const today = bkkToday();
  const year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : Number(today.slice(0, 4));
  const { list, gap, vat } = await withAuth(async (tx) => {
    const [s] = await tx.select({ vat: settings.vatRegistered }).from(settings).where(eq(settings.id, 1));
    return { list: await pnlYear(tx, year, { vatRegistered: !!s?.vat }), gap: await cashGap(tx), vat: !!s?.vat };
  });
  const rows = pnlRows(list, view);
  const curMonth = today.slice(0, 7) + "-01";
  const heads = list.map((m) => {
    const mm = Number(m.month.slice(5, 7));
    return `${monthLabel(mm).toUpperCase()}${m.month === curMonth ? " (MTD)" : ""}`;
  });
  const cols = `minmax(180px,1.6fr) repeat(${list.length + 1}, minmax(90px,1fr))`;
  const pairs = list.map((m) =>
    view === "pl" ? { l: monthLabel(Number(m.month.slice(5, 7))).toUpperCase(), a: m.revenue, b: m.expenseTotal } : { l: monthLabel(Number(m.month.slice(5, 7))).toUpperCase(), a: m.cashIn, b: m.kolPaid + m.whtRemitted + m.expensePaid },
  );
  const max = Math.max(1, ...pairs.flatMap((p) => [Math.abs(p.a), Math.abs(p.b)]));
  const q = (o: { view?: string; year?: number }) => `/admin/money/pnl?view=${o.view ?? view}&year=${o.year ?? year}`;
  const fmt = (v: number) => (v === 0 ? "—" : baht(fromSatang(v)));
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="display text-[56px] leading-none">P&amp;L AND CASH</div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex items-center border-[1.5px] border-ink bg-white">
            <Link href={q({ year: year - 1 })} className="px-3 py-2.5 font-mono text-[12px] font-semibold">‹</Link>
            <span className="font-mono text-[12px] font-semibold">{year}</span>
            <Link href={q({ year: year + 1 })} className="px-3 py-2.5 font-mono text-[12px] font-semibold">›</Link>
          </div>
          <div className="grid grid-cols-2 border-[1.5px] border-ink">
            <Link href={q({ view: "pl" })} className={cn("flex h-11 items-center px-4 text-[13px] font-semibold", view === "pl" ? "bg-ink text-white" : "bg-white")}>
              P&amp;L (accrual)
            </Link>
            <Link href={q({ view: "cash" })} className={cn("flex h-11 items-center px-4 text-[13px] font-semibold", view === "cash" ? "bg-ink text-white" : "bg-white")}>
              Cash view
            </Link>
          </div>
          <a href={`/admin/money/pnl/export?view=${view}&year=${year}`} className="flex h-11 items-center border-[1.5px] border-ink bg-white px-4 text-[13px] font-semibold">
            Export
          </a>
        </div>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="overflow-x-auto border border-line bg-white">
          <div style={{ minWidth: 180 + 90 * (list.length + 1) }}>
            <div className="grid bg-ink font-mono text-[11px] font-medium text-white" style={{ gridTemplateColumns: cols }}>
              <span className="px-4 py-3">{view === "pl" ? "P&L" : "CASH"} · {year}</span>
              {heads.map((h) => (
                <span key={h} className="px-3 py-3 text-right">
                  {h}
                </span>
              ))}
              <span className="bg-brand px-3 py-3 text-right">YTD</span>
            </div>
            {rows.map((r) => (
              <div
                key={r.label}
                className="grid border-b border-hair"
                style={{ gridTemplateColumns: cols, background: r.level === 2 ? "#FBEDEE" : r.level === 1 ? "#F5F2EF" : "#fff", fontWeight: r.level ? 700 : 400 }}
              >
                <span className="py-2.5 pr-4 text-[13px]" style={{ paddingLeft: r.indent ? 28 : 16 }}>
                  {r.label}
                </span>
                {[...r.values, r.ytd].map((v, i) => (
                  <span key={i} className="px-3 py-2.5 text-right font-mono text-[12px]" style={{ fontWeight: "inherit", color: r.level ? "#141111" : v < 0 ? "#D6121F" : "#6B6360" }}>
                    {fmt(v)}
                  </span>
                ))}
              </div>
            ))}
            {!list.length && <div className="p-4 text-[13px] text-muted">No figures for {year}.</div>}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2.5 border border-line bg-white p-4">
            <span className="display text-[22px]">{view === "pl" ? "REVENUE VS EXPENSES" : "CASH IN VS OUT"}</span>
            <div className="flex h-[180px] items-end gap-3">
              {pairs.map((p) => (
                <div key={p.l} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className={cn("font-mono text-[10.5px] font-semibold", p.a - p.b < 0 && "text-brand")}>{bahtShort(fromSatang(p.a - p.b))}</span>
                  <div className="flex h-full w-full items-end gap-[3px]">
                    <div className="flex-1 bg-ink" style={{ height: `${(Math.max(0, p.a) / max) * 100}%` }} title={baht(fromSatang(p.a))} />
                    <div className="flex-1 bg-brand" style={{ height: `${(Math.max(0, p.b) / max) * 100}%` }} title={baht(fromSatang(p.b))} />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-muted">{p.l}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-4 font-mono text-[10.5px] text-muted">
              <span>
                <span className="mr-1 inline-block h-2 w-2 bg-ink" />
                {view === "pl" ? "REVENUE" : "CASH IN"}
              </span>
              <span>
                <span className="mr-1 inline-block h-2 w-2 bg-brand" />
                {view === "pl" ? "EXPENSES" : "CASH OUT"}
              </span>
              <span>NUMBER = NET</span>
            </div>
          </div>
          <div className="border border-line bg-white p-4 text-[13px] leading-relaxed text-body2">
            <b>Revenue</b> = venue price − net pay on Attended bookings, by night.
            <br />
            <b>Cash</b> = venue receipts after venue WHT − KOL payments − WHT remitted − expenses.
            <br />
            {vat ? "VAT on claimable tax invoices is left out of expenses." : "Expenses count in full while not VAT-registered."}
          </div>
          <div className="bg-warn-soft px-4 py-3.5 text-[13px] leading-normal text-warn-ink">
            <b>Cash gap:</b> KOLs are paid the morning after; venues pay on their terms. Open KOL payouts {baht(gap.payouts)} vs venue money still expected{" "}
            {baht(gap.receivable)} (open invoices, after WHT).
          </div>
        </div>
      </div>
    </Page>
  );
}
