/** Pure helpers shared by venue pages (server and client). */
import type { Tone } from "@/components/ui";

type T = (th: string, en: string) => string;

export type BookingStatus = "requested" | "confirmed" | "declined" | "cancelled" | "attended" | "no_show" | "no_entry" | "disputed";

export function bookingBadge(status: BookingStatus, t: T): { label: string; cls: string } {
  switch (status) {
    case "requested":
      return { label: t("รอยืนยัน", "REQUESTED"), cls: "bg-chip text-ink" };
    case "confirmed":
      return { label: t("ยืนยันแล้ว", "CONFIRMED"), cls: "bg-ok-soft text-ok-ink" };
    case "declined":
      return { label: t("ปฏิเสธ", "DECLINED"), cls: "bg-brand-soft text-brand" };
    case "cancelled":
      return { label: t("ยกเลิก", "CANCELLED"), cls: "bg-chip text-muted" };
    case "attended":
      return { label: t("มาแล้ว", "ATTENDED"), cls: "bg-ok-soft text-ok-ink" };
    case "no_show":
      return { label: t("ไม่มา", "NO-SHOW"), cls: "bg-brand-soft text-brand" };
    case "no_entry":
      return { label: t("ไม่ให้เข้า", "NO ENTRY"), cls: "bg-brand-soft text-brand" };
    case "disputed":
      return { label: t("กำลังตรวจสอบ", "UNDER REVIEW"), cls: "bg-warn-soft text-warn-ink" };
  }
}

export const toneText: Record<string, string> = {
  brand: "text-brand",
  ink: "text-ink",
  warn: "text-warn-ink",
  muted: "text-faint",
  ok: "text-ok-ink",
};

export type NightInfo = {
  night: string;
  /** venue_nights row exists */
  hasRow: boolean;
  openSlots: number | null;
  closed: boolean;
  manual: boolean;
  /** pattern slots for that weekday (null = no pattern) */
  patternSlots: number | null;
  shortlist: null | { status: "draft" | "published" | "confirmed"; people: number; picked: number; venueConfirmed: boolean };
  used: number;
  confirmed: number;
  requested: number;
};

export type NightView = {
  state: string;
  sub: string;
  tone: "brand" | "ink" | "warn" | "muted" | "ok";
  kind: "closed" | "unset" | "set";
  slots: number;
};

/** What a night row says on the home screen (V1). */
export function describeNight(n: NightInfo, today: string, t: T): NightView {
  const closed = n.closed || (!n.hasRow && (n.patternSlots ?? 0) === 0);
  if (closed) return { state: t("ปิด", "Closed"), sub: "", tone: "muted", kind: "closed", slots: 0 };
  const unset = n.openSlots === null || n.openSlots === 0;
  if (unset)
    return {
      state: t("ยังไม่ได้ตั้งจำนวน", "Slots not set"),
      sub: n.night === today ? t("ตั้งภายใน 20:00 ของวันนั้น", "Set by 20:00 on the day") : t("ยังไม่มีชอร์ตลิสต์จนกว่าจะตั้งจำนวน", "No shortlist until you set slots"),
      tone: "warn",
      kind: "unset",
      slots: 0,
    };
  const slots = n.openSlots ?? 0;
  const sl = n.shortlist;
  if (sl && sl.status === "published")
    return {
      state: t("ชอร์ตลิสต์พร้อมแล้ว", "Shortlist ready"),
      sub: `${sl.people} ${t("คน", "people")} · ${sl.picked} ${t("เลือกแล้ว", "picked")}`,
      tone: "brand",
      kind: "set",
      slots,
    };
  if (sl && sl.status === "confirmed")
    return {
      state: t("ส่งตัวเลือกแล้ว", "Picks sent"),
      sub: `${n.confirmed} ${t("ยืนยัน", "confirmed")} · ${n.requested} ${t("รอ", "waiting")}`,
      tone: "ink",
      kind: "set",
      slots,
    };
  if (n.used > 0)
    return { state: `${n.used}/${slots} ${t("จองแล้ว", "booked")}`, sub: `${n.confirmed} ${t("ยืนยัน", "confirmed")} · ${n.requested} ${t("รอ", "waiting")}`, tone: "ink", kind: "set", slots };
  const soon = daysBetween(today, n.night) <= 4;
  return soon
    ? { state: t("กำลังคัดรายชื่อ", "Being curated"), sub: t("Full House กำลังทำลิสต์ให้คุณ", "Full House is building your list"), tone: "ink", kind: "set", slots }
    : { state: `${slots} ${t("ที่ว่าง", "open")}`, sub: t("ชอร์ตลิสต์จะมาก่อนคืนนั้น", "Shortlist comes ahead of the night"), tone: "ink", kind: "set", slots };
}

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
}

export const toneBadge: Record<string, Tone> = { brand: "brandSoft", ink: "neutral", warn: "warnSoft", muted: "neutral", ok: "okSoft" };

const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MON_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** "5–11 Oct" / "28 Sep – 4 Oct" */
export function rangeLabel(start: string, end: string, lang: "th" | "en" = "en") {
  const M = lang === "th" ? MON_TH : MON_EN;
  const [, m1, d1] = start.split("-").map(Number);
  const [, m2, d2] = end.split("-").map(Number);
  return m1 === m2 ? `${d1}–${d2} ${M[m1 - 1]}` : `${d1} ${M[m1 - 1]} – ${d2} ${M[m2 - 1]}`;
}
