/**
 * Tax rules — kept in one module so a rule change touches one place.
 *
 * - WHT = gross × rate (3%), rounded to 2 decimals, on EVERY payment to a KOL,
 *   no minimum (threshold 0). Net = gross − WHT.
 * - A part payment carries a pro-rata share of the payout's WHT.
 * - Form: individuals → ภ.ง.ด.3, companies → ภ.ง.ด.53, decided by payee type only.
 * - 50 ทวิ number: Buddhist-era year / 4 digits (2569/0001), fixed at issue.
 * - Monthly filing due the 7th of next month (15th if filed online).
 * - Venue side: when a venue withholds 3%, WHT = subtotal × 3%, expected = total − WHT.
 * - VAT stays off while Full House is not VAT-registered.
 */
import { fromSatang, mulRound, toSatang, type Money } from "./money";
import { addDays, isoDate, type ISODate } from "./time";

export const DEFAULT_WHT_RATE = 0.03;

export type WhtRule = { rate: number; threshold: number };
export const DEFAULT_WHT_RULE: WhtRule = { rate: DEFAULT_WHT_RATE, threshold: 0 };

export function kolWht(gross: Money, rule: WhtRule = DEFAULT_WHT_RULE): { gross: string; wht: string; net: string } {
  const g = toSatang(gross);
  const wht = g / 100 >= rule.threshold ? mulRound(gross, rule.rate) : "0.00";
  return { gross: fromSatang(g), wht, net: fromSatang(g - toSatang(wht)) };
}

/** Pro-rata WHT for a part payment of `paymentGross` out of a payout. */
export function partPaymentWht(payoutGross: Money, payoutWht: Money, paymentGross: Money): string {
  const pg = toSatang(payoutGross);
  if (!pg) return "0.00";
  const share = (toSatang(paymentGross) * toSatang(payoutWht)) / pg;
  return fromSatang(Math.round(share));
}

export type PayeeType = "individual" | "company";
export function whtFormFor(payeeType: PayeeType): "pnd3" | "pnd53" {
  return payeeType === "company" ? "pnd53" : "pnd3";
}
export function formLabel(form: "pnd3" | "pnd53"): string {
  return form === "pnd53" ? "ภ.ง.ด.53" : "ภ.ง.ด.3";
}

export function beYear(ceYear: number): number {
  return ceYear + 543;
}
export function certNumber(yearBe: number, seq: number): string {
  return `${yearBe}/${String(seq).padStart(4, "0")}`;
}
export function docNumber(prefix: "INV" | "RC", year: number, seq: number): string {
  return `${prefix}-${year}-${String(seq).padStart(4, "0")}`;
}

/** Filing for a month (any date in it) is due the 7th of next month, or the 15th online. */
export function filingDue(monthDate: ISODate, online = false): ISODate {
  const [y, m] = monthDate.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return isoDate(ny, nm, online ? 15 : 7);
}

/** Venue invoice totals. Not VAT-registered → vat 0; title ใบแจ้งหนี้, never ใบกำกับภาษี. */
export function invoiceTotals(
  subtotal: Money,
  opts: { venueWithholds: boolean; vatRegistered: boolean; vatRate?: number; whtRate?: number },
) {
  const vat = opts.vatRegistered ? mulRound(subtotal, opts.vatRate ?? 0.07) : "0.00";
  const total = fromSatang(toSatang(subtotal) + toSatang(vat));
  const wht = opts.venueWithholds ? mulRound(subtotal, opts.whtRate ?? DEFAULT_WHT_RATE) : "0.00";
  const netExpected = fromSatang(toSatang(total) - toSatang(wht));
  return { subtotal: fromSatang(toSatang(subtotal)), vat, total, wht, netExpected };
}

export function dueDate(issueDate: ISODate, termsDays: number): ISODate {
  return addDays(issueDate, termsDays);
}

/* ───────────── Thai baht in words ───────────── */

const DIGITS = ["", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const PLACES = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];

function readUnderMillion(n: number): string {
  const s = String(n);
  let out = "";
  const len = s.length;
  for (let i = 0; i < len; i++) {
    const d = Number(s[i]);
    const place = len - i - 1;
    if (d === 0) continue;
    if (place === 1 && d === 1) out += "สิบ";
    else if (place === 1 && d === 2) out += "ยี่สิบ";
    else if (place === 0 && d === 1 && len > 1) out += "เอ็ด";
    else out += DIGITS[d] + PLACES[place];
  }
  return out;
}

