import "server-only";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { expenses, payments, people, whtCertificates } from "@/db/schema";
import type { Tx } from "@/db";
import { decrypt } from "@/server/crypto";
import { fromSatang, toSatang } from "@/lib/money";
import { filingDue } from "@/lib/tax";
import { addDays, bkkToday, monthOf, type ISODate } from "@/lib/time";

/**
 * Monthly WHT filing lists (ภ.ง.ด.3 / ภ.ง.ด.53), P&L / cash figures and CSV
 * helpers. Reads take the caller's transaction (withAuth → founder under RLS).
 * OWNED BY THE MONEY BUILD.
 */

/* ───────────── CSV ───────────── */

export function toCsv(rows: (string | number | null | undefined | boolean)[][]): string {
  const cell = (v: string | number | null | undefined | boolean) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    // keep spreadsheets from evaluating cells as formulas
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function csvResponse(filename: string, rows: (string | number | null | undefined | boolean)[][]) {
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.\-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}

/* ───────────── WHT filing ───────────── */

export type FilingLine = {
  id: string;
  lineNo: number;
  number: string;
  form: "pnd3" | "pnd53";
  personId: string;
  nickname: string;
  legalName: string;
  taxId: string;
  address: string;
  paidAt: ISODate;
  amountPaid: string;
  tax: string;
  incomeLine: number;
};

/** One month's certificates, in filing order. Payee details come from the snapshot taken at issue. */
export async function filingList(tx: Tx, month: ISODate) {
  const m = monthOf(month);
  const rows = await tx
    .select({ c: whtCertificates, paidAt: payments.paidAt, nickname: people.nickname })
    .from(whtCertificates)
    .innerJoin(payments, eq(payments.id, whtCertificates.paymentId))
    .innerJoin(people, eq(people.id, whtCertificates.personId))
    .where(eq(whtCertificates.filingMonth, m.start))
    .orderBy(asc(whtCertificates.form), asc(whtCertificates.lineNo));
  const lines: FilingLine[] = rows.map((r) => {
    let snap: { legalName?: string; taxId?: string; address?: string } = {};
    try {
      snap = JSON.parse(decrypt(r.c.payeeSnapshotEnc) ?? "{}");
    } catch {
      snap = {};
    }
    return {
      id: r.c.id,
      lineNo: r.c.lineNo,
      number: r.c.number,
      form: r.c.form,
      personId: r.c.personId,
      nickname: r.nickname,
      legalName: snap.legalName ?? "",
      taxId: snap.taxId ?? "",
      address: snap.address ?? "",
      paidAt: r.paidAt,
      amountPaid: r.c.amountPaid,
      tax: r.c.tax,
      incomeLine: r.c.incomeLine,
    };
  });
  const sum = (f: "pnd3" | "pnd53", k: "amountPaid" | "tax") => fromSatang(lines.filter((l) => l.form === f).reduce((s, l) => s + toSatang(l[k]), 0));
  const nums = lines.map((l) => l.number).sort();
  return {
    month: m.start,
    due: filingDue(m.start),
    dueOnline: filingDue(m.start, true),
    lines,
    totals: {
      pnd3: { lines: lines.filter((l) => l.form === "pnd3").length, income: sum("pnd3", "amountPaid"), tax: sum("pnd3", "tax") },
      pnd53: { lines: lines.filter((l) => l.form === "pnd53").length, income: sum("pnd53", "amountPaid"), tax: sum("pnd53", "tax") },
    },
    range: nums.length ? `${nums[0]} – ${nums[nums.length - 1]}` : "—",
  };
}

/* ───────────── P&L and cash ───────────── */

export type PnlMonth = {
  month: ISODate; // first of month
  billings: number; // satang — venue prices on attended bookings
  netPay: number;
  revenue: number;
  expenses: Record<string, number>;
  expenseTotal: number;
  profit: number;
  // cash
  receiptsGross: number; // cash received + venue WHT deducted
  venueWht: number;
  cashIn: number;
  kolPaid: number; // net transferred
  venueRefunds: number; // unspent prepaid budget paid back to venues
  whtRemitted: number; // last month's KOL WHT, remitted by the 7th / 15th
  expensePaid: number;
  netCash: number;
};

/** Monthly P&L (accrual, by night) and cash view for a calendar year. No fixed months: whatever has data. */
export async function pnlYear(tx: Tx, year: number, opts: { vatRegistered: boolean }) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const prevDec = `${year - 1}-12-01`;
  const q = <T extends Record<string, unknown>>(s: ReturnType<typeof sql>) => tx.execute<T>(s);
  const book = await q<{ m: string; billings: string; net_pay: string }>(sql`
    select to_char(date_trunc('month', night), 'YYYY-MM-DD') as m, coalesce(sum(venue_price),0) as billings, coalesce(sum(net_pay),0) as net_pay
    from bookings where status = 'attended' and night between ${start} and ${end} group by 1`);
  const exp = await tx
    .select({
      m: sql<string>`to_char(date_trunc('month', ${expenses.datePaid}), 'YYYY-MM-DD')`,
      category: expenses.category,
      amount: sql<string>`sum(${expenses.amount})`,
      // when VAT-registered, a claimable tax invoice's VAT is not a cost
      net: sql<string>`sum(case when ${expenses.vatIncluded} and ${expenses.taxInvoice} then round(${expenses.amount} / 1.07, 2) else ${expenses.amount} end)`,
    })
    .from(expenses)
    .where(and(isNull(expenses.deletedAt), gte(expenses.datePaid, start), lte(expenses.datePaid, end)))
    .groupBy(sql`1`, expenses.category);
  const rc = await q<{ m: string; amount: string; wht: string }>(sql`
    select to_char(date_trunc('month', r.date), 'YYYY-MM-DD') as m, coalesce(sum(r.amount),0) as amount, coalesce(sum(r.wht_deducted),0) as wht
    from receipts r where r.voided_at is null and r.date between ${start} and ${end} group by 1`);
  const pay = await q<{ m: string; amount: string }>(sql`
    select to_char(date_trunc('month', paid_at), 'YYYY-MM-DD') as m, coalesce(sum(amount),0) as amount
    from payments where paid_at between ${start} and ${end} group by 1`);
  const refunds = await q<{ m: string; amount: string }>(sql`
    select to_char(date_trunc('month', refunded_at), 'YYYY-MM-DD') as m, coalesce(sum(amount),0) as amount
    from venue_credits where status = 'refunded' and refunded_at between ${start} and ${end} group by 1`);
  const wht = await q<{ m: string; tax: string }>(sql`
    select to_char(filing_month, 'YYYY-MM-DD') as m, coalesce(sum(tax),0) as tax
    from wht_certificates where filing_month between ${prevDec} and ${end} group by 1`);

  const today = bkkToday();
  const months = new Map<string, PnlMonth>();
  const get = (m: string): PnlMonth => {
    let x = months.get(m);
    if (!x) {
      x = { month: m, billings: 0, netPay: 0, revenue: 0, expenses: {}, expenseTotal: 0, profit: 0, receiptsGross: 0, venueWht: 0, cashIn: 0, kolPaid: 0, venueRefunds: 0, whtRemitted: 0, expensePaid: 0, netCash: 0 };
      months.set(m, x);
    }
    return x;
  };
  for (const r of book) {
    const x = get(r.m);
    x.billings += toSatang(r.billings);
    x.netPay += toSatang(r.net_pay);
  }
  for (const r of exp) {
    const x = get(r.m);
    const v = toSatang(opts.vatRegistered ? r.net : r.amount);
    x.expenses[r.category] = (x.expenses[r.category] ?? 0) + v;
    x.expenseTotal += v;
    x.expensePaid += toSatang(r.amount);
  }
  for (const r of rc) {
    const x = get(r.m);
    x.cashIn += toSatang(r.amount);
    x.venueWht += toSatang(r.wht);
    x.receiptsGross += toSatang(r.amount) + toSatang(r.wht);
  }
  for (const r of pay) get(r.m).kolPaid += toSatang(r.amount);
  for (const r of refunds) get(r.m).venueRefunds += toSatang(r.amount);
  for (const r of wht) {
    // filed (and paid) the month after: 7th, or 15th online
    const paidMonth = monthOf(addDays(monthOf(r.m).end, 1)).start;
    if (paidMonth < start || paidMonth > end) continue;
    if (filingDue(r.m) > today) continue; // not remitted yet
    get(paidMonth).whtRemitted += toSatang(r.tax);
  }
  const list = [...months.values()].filter((m) => m.month >= start && m.month <= end).sort((a, b) => a.month.localeCompare(b.month));
  for (const x of list) {
    x.revenue = x.billings - x.netPay;
    x.profit = x.revenue - x.expenseTotal;
    x.netCash = x.cashIn - x.venueRefunds - x.kolPaid - x.whtRemitted - x.expensePaid;
  }
  return list;
}

