import type { Metadata } from "next";
import Link from "next/link";
import { accessLog } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { MonthNav, MONO, Tile, Tiles } from "@/components/money/bits";
import { requireUser, withAuth } from "@/server/auth";
import { filingList } from "@/server/domain/tax-filing";
import { moneyRules } from "@/server/domain/payouts";
import { baht, toSatang, fromSatang } from "@/lib/money";
import { fmtTaxId, formLabel } from "@/lib/tax";
import { bkkToday, fmtDocDateBE, fmtNight, monthLabel } from "@/lib/time";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Tax" };

const COLS = "52px minmax(0,1.3fr) 150px minmax(0,1.6fr) 96px 96px 86px 96px";

/** F11 — monthly ภ.ง.ด.3 / ภ.ง.ด.53 lists from the 50 ทวิ issued (payee snapshot at issue). */
export default async function TaxPage({ searchParams }: { searchParams: Promise<{ month?: string; form?: string }> }) {
  const u = await requireUser({ roles: ["founder"] });
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : bkkToday().slice(0, 7);
  const form = sp.form === "pnd53" ? "pnd53" : "pnd3";
  const { f, incomeLine } = await withAuth(async (tx) => {
    const f = await filingList(tx, `${month}-01`);
    if (f.lines.length) await tx.insert(accessLog).values({ userId: u.id, kind: "view_payee", detail: `tax list ${month} (${f.lines.length} payees)` });
    return { f, incomeLine: (await moneyRules(tx)).incomeLine };
  });
  const [y, m] = month.split("-").map(Number);
  const lines = f.lines.filter((l) => l.form === form);
  const tot = f.totals[form];
  const href = (mm: string, ff = form) => `/admin/money/tax?month=${mm}&form=${ff}`;
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="display text-[56px] leading-none">
            TAX · {monthLabel(m, "th")} {y + 543}
          </div>
          <div className="text-[14px] text-muted">Form decided by payee type only — individuals ภ.ง.ด.3, companies ภ.ง.ด.53</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthNav month={month} href={(mm) => href(mm)} label={`${monthLabel(m)} ${y}`.toUpperCase()} />
          <a href={`/docs/wht/month/${month}?form=${form}`} target="_blank" className={buttonClass("outlineInk")}>
            Print certificates (4 copies)
          </a>
          <a href={`/admin/money/tax/export?month=${month}&form=${form}`} className={`${buttonClass("brand", { display: true })} text-[18px]`}>
            EXPORT FILING LIST
          </a>
        </div>
      </div>
      <Tiles cols={4}>
        <Tile inverse l="FILING DUE" v={fmtNight(f.due, "en", { dow: false }).toUpperCase()} sub={`or ${fmtNight(f.dueOnline, "en", { dow: false })} if filed online`} />
        <Tile l="ภ.ง.ด.3 · LINES" v={f.totals.pnd3.lines} sub={`WHT ${baht(f.totals.pnd3.tax, { decimals: true })}`} />
        <Tile l="ภ.ง.ด.53 · LINES" v={f.totals.pnd53.lines} sub={`WHT ${baht(f.totals.pnd53.tax, { decimals: true })}`} />
        <Tile l="CERTIFICATES ISSUED" v={f.lines.length} sub={f.range} />
      </Tiles>
      <div className="flex border-b-2 border-ink">
        {(["pnd3", "pnd53"] as const).map((x) => (
          <Link key={x} href={href(month, x)} className={`px-[18px] py-2.5 text-[14px] font-semibold ${x === form ? "bg-ink text-white" : ""}`}>
            {formLabel(x)} · {x === "pnd3" ? "Individuals" : "Companies"}
          </Link>
        ))}
      </div>
      <div className="overflow-x-auto border border-line bg-white">
        <div className="min-w-[900px]">
          <div className="grid gap-2.5 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
            <span>LINE</span>
            <span>PAYEE (LEGAL NAME)</span>
            <span>TAX ID</span>
            <span>ADDRESS</span>
            <span>PAID</span>
            <span className="text-right">INCOME</span>
            <span className="text-right">WHT</span>
            <span>CERT NO.</span>
          </div>
          {lines.map((t) => (
            <div key={t.id} className="grid items-center gap-2.5 border-b border-hair px-4 py-2.5 text-[13px]" style={{ gridTemplateColumns: COLS }}>
              <span className="font-mono text-[12px] font-semibold">{t.lineNo}</span>
              <span className="truncate" title={t.nickname}>
                {t.legalName || <span className="text-brand">— missing ({t.nickname})</span>}
              </span>
              <span className={`${MONO} text-[12px]`}>{fmtTaxId(t.taxId)}</span>
              <span className="truncate text-[12px] text-muted">{t.address}</span>
              <span className={`${MONO} text-[12px]`}>{fmtDocDateBE(t.paidAt)}</span>
              <span className={`${MONO} text-right text-[12px]`}>{baht(t.amountPaid)}</span>
              <span className="text-right font-mono text-[12px] font-semibold">{baht(t.tax, { decimals: true })}</span>
              <Link href={`/docs/wht/${t.id}`} target="_blank" className="font-mono text-[12px] font-semibold text-brand">
                {t.number}
              </Link>
            </div>
          ))}
          {!lines.length && <div className="px-4 py-4 text-[13px] text-muted">No {formLabel(form)} lines this month.</div>}
          <div className="grid gap-2.5 bg-paper px-4 py-3 font-mono text-[13px] font-semibold" style={{ gridTemplateColumns: COLS }}>
            <span />
            <span>{tot.lines} LINES</span>
            <span />
            <span />
            <span />
            <span className="text-right">{baht(tot.income)}</span>
            <span className="text-right">{baht(fromSatang(toSatang(tot.tax)), { decimals: true })}</span>
            <span />
          </div>
        </div>
      </div>
      <div className="text-[12px] text-muted">
        Line numbers follow this month&apos;s filing order for the form. Certificate numbers are fixed at issue and never renumbered. Income line {incomeLine}{" "}
        (configurable in <Link href="/admin/settings" className="underline">Settings</Link>). Viewing this list is logged.
      </div>
    </Page>
  );
}