function readInt(n: number): string {
  if (n === 0) return "ศูนย์";
  let out = "";
  const millions = Math.floor(n / 1_000_000);
  const rest = n % 1_000_000;
  if (millions) out += readInt(millions) + "ล้าน";
  if (rest) out += readUnderMillion(rest);
  return out;
}

/** 23765 → "สองหมื่นสามพันเจ็ดร้อยหกสิบห้าบาทถ้วน" */
export function thaiBahtText(v: Money): string {
  const s = toSatang(v);
  const neg = s < 0;
  const a = Math.abs(s);
  const baht = Math.floor(a / 100);
  const satang = a % 100;
  let out = (neg ? "ลบ" : "") + readInt(baht) + "บาท";
  out += satang ? readUnderMillion(satang) + "สตางค์" : "ถ้วน";
  return out;
}

/* ───────────── money build: payouts, netting, billing (pure rules) ───────────── */

/** WHT on a signed amount (negative adjustments carry negative WHT). */
export function signedWht(gross: Money, rule: WhtRule = DEFAULT_WHT_RULE): { gross: string; wht: string; net: string } {
  const g = toSatang(gross);
  if (g >= 0) return kolWht(gross, rule);
  const pos = kolWht(fromSatang(-g), rule);
  return { gross: fromSatang(g), wht: fromSatang(-toSatang(pos.wht)), net: fromSatang(-toSatang(pos.net)) };
}

/** Pay day: night + offset days, moved forward past holidays. */
export function payByDate(night: ISODate, offsetDays: number, holidays: Iterable<ISODate> = []): ISODate {
  const h = new Set(holidays);
  let d = addDays(night, offsetDays);
  for (let i = 0; i < 60 && h.has(d); i++) d = addDays(d, 1);
  return d;
}

/** Why a payout can't be paid yet, from `payee_readiness.missing` (+ name_mismatch / no_payee). */
export const READINESS_LABEL: Record<string, string> = {
  no_payee: "NO PAYEE DETAILS",
  legal_name: "NO LEGAL NAME",
  tax_id: "NO TAX ID",
  address: "NO ADDRESS",
  bank_account: "NO BANK / PROMPTPAY",
  bank_book: "NO BOOK BANK COPY",
  id_copy: "NO ID COPY",
  verified_20: "NOT VERIFIED 20+",
  needs_review: "BANK CHANGE TO REVIEW",
  name_mismatch: "BOOK BANK NAME ≠ LEGAL NAME",
};
export function payoutBlockReason(missing: readonly string[] | null | undefined): string | null {
  if (!missing || !missing.length) return null;
  return missing.map((m) => READINESS_LABEL[m] ?? m.toUpperCase()).join(" · ");
}

