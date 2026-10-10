import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

/**
 * CSV datasets for the accountant (and founders). No sensitive fields: no ID,
 * tax ID, bank account, address or phone of people. Run by the route after a
 * founder / accountant role check.
 */
export const DATASETS: Record<string, { label: string; hint: string; query: (from: string, to: string) => ReturnType<typeof sql> }> = {
  people: {
    label: "People",
    hint: "Roster without ID, tax or bank details",
    query: () => sql`select p.id, p.nickname, p.ig_handle, array_to_string(p.lists, '|') as lists, p.type, p.subtype, p.followers, p.status,
      p.default_offer, p.default_fee_tier, p.verified_20, p.onboarding_status, y.payee_type, p.created_at
      from people p left join payees y on y.person_id = p.id where p.deleted_at is null and p.merged_into_id is null order by p.nickname`,
  },
  venues: {
    label: "Venues",
    hint: "Legal details, billing mode, terms, budget",
    query: () => sql`select id, name, legal_name, legal_name_th, tax_id, branch, address, stage, billing_mode, terms_days, weekly_budget,
      unspent_policy, withholds_wht, contract_start, contract_end from venues where deleted_at is null order by name`,
  },
  bookings: {
    label: "Bookings",
    hint: "Every booking in the period with status, venue price and net pay",
    query: (from, to) => sql`select b.id, b.night, v.name as venue, p.nickname, b.status, b.pax, b.venue_price, b.net_pay,
      (coalesce(b.venue_price,0) - coalesce(b.net_pay,0)) as margin, b.late, b.left_early, b.arrival_at, b.exit_at
      from bookings b join venues v on v.id = b.venue_id join people p on p.id = b.person_id
      where b.night between ${from} and ${to} order by b.night, v.name, p.nickname`,
  },
  invoices: {
    label: "Invoices",
    hint: "Number, venue, period, totals, WHT, status",
    query: (from, to) => sql`select i.number, v.name as venue, i.period_start, i.period_end, i.issue_date, i.due_date, i.subtotal, i.vat, i.total,
      i.wht, i.net_expected, i.status, i.void_reason from invoices i join venues v on v.id = i.venue_id
      where i.status <> 'draft' and coalesce(i.issue_date, i.period_end) between ${from} and ${to} order by i.number`,
  },
  invoice_lines: {
    label: "Invoice lines",
    hint: "Lines of issued invoices",
    query: (from, to) => sql`select i.number, l.position, l.description, l.qty, l.unit_price, l.amount, l.kind
      from invoice_lines l join invoices i on i.id = l.invoice_id
      where i.status <> 'draft' and coalesce(i.issue_date, i.period_end) between ${from} and ${to} order by i.number, l.position`,
  },
  receipts: {
    label: "Receipts",
    hint: "Money received, venue WHT deducted",
    query: (from, to) => sql`select r.number, r.date, i.number as invoice, v.name as venue, r.amount, r.wht_deducted, r.method, r.reference, r.voided_at
      from receipts r join invoices i on i.id = r.invoice_id join venues v on v.id = i.venue_id
      where r.date between ${from} and ${to} order by r.number`,
  },
  venue_wht_certs: {
    label: "Venue WHT certificates",
    hint: "50 ทวิ owed to Full House by venues",
    query: (from, to) => sql`select i.number as invoice, v.name as venue, c.amount, c.received_at, (c.file_id is not null) as has_file
      from venue_wht_certs c join invoices i on i.id = c.invoice_id join venues v on v.id = c.venue_id
      where coalesce(i.issue_date, i.period_end) between ${from} and ${to} order by i.number`,
  },
  payouts: {
    label: "Payouts",
    hint: "One per KOL per night (+ adjustments)",
    query: (from, to) => sql`select o.id, o.night, p.nickname, o.kind, o.gross, o.wht, o.net, o.pay_by, o.status, o.block_reason, o.hold_reason, o.note
      from payouts o join people p on p.id = o.person_id where o.night between ${from} and ${to} order by o.night, p.nickname`,
  },
  payments: {
    label: "Payments",
    hint: "Transfers to KOLs with gross / WHT / amount",
    query: (from, to) => sql`select x.paid_at, p.nickname, o.night, x.gross, x.wht, x.amount, x.transfer_ref
      from payments x join payouts o on o.id = x.payout_id join people p on p.id = o.person_id
      where x.paid_at between ${from} and ${to} order by x.paid_at, p.nickname`,
  },
  certificates: {
    label: "50 ทวิ certificates",
    hint: "Number, form, filing month, line, amount, tax (payee details: Tax screen)",
    query: (from, to) => sql`select c.number, c.form, c.filing_month, c.line_no, p.nickname, x.paid_at, c.amount_paid, c.tax, c.income_line
      from wht_certificates c join payments x on x.id = c.payment_id join people p on p.id = c.person_id
      where x.paid_at between ${from} and ${to} order by c.year_be, c.seq`,
  },
  expenses: {
    label: "Expenses",
    hint: "12 categories, tax invoice, WHT",
    query: (from, to) => sql`select date_paid, category, description, vendor, amount, vat_included, tax_invoice, wht_withheld, (receipt_file_id is not null) as has_receipt
      from expenses where deleted_at is null and date_paid between ${from} and ${to} order by date_paid`,
  },
};

export async function runDataset(tx: Tx, key: string, from: string, to: string) {
  const d = DATASETS[key];
  const rows = await tx.execute<Record<string, unknown>>(d.query(from, to));
  const cols = rows.columns?.map((c) => c.name) ?? (rows[0] ? Object.keys(rows[0]) : []);
  const fmt = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v));
  return [cols, ...rows.map((r) => cols.map((c) => fmt(r[c])))];
}
