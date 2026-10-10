/**
 * Time rules. All dates are Asia/Bangkok (UTC+7, no DST).
 * A "night" is a business date: anything before the cut-off hour (06:00)
 * belongs to the previous night. Times after midnight belong to the same night.
 */
export const BKK_OFFSET_MIN = 7 * 60;
const DAY = 86_400_000;

/** yyyy-mm-dd */
export type ISODate = string;

/** Wall-clock parts in Bangkok for an instant. */
export function bkkParts(at: Date = new Date()) {
  const d = new Date(at.getTime() + BKK_OFFSET_MIN * 60_000);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    hh: d.getUTCHours(),
    mm: d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

export function isoDate(y: number, m: number, d: number): ISODate {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Calendar date in Bangkok. */
export function bkkToday(at: Date = new Date()): ISODate {
  const p = bkkParts(at);
  return isoDate(p.y, p.m, p.d);
}

/** Business night for an instant (before cut-off → previous night). */
export function businessNight(at: Date = new Date(), cutoffHour = 6): ISODate {
  const p = bkkParts(at);
  const today = isoDate(p.y, p.m, p.d);
  return p.hh < cutoffHour ? addDays(today, -1) : today;
}

export function addDays(date: ISODate, n: number): ISODate {
  const t = Date.parse(date + "T00:00:00Z") + n * DAY;
  return new Date(t).toISOString().slice(0, 10);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / DAY);
}

/** 0=Sun … 6=Sat */
export function dow(date: ISODate): number {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

/** Monday–Sunday week containing the night. */
export function weekOf(night: ISODate): { start: ISODate; end: ISODate } {
  const d = dow(night);
  const start = addDays(night, d === 0 ? -6 : 1 - d);
  return { start, end: addDays(start, 6) };
}

export function monthOf(date: ISODate): { start: ISODate; end: ISODate } {
  const [y, m] = date.split("-").map(Number);
  const start = isoDate(y, m, 1);
  const next = m === 12 ? isoDate(y + 1, 1, 1) : isoDate(y, m + 1, 1);
  return { start, end: addDays(next, -1) };
}

/** "22:30" or "22:30:00" → minutes. */
export function hmToMin(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/**
 * Instant for a wall-clock time on a night. Times before noon are after
 * midnight, so they land on the next calendar day but the same night.
 */
export function nightTime(night: ISODate, hm: string): Date {
  const min = hmToMin(hm);
  const day = min < 12 * 60 ? addDays(night, 1) : night;
  return new Date(Date.parse(day + "T00:00:00Z") + (min - BKK_OFFSET_MIN) * 60_000);
}

/** Check-in more than `lateMinutes` after the check-in time is late. */
export function isLate(arrival: Date, night: ISODate, checkIn: string, lateMinutes = 15): boolean {
  return arrival.getTime() > nightTime(night, checkIn).getTime() + lateMinutes * 60_000;
}

/** Leaving before the check-out time is early. */
export function isEarly(exit: Date, night: ISODate, checkOut: string): boolean {
  return exit.getTime() < nightTime(night, checkOut).getTime();
}

/** A night locks at 04:00 next morning, or check-out + 30 min if later. */
export function lockAt(night: ISODate, checkOut: string | null, lockHour = 4, afterCheckoutMin = 30): Date {
  const base = nightTime(night, `${String(lockHour).padStart(2, "0")}:00`);
  if (!checkOut) return base;
  const co = new Date(nightTime(night, checkOut).getTime() + afterCheckoutMin * 60_000);
  return co > base ? co : base;
}

/** "22:30" from a Date, Bangkok. */
export function fmtTime(at: Date | string | null | undefined): string {
  if (!at) return "—";
  const p = bkkParts(typeof at === "string" ? new Date(at) : at);
  return `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
}

/** "22:30:00" → "22:30" */
export function hm(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : "—";
}

const EN_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TH_DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const EN_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_MON_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

export type Lang = "th" | "en";

/** "Sat 10 Oct" / "ส. 10 ต.ค." */
export function fmtNight(date: ISODate, lang: Lang = "en", opts: { year?: boolean; dow?: boolean } = {}): string {
  const [y, m, d] = date.split("-").map(Number);
  const w = dow(date);
  const showDow = opts.dow ?? true;
  if (lang === "th") {
    return [showDow ? TH_DOW[w] : null, d, TH_MON[m - 1], opts.year ? String(y + 543) : null].filter(Boolean).join(" ");
  }
  return [showDow ? EN_DOW[w] : null, d, EN_MON[m - 1], opts.year ? String(y) : null].filter(Boolean).join(" ");
}

export function dowLabel(d: number, lang: Lang = "en") {
  return lang === "th" ? TH_DOW[d] : EN_DOW[d];
}
export function monthLabel(m: number, lang: Lang = "en", full = false) {
  return lang === "th" ? (full ? TH_MON_FULL : TH_MON)[m - 1] : EN_MON[m - 1];
}

/** dd/mm/yyyy (CE) — invoices */
export function fmtDocDate(date: ISODate): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}
/** dd/mm/yyyy (Buddhist era) — 50 ทวิ */
export function fmtDocDateBE(date: ISODate): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${Number(y) + 543}`;
}

/** Days from `from` to `to` as "21d" style rest label; null → "Never". */
export function restDays(lastAttended: ISODate | null, night: ISODate): number | null {
  return lastAttended ? diffDays(night, lastAttended) : null;
}