const TITLES = /^(นางสาว|นาง|นาย|น\.ส\.|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i;
/** Book bank name vs legal name — ignores titles, case, spaces and punctuation. */
export function namesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const n = (s: string) => s.trim().replace(TITLES, "").toLowerCase().replace(/[\s.,'’()\-]/g, "");
  if (!a || !b) return true; // missing names are reported separately
  return n(a) === n(b);
}

export type LedgerLine = { bookingId: string; amount: Money };
/**
 * What still has to be paid per booking: target pay (net pay when Attended, else 0)
 * minus what earlier settled payouts already covered. Non-zero lines only.
 */
export function payoutDelta(target: LedgerLine[], settled: LedgerLine[]): { bookingId: string; amount: string }[] {
  const t = new Map<string, number>();
  for (const x of target) t.set(x.bookingId, (t.get(x.bookingId) ?? 0) + toSatang(x.amount));
  for (const x of settled) t.set(x.bookingId, (t.get(x.bookingId) ?? 0) - toSatang(x.amount));
  return [...t.entries()].filter(([, v]) => v !== 0).map(([bookingId, v]) => ({ bookingId, amount: fromSatang(v) }));
}

/**
 * One (part) payment against what's left on a payout. Paying the whole remainder
 * takes the remaining WHT exactly (no rounding drift); a part takes a pro-rata share.
 */
export function splitPayment(remGross: Money, remWht: Money, payGross: Money): { gross: string; wht: string; net: string } {
  const rg = toSatang(remGross);
  const pg = Math.min(toSatang(payGross), rg);
  const wht = pg === rg ? toSatang(remWht) : toSatang(partPaymentWht(remGross, remWht, fromSatang(pg)));
  return { gross: fromSatang(pg), wht: fromSatang(wht), net: fromSatang(pg - wht) };
}

/** Gross needed so that gross − pro-rata WHT = the net amount transferred. */
export function grossForNet(remGross: Money, remWht: Money, net: Money): string {
  const rg = toSatang(remGross);
  const rn = rg - toSatang(remWht);
  if (rn <= 0) return "0.00";
  const n = toSatang(net);
  if (n >= rn) return fromSatang(rg);
  return fromSatang(Math.round((n * rg) / rn));
}

export type OpenPayout = { id: string; remGross: Money; remWht: Money };
export type PlannedPayment = { payoutId: string; gross: string; wht: string; amount: string };
/**
 * Pay one person's selected payouts and net any overpayment (negative adjustment
 * payouts) off them. Returns one payment per payout touched, and the certificate
 * amounts per positive payment (gross/WHT after netting — a 50 ทวิ is issued
 * when the WHT is > 0). Negative adjustments never take the transfer below zero;
 * whatever is left stays open for the next payout.
 */
export function planNetting(
  positives: { id: string; gross: Money; wht: Money }[],
  negatives: OpenPayout[],
): { payments: PlannedPayment[]; certs: { payoutId: string; gross: string; wht: string }[]; transfer: string } {
  const payments: PlannedPayment[] = positives.map((p) => ({
    payoutId: p.id,
    gross: fromSatang(toSatang(p.gross)),
    wht: fromSatang(toSatang(p.wht)),
    amount: fromSatang(toSatang(p.gross) - toSatang(p.wht)),
  }));
  let capacity = positives.reduce((s, p) => s + toSatang(p.gross), 0);
  let negG = 0;
  let negW = 0;
  for (const n of negatives) {
    if (capacity <= 0) break;
    const owe = -toSatang(n.remGross);
    if (owe <= 0) continue;
    const apply = Math.min(owe, capacity);
    const s = splitPayment(fromSatang(owe), fromSatang(-toSatang(n.remWht)), fromSatang(apply));
    payments.push({ payoutId: n.id, gross: fromSatang(-apply), wht: fromSatang(-toSatang(s.wht)), amount: fromSatang(-toSatang(s.net)) });
    capacity -= apply;
    negG += apply;
    negW += toSatang(s.wht);
  }
  const certs = positives.map((p) => {
    const g = toSatang(p.gross);
    const w = toSatang(p.wht);
    const takeG = Math.min(g, negG);
    let takeW = takeG === negG ? negW : toSatang(partPaymentWht(fromSatang(negG), fromSatang(negW), fromSatang(takeG)));
    takeW = Math.min(takeW, w);
    negG -= takeG;
    negW -= takeW;
    return { payoutId: p.id, gross: fromSatang(g - takeG), wht: fromSatang(w - takeW) };
  });
  const transfer = fromSatang(payments.reduce((s, p) => s + toSatang(p.amount), 0));
  return { payments, certs, transfer };
}

/* ───────────── invoices ───────────── */

export type BillBooking = {
  id: string;
  personId: string;
  nickname: string;
  /** kol | ff — F&F are listed separately, charged only when a venue price was set */
  kind: "kol" | "ff";
  night: ISODate;
  status: string;
  venuePrice: Money;
};
export type DraftLine = { description: string; qty: number; unitPrice: string; amount: string; kind: string; bookingIds: string[] };

const EN_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EN_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** ["2026-10-07","2026-10-09","2026-10-10"] → "Wed 7, Fri 9, Sat 10 Oct 2026" */
export function nightsLabel(nights: ISODate[]): string {
  const ds = [...new Set(nights)].sort();
  return ds
    .map((d, i) => {
      const [y, m, dd] = d.split("-").map(Number);
      const next = ds[i + 1];
      const [ny, nm] = next ? next.split("-").map(Number) : [0, 0];
      const w = new Date(d + "T00:00:00Z").getUTCDay();
      let s = `${EN_DOW[w]} ${dd}`;
      if (!next || nm !== m || ny !== y) s += ` ${EN_MON[m - 1]}`;
      if (!next || ny !== y) s += ` ${y}`;
      return s;
    })
    .join(", ");
}

/** "5 – 11 Oct 2026" / "28 Sep – 4 Oct 2026" / "10 Oct 2026" */
export function periodLabel(start: ISODate, end: ISODate): string {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (start === end) return `${ed} ${EN_MON[em - 1]} ${ey}`;
  if (sy !== ey) return `${sd} ${EN_MON[sm - 1]} ${sy} – ${ed} ${EN_MON[em - 1]} ${ey}`;
  if (sm !== em) return `${sd} ${EN_MON[sm - 1]} – ${ed} ${EN_MON[em - 1]} ${ey}`;
  return `${sd} – ${ed} ${EN_MON[em - 1]} ${ey}`;
}

/**
 * Invoice lines for a venue's period. Only Attended bookings are charged:
 * KOLs grouped by person + price ("KOL · Bam · Wed 7, Fri 9, Sat 10 Oct 2026" × 3),
 * F&F with a venue price likewise, F&F without a price on one no-charge line,
 * no-shows / no entry listed and never charged, disputed left out and flagged.
 */
export function invoiceLines(bs: BillBooking[]) {
  const charged = new Map<string, BillBooking[]>();
  const ffFree: BillBooking[] = [];
  const noShows: BillBooking[] = [];
  const disputed: BillBooking[] = [];
  const unmarked: BillBooking[] = [];
  for (const b of bs) {
    if (b.status === "attended") {
      if (b.kind === "ff" && toSatang(b.venuePrice) <= 0) ffFree.push(b);
      else {
        const k = `${b.kind}|${b.personId}|${toSatang(b.venuePrice)}`;
        charged.set(k, [...(charged.get(k) ?? []), b]);
      }
    } else if (b.status === "no_show" || b.status === "no_entry") noShows.push(b);
    else if (b.status === "disputed") disputed.push(b);
    else if (b.status === "confirmed") unmarked.push(b);
  }
  const groups = [...charged.values()].sort((a, b) => {
    const fa = a.map((x) => x.night).sort()[0];
    const fb = b.map((x) => x.night).sort()[0];
    return a[0].kind !== b[0].kind ? (a[0].kind === "kol" ? -1 : 1) : fa !== fb ? fa.localeCompare(fb) : a[0].nickname.localeCompare(b[0].nickname);
  });
  const lines: DraftLine[] = groups.map((g) => {
    const price = toSatang(g[0].venuePrice);
    return {
      description: `${g[0].kind === "ff" ? "F&F" : "KOL"} · ${g[0].nickname} · ${nightsLabel(g.map((x) => x.night))}${price ? "" : " (no charge)"}`,
      qty: g.length,
      unitPrice: fromSatang(price),
      amount: fromSatang(price * g.length),
      kind: g[0].kind,
      bookingIds: g.map((x) => x.id),
    };
  });
  if (ffFree.length)
    lines.push({
      description: `F&F guests · ${ffFree.length} (no charge)`,
      qty: ffFree.length,
      unitPrice: "0.00",
      amount: "0.00",
      kind: "ff",
      bookingIds: ffFree.map((x) => x.id),
    });
  if (noShows.length)
    lines.push({
      description: `No-shows · ${noShows.length} (not charged)`,
      qty: noShows.length,
      unitPrice: "0.00",
      amount: "0.00",
      kind: "no_show",
      bookingIds: noShows.map((x) => x.id),
    });
  const subtotal = fromSatang(lines.reduce((s, l) => s + toSatang(l.amount), 0));
  const kolCount = bs.filter((b) => b.status === "attended" && b.kind === "kol").length;
  const ffCount = bs.filter((b) => b.status === "attended" && b.kind === "ff").length;
  return { lines, subtotal, disputed, unmarked, noShows: noShows.length, kolCount, ffCount };
}

/** Prepaid weekly budget vs what was used (attended venue prices). */
export function unspentBudget(budget: Money, used: Money): { unspent: string; over: string } {
  const d = toSatang(budget) - toSatang(used);
  return { unspent: fromSatang(Math.max(0, d)), over: fromSatang(Math.max(0, -d)) };
}

export type UnspentPolicy = "refund" | "carry_over" | "keep";
export type VenueCreditDraft = { kind: "refund" | "carry_over" | "kept"; amount: string; status: "open" | "kept" };

/**
 * After a prepaid week: unspent budget becomes a venue credit per the venue's
 * policy — refund (open until paid out), carry over (open until deducted on a
 * later budget invoice) or kept (closed at once). Over budget → no credit; the
 * overage is invoiced.
 */
export function reconcileBudget(budget: Money, used: Money, policy: UnspentPolicy): { unspent: string; over: string; credit: VenueCreditDraft | null } {
  const { unspent, over } = unspentBudget(budget, used);
  if (toSatang(unspent) <= 0) return { unspent, over, credit: null };
  const credit: VenueCreditDraft =
    policy === "keep" ? { kind: "kept", amount: unspent, status: "kept" } : { kind: policy, amount: unspent, status: "open" };
  return { unspent, over, credit };
}

/**
 * Open carry-overs to deduct on a budget invoice: oldest week first, whole
 * credits only, never taking the invoice below zero. Credits that don't fit
 * wait for a later budget invoice.
 */
export function pickCarryOvers<T extends { amount: Money; weekStart: string }>(budget: Money, credits: T[]): { picked: T[]; total: string } {
  let room = toSatang(budget);
  const picked: T[] = [];
  for (const c of [...credits].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
    const a = toSatang(c.amount);
    if (a <= 0 || a > room) continue;
    picked.push(c);
    room -= a;
  }
  return { picked, total: fromSatang(picked.reduce((s, c) => s + toSatang(c.amount), 0)) };
}

/** Where an invoice stands after its receipts (cash received + venue WHT deducted). */
export function invoiceBalance(inv: { total: Money; wht: Money }, receipts: { amount: Money; whtDeducted: Money }[]) {
  const received = receipts.reduce((s, r) => s + toSatang(r.amount), 0);
  const whtIn = receipts.reduce((s, r) => s + toSatang(r.whtDeducted), 0);
  const left = toSatang(inv.total) - received - whtIn;
  const whtLeft = Math.max(0, toSatang(inv.wht) - whtIn);
  return {
    received: fromSatang(received),
    whtDeducted: fromSatang(whtIn),
    /** total still to settle (cash + WHT) */
    left: fromSatang(left),
    whtLeft: fromSatang(whtLeft),
    /** cash still expected */
    cashLeft: fromSatang(Math.max(0, left - whtLeft)),
    status: left <= 0 ? ("paid" as const) : received + whtIn > 0 ? ("part_paid" as const) : ("issued" as const),
  };
}

/** Venue WHT to book against a receipt: the rest when it settles the invoice, else pro-rata. */
export function receiptWht(inv: { total: Money; wht: Money }, before: { cashLeft: Money; whtLeft: Money }, amount: Money): string {
  const a = toSatang(amount);
  const cashLeft = toSatang(before.cashLeft);
  const whtLeft = toSatang(before.whtLeft);
  if (!whtLeft || !a) return "0.00";
  if (a >= cashLeft) return fromSatang(whtLeft);
  const expected = toSatang(inv.total) - toSatang(inv.wht);
  if (expected <= 0) return "0.00";
  return fromSatang(Math.min(whtLeft, Math.round((a * toSatang(inv.wht)) / expected)));
}

/* ───────────── formatting ───────────── */

/** 1103700123456 → 1-1037-00123-45-6 */
export function fmtTaxId(id: string | null | undefined): string {
  if (!id) return "—";
  const d = id.replace(/\D/g, "");
  if (d.length !== 13) return id;
  return `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}`;
}
/** 0105569000000 → "0 1055 69000 00 0" (50 ทวิ boxes) */
export function spacedTaxId(id: string | null | undefined): string {
  return fmtTaxId(id).replace(/-/g, " ");
}

/** Company settings needed before any document can be issued. */
export function companyMissing(s: {
  companyNameTh?: string | null;
  companyNameEn?: string | null;
  taxId?: string | null;
  addressTh?: string | null;
  addressEn?: string | null;
} | null | undefined): string[] {
  const out: string[] = [];
  if (!s?.companyNameTh?.trim()) out.push("company name (TH)");
  if (!s?.companyNameEn?.trim()) out.push("company name (EN)");
  if (!s?.taxId || s.taxId.replace(/\D/g, "").length !== 13) out.push("tax ID (13 digits)");
  if (!s?.addressTh?.trim() && !s?.addressEn?.trim()) out.push("address");
  return out;
}
