import type { Metadata } from "next";
import { and, desc, gte, isNull, lte } from "drizzle-orm";
import { expenses, settings, EXPENSE_CATEGORIES } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { MonthNav, MONO } from "@/components/money/bits";
import { AddExpense, ExpenseReceipt } from "@/components/money/expense-form";
import { requireUser, withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { baht, toSatang, fromSatang } from "@/lib/money";
import { bkkToday, fmtNight, monthLabel, monthOf } from "@/lib/time";

export const metadata: Metadata = { title: "Expenses" };

const COLS = "70px 120px minmax(0,1.5fr) minmax(0,1fr) 90px 64px 64px 84px";

/** F12 — expenses by category; counted in full while not VAT-registered. */
export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireUser({ roles: ["founder"] });
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : bkkToday().slice(0, 7);
  const m = monthOf(`${month}-01`);
  const { rows, vat } = await withAuth(async (tx) => {
    const rows = await tx
      .select()
      .from(expenses)
      .where(and(isNull(expenses.deletedAt), gte(expenses.datePaid, m.start), lte(expenses.datePaid, m.end)))
      .orderBy(desc(expenses.datePaid), desc(expenses.createdAt));
    const [s] = await tx.select({ vat: settings.vatRegistered }).from(settings);
    return { rows, vat: !!s?.vat };
  });
  const total = rows.reduce((a, r) => a + toSatang(r.amount), 0);
  const byCat = EXPENSE_CATEGORIES.map((c) => ({ c, v: rows.filter((r) => r.category === c).reduce((a, r) => a + toSatang(r.amount), 0) }));
  const extra = [...new Set(rows.map((r) => r.category))].filter((c) => !(EXPENSE_CATEGORIES as readonly string[]).includes(c));
  for (const c of extra) byCat.push({ c: c as (typeof EXPENSE_CATEGORIES)[number], v: rows.filter((r) => r.category === c).reduce((a, r) => a + toSatang(r.amount), 0) });
  const max = Math.max(1, ...byCat.map((x) => x.v));
  const [y, mm] = month.split("-").map(Number);
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="display text-[56px] leading-none">EXPENSES</div>
          <div className="font-mono text-[12px] font-medium text-muted">
            {monthLabel(mm).toUpperCase()} {y} · {baht(fromSatang(total))} ·{" "}
            {vat ? "VAT ON CLAIMABLE TAX INVOICES EXCLUDED IN P&L" : "COUNTED IN FULL WHILE NOT VAT-REGISTERED"}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MonthNav month={month} href={(x) => `/admin/money/expenses?month=${x}`} label={`${monthLabel(mm)} ${y}`.toUpperCase()} />
          <AddExpense categories={EXPENSE_CATEGORIES} today={bkkToday()} />
        </div>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="flex flex-col gap-2.5 border border-line bg-white p-4">
          <span className="display text-[22px]">BY CATEGORY</span>
          {byCat.map((x) => (
            <div key={x.c} className="grid items-center gap-2 text-[12px]" style={{ gridTemplateColumns: "130px minmax(0,1fr) 70px" }}>
              <span>{x.c}</span>
              <div className="h-2.5 bg-hair">
                <div className="h-2.5" style={{ width: `${(x.v / max) * 100}%`, background: x.v === max && x.v > 0 ? "#D6121F" : "#141111" }} />
              </div>
              <span className="text-right font-mono text-[11px] font-semibold">{baht(fromSatang(x.v))}</span>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto border border-line bg-white">
          <div className="min-w-[760px]">
            <div className="grid gap-2.5 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
              <span>PAID</span>
              <span>CATEGORY</span>
              <span>DESCRIPTION</span>
              <span>VENDOR</span>
              <span className="text-right">AMOUNT</span>
              <span>TAX INV.</span>
              <span>WHT</span>
              <span>RECEIPT</span>
            </div>
            {rows.map((e) => (
              <div key={e.id} className="grid items-center gap-2.5 border-b border-hair px-4 py-2.5 text-[13px]" style={{ gridTemplateColumns: COLS }}>
                <span className={`${MONO} text-[12px]`}>{fmtNight(e.datePaid, "en", { dow: false }).toUpperCase()}</span>
                <span className="text-[12px]">{e.category}</span>
                <span className="truncate">{e.description}</span>
                <span className="truncate text-muted">{e.vendor ?? "—"}</span>
                <span className="text-right font-mono text-[12px] font-semibold">{baht(e.amount)}</span>
                <span className="text-[12px] text-muted">{e.taxInvoice ? "Yes" : "No"}</span>
                <span className="text-[12px] text-muted">{toSatang(e.whtWithheld) ? baht(e.whtWithheld) : "—"}</span>
                <ExpenseReceipt id={e.id} href={e.receiptFileId ? fileUrl(e.receiptFileId) : null} />
              </div>
            ))}
            {!rows.length && <div className="p-4 text-[13px] text-muted">No expenses logged this month.</div>}
          </div>
        </div>
      </div>
    </Page>
  );
}