/** Cash gap: what's owed to KOLs now vs what venues still owe us. */
export async function cashGap(tx: Tx) {
  const [r] = await tx.execute<{ payouts: string; receivable: string }>(sql`
    select
      (select coalesce(sum(p.net - coalesce((select sum(x.amount) from payments x where x.payout_id = p.id), 0)), 0)
         from payouts p where p.status in ('due','blocked','on_hold','part_paid') and p.gross > 0) as payouts,
      (select coalesce(sum(i.net_expected - coalesce((select sum(r.amount) from receipts r where r.invoice_id = i.id and r.voided_at is null), 0)), 0)
         from invoices i where i.status in ('issued','part_paid')) as receivable`);
  return { payouts: r?.payouts ?? "0", receivable: r?.receivable ?? "0" };
}


export type PnlRow = { label: string; values: number[]; ytd: number; level: 0 | 1 | 2; indent?: boolean };

/** Table rows for the P&L (accrual) or cash view; values in satang, one per month. */
export function pnlRows(list: PnlMonth[], view: "pl" | "cash"): PnlRow[] {
  const row = (label: string, f: (m: PnlMonth) => number, level: 0 | 1 | 2 = 0, indent = false): PnlRow => {
    const values = list.map(f);
    return { label, values, ytd: values.reduce((a, b) => a + b, 0), level, indent };
  };
  if (view === "cash")
    return [
      row("Venue receipts", (m) => m.receiptsGross),
      row("− Venue WHT 3% withheld", (m) => m.venueWht),
      row("Cash in", (m) => m.cashIn, 1),
      row("− Venue refunds", (m) => m.venueRefunds),
      row("− KOL payments (net of WHT)", (m) => m.kolPaid),
      row("− WHT paid to Revenue Dept", (m) => m.whtRemitted),
      row("− Expenses", (m) => m.expensePaid),
      row("Net cash", (m) => m.netCash, 2),
    ];
  const cats = [...new Set(list.flatMap((m) => Object.keys(m.expenses)))].sort(
    (a, b) => list.reduce((s, m) => s + (m.expenses[b] ?? 0), 0) - list.reduce((s, m) => s + (m.expenses[a] ?? 0), 0),
  );
  return [
    row("Venue billings (attended)", (m) => m.billings),
    row("− Net pay to KOLs", (m) => m.netPay),
    row("Revenue (margin)", (m) => m.revenue, 1),
    ...cats.map((c) => row(c, (m) => m.expenses[c] ?? 0, 0, true)),
    row("Total expenses", (m) => m.expenseTotal, 1),
    row("Net profit", (m) => m.profit, 2),
  ];
}
