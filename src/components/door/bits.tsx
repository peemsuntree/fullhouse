/**
 * Small presentational pieces for the front of house app. No hooks — usable
 * from server and client components. Labels are passed in already translated
 * where they differ by language.
 */
import { cn } from "@/lib/cn";
import { SEG } from "@/components/ui";
import type { DoorGuest, DoorState, NoEntryReason } from "./types";

export const STATE_SEG: Record<DoorState, string> = {
  inside: SEG.ok,
  out: SEG.ink,
  no_show: SEG.brand,
  no_entry: SEG.brand,
  waiting: SEG.empty,
};

/** The right-hand status badge on a guest row. */
export function StatusBadge({ g, className, size = 11 }: { g: DoorGuest; className?: string; size?: number }) {
  const map: Record<DoorState, { cls: string; text: string }> = {
    waiting: { cls: "bg-chip text-muted", text: "WAITING" },
    inside: g.late ? { cls: "bg-warn-soft text-warn-ink", text: `IN ${g.inAt ?? ""} · LATE` } : { cls: "bg-ok-soft text-ok-ink", text: `IN ${g.inAt ?? ""}` },
    out: { cls: "bg-ink text-white", text: `OUT ${g.outAt ?? ""}` },
    no_show: { cls: "bg-brand-soft text-brand", text: "NO-SHOW" },
    no_entry: { cls: "bg-brand text-white", text: "NO ENTRY" },
  };
  const b = map[g.state];
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap px-2 py-1 font-mono font-semibold leading-none", b.cls, className)} style={{ fontSize: size }}>
      {b.text.trim()}
    </span>
  );
}

/** KOL (ink outline) / F&F (amber outline) tag. */
export function KindTag({ kind, size = 10 }: { kind: DoorGuest["kind"]; size?: number }) {
  return (
    <span
      className={cn("inline-flex items-center px-[5px] py-[2px] font-mono font-semibold leading-none", kind === "F&F" ? "border border-warn-ink text-warn-ink" : "border border-ink text-ink")}
      style={{ fontSize: size }}
    >
      {kind}
    </span>
  );
}

export const NO_ENTRY_REASONS: { value: NoEntryReason; th: [string, string]; en: [string, string] }[] = [
  { value: "face", th: ["หน้าไม่ตรงกับรูป", "ไม่ใช่คนในรายชื่อ"], en: ["Face doesn't match photos", "Not the person on the shortlist"] },
  { value: "dress", th: ["การแต่งกาย", "ไม่ตรงกับเดรสโค้ดคืนนี้"], en: ["Dress code", "Not dressed to the night's brief"] },
  { value: "drunk", th: ["เมา / พฤติกรรม", "ไม่ปลอดภัย หรือไม่สุภาพที่หน้าประตู"], en: ["Intoxicated / behaviour", "Unsafe or rude at the door"] },
  { value: "id", th: ["ไม่มีบัตร / อายุไม่ถึง 20", "ไม่มีบัตรที่ใช้ได้ หรืออายุต่ำกว่า 20"], en: ["Can't show ID / under 20", "No valid ID, or under 20"] },
  { value: "other", th: ["อื่นๆ", "เขียนโน้ตถึง Full House"], en: ["Other", "Add a note for Full House"] },
];

export function reasonLabel(r: NoEntryReason | null, lang: "th" | "en") {
  const x = NO_ENTRY_REASONS.find((n) => n.value === r);
  return x ? (lang === "th" ? x.th[0] : x.en[0]) : null;
}

/** "22:30" + "03:30" → "IN BY 22:30 · UNTIL 03:30" */
export function timesLabel(checkIn: string, checkOut: string, lang: "th" | "en") {
  return lang === "th" ? `เข้าก่อน ${checkIn} · อยู่ถึง ${checkOut}` : `IN BY ${checkIn} · UNTIL ${checkOut}`;
}
