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
