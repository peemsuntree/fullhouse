import type { Metadata } from "next";
import { Page } from "@/components/shell/app-shell";
import { DATASETS } from "@/components/money/exports";
import { requireUser } from "@/server/auth";
import { bkkToday } from "@/lib/time";

export const metadata: Metadata = { title: "Exports" };

/** CSV export of every list — where the accountant lands. */
export default async function ExportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const u = await requireUser({ roles: ["founder", "accountant"] });
  const sp = await searchParams;
  const today = bkkToday();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? sp.from! : `${today.slice(0, 4)}-01-01`;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? sp.to! : today;
  const qs = `from=${from}&to=${to}`;
  const year = today.slice(0, 4);
  const input = "h-10 border-[1.5px] border-edge bg-white px-2.5 text-[13px]";
  return (
    <Page>
      <div>
        <div className="label" style={{ fontSize: 12 }}>
          {u.role === "accountant" ? "ACCOUNTANT · READ-ONLY" : "FOR THE ACCOUNTANT"}
        </div>
        <div className="display text-[56px] leading-none">EXPORTS</div>
        <div className="text-[14px] text-muted">CSV (UTF-8, opens in Excel / Google Sheets) of every list. Each download is logged. ID, tax and bank details of people are never included.</div>
      </div>
      <form className="flex flex-wrap items-end gap-2" action="/admin/money/exports">
        <label className="flex flex-col gap-1">
          <span className="label">FROM</span>
          <input type="date" name="from" defaultValue={from} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">TO</span>
          <input type="date" name="to" defaultValue={to} className={input} />
        </label>
        <button className="h-10 bg-ink px-4 text-[13px] font-semibold text-white">Set period</button>
      </form>
      <div className="grid gap-px border border-line bg-line md:grid-cols-2 xl:grid-cols-3">
        {Object.entries(DATASETS).map(([k, d]) => (
          <a key={k} href={`/admin/money/exports/${k}?${qs}`} className="flex items-center justify-between gap-3 bg-white p-4 hover:bg-paper">
            <span className="flex flex-col">
              <span className="display text-[22px]">{d.label}</span>
              <span className="text-[12px] text-muted">{d.hint}</span>
            </span>
            <span className="font-mono text-[12px] font-semibold text-brand">CSV ↓</span>
          </a>
        ))}
        <a href={`/admin/money/pnl/export?view=pl&year=${year}`} className="flex items-center justify-between gap-3 bg-white p-4 hover:bg-paper">
          <span className="flex flex-col">
            <span className="display text-[22px]">P&amp;L {year}</span>
            <span className="text-[12px] text-muted">Monthly, accrual (by night)</span>
          </span>
          <span className="font-mono text-[12px] font-semibold text-brand">CSV ↓</span>
        </a>
        <a href={`/admin/money/pnl/export?view=cash&year=${year}`} className="flex items-center justify-between gap-3 bg-white p-4 hover:bg-paper">
          <span className="flex flex-col">
            <span className="display text-[22px]">Cash {year}</span>
            <span className="text-[12px] text-muted">Receipts after WHT − payments − WHT − expenses</span>
          </span>
          <span className="font-mono text-[12px] font-semibold text-brand">CSV ↓</span>
        </a>
      </div>
    </Page>
  );
}
