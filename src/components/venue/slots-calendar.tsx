"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { useLang, useT } from "@/lib/i18n/client";
import { dowLabel, monthLabel } from "@/lib/time";
import { applyPatternRange, backToPattern, saveNightDetails, savePatternDay, setNightClosed } from "@/server/actions/venue";
import { SlotStepper } from "./slot-stepper";

export type CalDay = {
  night: string;
  d: number;
  dow: number;
  hasRow: boolean;
  openSlots: number | null;
  closed: boolean;
  manual: boolean;
  checkIn: string;
  checkOut: string;
  dressCode: string;
  used: number;
  confirmed: number;
  attended: number;
  patternSlots: number;
  holiday: string | null;
  shortlist: "published" | "confirmed" | null;
};
export type PatternDay = { dow: number; slots: number; checkIn: string; checkOut: string };

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon … Sun

type Src = "none" | "pat" | "ov" | "closed";
function srcOf(c: CalDay): Src {
  if (c.closed || (c.hasRow && c.openSlots === 0)) return "closed";
  if (!c.hasRow || c.openSlots === null) return "none";
  return c.manual ? "ov" : "pat";
}

export function SlotsCalendar({
  month,
  prevMonth,
  nextMonth,
  today,
  maxNight,
  days,
  pattern,
  initial,
}: {
  month: string;
  prevMonth: string | null;
  nextMonth: string | null;
  today: string;
  maxNight: string;
  days: CalDay[];
  pattern: PatternDay[];
  initial: string;
}) {
  const t = useT();
  const lang = useLang();
  const [sel, setSel] = useState(initial);
  const [patOpen, setPatOpen] = useState(false);
  const [mY, mM] = month.split("-").map(Number);
  const MON = monthLabel(mM, lang).toUpperCase();
  const sd = days.find((d) => d.night === sel) ?? days[0];

  const unset = days.filter((c) => c.night >= today && c.night <= maxNight && srcOf(c) === "none" && c.patternSlots > 0);
  const lead = (days[0].dow + 6) % 7; // blanks before the 1st (weeks start Monday)
  const cells: (CalDay | null)[] = [...Array.from({ length: lead }, () => null), ...days];
  while (cells.length % 7) cells.push(null);

  const cell = (c: CalDay | null, i: number, phone: boolean) => {
    if (!c) return <div key={`b${i}`} className={cn("border-b border-r border-hair bg-[#FAF8F6]", phone ? "h-[52px]" : "min-h-[104px]")} />;
    const s = srcOf(c);
    const past = c.night < today;
    const isTonight = c.night === today;
    const on = c.night === sel;
    const n = s === "none" ? (c.patternSlots > 0 ? "?" : "") : s === "closed" ? "—" : String(c.openSlots);
    const sub =
      s === "closed"
        ? t("ปิด", "closed")
        : past
          ? c.attended
            ? `${c.attended} ${t("มา", "attended")}`
            : t("ไม่มีการจอง", "no bookings")
          : s === "none"
            ? c.patternSlots > 0
              ? t("ยังไม่ตั้ง", "not set")
              : ""
            : c.used
              ? `${c.used} ${t("จอง", "booked")}`
              : c.shortlist === "published"
                ? t("ชอร์ตลิสต์พร้อม", "shortlist ready")
                : t("เปิดรับ", "open");
    const tag = isTonight ? t("คืนนี้", "TONIGHT") : c.holiday ? t("วันหยุด", "HOLIDAY") : s === "ov" ? t("แก้แล้ว", "CHANGED") : "";
    const tagFg = isTonight || s === "ov" ? "text-brand" : "text-warn-ink";
    const nFg = s === "none" ? "text-warn-ink" : s === "ov" ? "text-brand" : "text-ink";
    return (
      <button
        key={c.night}
        type="button"
        onClick={() => setSel(c.night)}
        title={c.holiday ?? undefined}
        className={cn(
          "border-b border-r text-left text-ink",
          phone ? "flex h-[52px] flex-col items-center justify-center gap-px border-[#F3EFEB]" : "flex min-h-[104px] flex-col gap-1 border-hair px-2.5 py-2",
          on ? "bg-brand-soft outline-2 -outline-offset-2 outline-brand" : s === "closed" ? "bg-[#F3EFEB]" : "bg-white",
          past && "opacity-45",
        )}
      >
        {phone ? (
          <>
            <span className={cn("font-mono text-[10px] font-medium", isTonight ? "text-brand" : "text-muted")}>{c.d}</span>
            <span className={cn("display text-[17px] leading-[1.1]", nFg)}>{n || " "}</span>
          </>
        ) : (
          <>
            <div className="flex w-full items-baseline justify-between">
              <span className={cn("display text-[18px] leading-[1.1]", isTonight ? "text-brand" : "text-muted")}>{c.d}</span>
              <span className={cn("font-mono text-[9px] font-semibold", tagFg)}>{tag}</span>
            </div>
            <span className={cn("display self-start text-[30px] leading-none", nFg, s === "none" && c.patternSlots > 0 && "border-b-[1.5px] border-dashed border-warn-ink")}>
              {n}
            </span>
            <span className="font-mono text-[10.5px] font-medium text-muted">{sub}</span>
          </>
        )}
      </button>
    );
  };

  const header = (phone: boolean) => (
    <div className={cn("grid grid-cols-7 border-b border-line font-mono font-medium text-muted", phone ? "text-[9.5px]" : "text-[11px]")}>
      {ORDER.map((d) => (
        <span key={d} className={phone ? "px-1 py-1.5 text-center" : "px-3 py-2.5"}>
          {dowLabel(d, lang).toUpperCase()}
        </span>
      ))}
    </div>
  );

  const nav = (
    <div className="flex gap-1.5">
      {prevMonth ? (
        <Link href={`/venue/slots?m=${prevMonth}`} className="flex h-10 items-center border border-edge bg-white px-3.5 text-[13px]">
          ‹ {monthLabel(Number(prevMonth.slice(5)), lang)}
        </Link>
      ) : null}
      {nextMonth ? (
        <Link href={`/venue/slots?m=${nextMonth}`} className="flex h-10 items-center border border-edge bg-white px-3.5 text-[13px]">
          {monthLabel(Number(nextMonth.slice(5)), lang)} ›
        </Link>
      ) : null}
    </div>
  );

  const applyFrom = days[0].night < today ? today : days[0].night;
  const applyTo = days[days.length - 1].night;

  return (
    <>
      {/* ───────── phone ───────── */}
      <div className="flex flex-col gap-3 lg:hidden">
        <div className="flex items-end justify-between">
          <div>
            <div className="label">{t("ตั้งภายใน 20:00", "SET BY 20:00")}</div>
            <div className="display text-[44px] leading-[1.1]">
              {t("ที่ว่าง", "SLOTS")} · {MON}
            </div>
          </div>
          {nav}
        </div>
        {unset.length > 0 && <ApplyBanner count={unset.length} from={applyFrom} to={applyTo} />}
        <div className="border border-line bg-white">
          {header(true)}
          <div className="grid grid-cols-7">{cells.map((c, i) => cell(c, i, true))}</div>
        </div>
        <DayPanel key={sd.night} day={sd} today={today} maxNight={maxNight} month={MON} phone />
        <button type="button" onClick={() => setPatOpen(true)} className="flex items-center justify-between border border-line bg-white px-3.5 py-3 text-left">
          <div className="flex flex-col">
            <span className="text-[14px] font-semibold">{t("รูปแบบรายสัปดาห์", "Weekly pattern")}</span>
            <span className="font-mono text-[11px] font-medium text-muted">
              {ORDER.map((d) => pattern.find((p) => p.dow === d))
                .filter((p) => p && p.slots > 0)
                .map((p) => `${dowLabel(p!.dow, lang)} ${p!.slots}`)
                .join(" · ") || t("ยังไม่ได้ตั้ง", "Not set")}
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-brand">{t("แก้ไข", "EDIT")}</span>
        </button>
        <Sheet open={patOpen} onClose={() => setPatOpen(false)} title={t("รูปแบบรายสัปดาห์", "WEEKLY PATTERN")} edge="ink">
          <PatternEditor pattern={pattern} unset={unset.length} from={applyFrom} to={applyTo} month={MON} bare />
        </Sheet>
      </div>

      {/* ───────── desktop ───────── */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3.5">
          <div className="flex items-end justify-between">
            <div>
              <div className="label">{t("ตั้งภายใน 20:00 ทุกวัน · นับทั้ง KOL และ F&F", "SET BY 20:00 EACH DAY · KOLS AND F&F BOTH COUNT")}</div>
              <div className="display text-[56px] leading-[1.1]">
                {t("ที่ว่าง", "OPEN SLOTS")} · {MON}
                {mY !== Number(today.slice(0, 4)) ? ` ${mY}` : ""}
              </div>
            </div>
            {nav}
          </div>
          <div className="flex gap-4 font-mono text-[11px] font-medium text-muted">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 bg-ink" /> {t("ตั้งแล้ว", "SET")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 bg-brand" /> {t("แก้เฉพาะคืนนี้", "CHANGED THIS NIGHT")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 border-[1.5px] border-dashed border-warn-ink" /> {t("ยังไม่ตั้ง — ไม่มีชอร์ตลิสต์", "NOT SET — NO SHORTLIST")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 bg-hair" /> {t("ปิด", "CLOSED")}
            </span>
          </div>
          <div className="border border-line bg-white">
            {header(false)}
            <div className="grid grid-cols-7">{cells.map((c, i) => cell(c, i, false))}</div>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 border-2 border-ink bg-white p-4">
            <PatternEditor pattern={pattern} unset={unset.length} from={applyFrom} to={applyTo} month={MON} />
          </div>
          <DayPanel key={sd.night} day={sd} today={today} maxNight={maxNight} month={MON} />
        </div>
      </div>
    </>
  );
}

function useAction() {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<unknown>, after?: (r: unknown) => void) => {
    setErr(null);
    start(async () => {
      const r = (await fn()) as { error?: string } | undefined;
      if (r && typeof r === "object" && "error" in r && r.error) setErr(r.error);
      else {
        after?.(r);
        router.refresh();
      }
    });
  };
  return { pending, err, run };
}

function ApplyBanner({ count, from, to }: { count: number; from: string; to: string }) {
  const t = useT();
  const { pending, err, run } = useAction();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => applyPatternRange(from, to))}
        className="flex items-center justify-between border-[1.5px] border-dashed border-warn-ink bg-warn-soft px-3 py-2.5 text-left text-warn-ink"
      >
        <span className="text-[13px] font-semibold">
          {count} {t("คืนยังไม่ตั้ง — ไม่มีชอร์ตลิสต์", "nights not set — no shortlist")}
        </span>
        <span className="font-mono text-[11px] font-semibold">{pending ? "…" : t("ใช้รูปแบบ", "APPLY PATTERN")}</span>
      </button>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </>
  );
}

/* ───────── weekly pattern ───────── */

function PatternEditor({ pattern, unset, from, to, month, bare }: { pattern: PatternDay[]; unset: number; from: string; to: string; month: string; bare?: boolean }) {
  const t = useT();
  const { pending, err, run } = useAction();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {!bare && (
        <div className="flex items-baseline justify-between">
          <span className="display text-[24px] leading-[1.1]">{t("รูปแบบรายสัปดาห์", "WEEKLY PATTERN")}</span>
          <span className="font-mono text-[10px] font-medium text-muted">{t("0 = ปิด", "0 = CLOSED")}</span>
        </div>
      )}
      {ORDER.map((d) => {
        const p = pattern.find((x) => x.dow === d) ?? { dow: d, slots: 0, checkIn: "", checkOut: "" };
        return <PatternRow key={d} p={p} />;
      })}
      <button
        type="button"
        disabled={pending || unset === 0}
        onClick={() => run(() => applyPatternRange(from, to), () => setMsg(t(`ตั้ง ${unset} คืนตามรูปแบบแล้ว`, `${unset} nights set from the pattern`)))}
        className="h-[46px] bg-ink text-[14px] font-bold text-white disabled:opacity-60"
      >
        {pending ? "…" : unset ? t(`ใช้กับ ${unset} คืนที่ยังไม่ตั้ง`, `Apply to ${unset} unset nights`) : t(`✓ ตั้งครบทั้ง ${month} แล้ว`, `✓ All of ${month} set`)}
      </button>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      {msg && !err && <span className="text-[12px] font-semibold text-ok-ink">{msg}</span>}
      <span className="text-[11px] leading-normal text-muted">
        {t(
          "ใส่ให้คืนที่ยังไม่ได้ตั้ง คืนที่คุณแก้เอง และคืนที่มีแขกยืนยันแล้วจะไม่ถูกเปลี่ยน",
          "Fills nights that aren't set yet. Nights you changed by hand, and nights with confirmed guests, are left alone.",
        )}
      </span>
    </div>
  );
}

function PatternRow({ p }: { p: PatternDay }) {
  const t = useT();
  const lang = useLang();
  const [v, setV] = useState(p);
  const [prev, setPrev] = useState(p);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (prev !== p) {
    setPrev(p);
    setV(p);
  }
  const save = (next: PatternDay, delay = 450) => {
    setV(next);
    setErr(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      start(async () => {
        const r = await savePatternDay(next.dow, next.slots, next.checkIn || null, next.checkOut || null);
        if (r && "error" in r) {
          setErr(r.error);
          setV(p);
        }
      });
    }, delay);
  };
  // hide the native clock icon so "22:30" fits in the narrow pattern row
  const timeCls = "h-[30px] w-[66px] border border-line bg-white px-1.5 font-mono text-[12px] [&::-webkit-calendar-picker-indicator]:hidden";
  return (
    <div className="flex flex-col gap-1">
      <div className={cn("flex items-center justify-between gap-2", pending && "opacity-70")}>
        <span className="w-11 font-mono text-[13px] font-semibold">{dowLabel(v.dow, lang).toUpperCase()}</span>
        <span className="flex flex-1 items-center gap-1 text-[12px] text-muted">
          {v.slots > 0 ? (
            <>
              <input
                type="time"
                aria-label={t("เช็กอินภายใน", "Check-in by")}
                className={timeCls}
                value={v.checkIn}
                onChange={(e) => setV({ ...v, checkIn: e.target.value })}
                onBlur={() => v.checkIn !== p.checkIn && save(v, 0)}
              />
              –
              <input
                type="time"
                aria-label={t("อยู่ถึง", "Stay until")}
                className={timeCls}
                value={v.checkOut}
                onChange={(e) => setV({ ...v, checkOut: e.target.value })}
                onBlur={() => v.checkOut !== p.checkOut && save(v, 0)}
              />
            </>
          ) : (
            t("ปิด", "closed")
          )}
        </span>
        <div className="flex items-center border border-edge">
          <button type="button" className="h-[34px] w-[34px] text-[16px]" disabled={v.slots <= 0} onClick={() => save({ ...v, slots: v.slots - 1 })}>
            −
          </button>
          <span className={cn("display min-w-7 text-center text-[18px] leading-[1.1]", v.slots ? "text-ink" : "text-faint")}>{v.slots}</span>
          <button type="button" className="h-[34px] w-[34px] text-[16px]" disabled={v.slots >= 60} onClick={() => save({ ...v, slots: v.slots + 1 })}>
            +
          </button>
        </div>
      </div>
      {err && <span className="text-right text-[11px] font-semibold text-brand">{err}</span>}
    </div>
  );
}

/* ───────── one night ───────── */

function DayPanel({ day, today, maxNight, month, phone }: { day: CalDay; today: string; maxNight: string; month: string; phone?: boolean }) {
  const t = useT();
  const lang = useLang();
  const s = srcOf(day);
  const past = day.night < today;
  const editable = !past && day.night <= maxNight;
  const [f, setF] = useState({ checkIn: day.checkIn, checkOut: day.checkOut, dressCode: day.dressCode });
  const dirty = f.checkIn !== day.checkIn || f.checkOut !== day.checkOut || f.dressCode !== day.dressCode;
  const { pending, err, run } = useAction();
  const value = s === "closed" ? 0 : (day.openSlots ?? day.patternSlots ?? 0);

  const st = past
    ? t("ล็อกแล้ว · ผ่านไปแล้ว", "LOCKED · PAST")
    : day.night === today
      ? t("คืนนี้", "TONIGHT")
      : s === "ov"
        ? t("แก้เฉพาะคืนนี้", "CHANGED THIS NIGHT")
        : s === "pat"
          ? t("ตามรูปแบบ", "FROM PATTERN")
          : s === "closed"
            ? t("ปิด", "CLOSED")
            : t("ยังไม่ตั้ง", "NOT SET");
  const stFg = s === "ov" ? "text-brand" : s === "none" && !past ? "text-warn-ink" : "text-muted";

  const fieldBox = "h-[42px] w-full border border-edge bg-white px-2.5 font-mono text-[14px] font-semibold outline-none focus:border-ink";
  return (
    <div className={cn("flex flex-col border-2 border-brand bg-white", phone ? "gap-2.5 p-3.5" : "gap-3 p-4")}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn("display leading-[1.1]", phone ? "text-[24px]" : "text-[26px]")}>
          {dowLabel(day.dow, lang).toUpperCase()} {day.d} {month}
        </span>
        <span className={cn("font-mono text-[10px] font-semibold", stFg)}>{st}</span>
      </div>
      {day.holiday && <span className="font-mono text-[10.5px] font-medium text-warn-ink">{day.holiday.toUpperCase()}</span>}
      {editable ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-[14px] font-semibold">{t("จำนวนที่ว่าง", "Open slots")}</span>
              <span className="text-[11px] text-muted">
                {day.confirmed
                  ? t(`จองแล้ว ${day.confirmed} — ลดต่ำกว่านี้ไม่ได้`, `${day.confirmed} already booked — can’t go below`)
                  : t("จำนวนคนในชอร์ตลิสต์ PIC เป็นคนกำหนด", "Shortlist size is up to your PIC")}
              </span>
            </div>
            <SlotStepper night={day.night} value={value} min={day.confirmed} size="lg" />
          </div>
          {day.night === today && day.confirmed > 0 && (
            <span className="text-[12px] leading-normal text-muted">
              {t(
                `ยืนยันแล้ว ${day.confirmed} จาก ${value} เพิ่มที่ว่างได้ถึง 20:00 แต่ลดต่ำกว่า ${day.confirmed} ไม่ได้ถ้าไม่ยกเลิกการจองก่อน`,
                `${day.confirmed} of ${value} confirmed. You can add slots until 20:00, but you can’t go below ${day.confirmed} without cancelling a booking first.`,
              )}
            </span>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] font-medium text-muted">{t("เช็กอินภายใน", "CHECK-IN BY")}</span>
              <input type="time" className={fieldBox} value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] font-medium text-muted">{t("อยู่ถึง", "STAY UNTIL")}</span>
              <input type="time" className={fieldBox} value={f.checkOut} onChange={(e) => setF({ ...f, checkOut: e.target.value })} />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] font-medium text-muted">{t("การแต่งกาย · โน้ตถึง KOL", "DRESS CODE · NOTES FOR KOLS")}</span>
            <input
              className={cn(fieldBox, "font-sans text-[13px] font-normal")}
              value={f.dressCode}
              placeholder={t("เช่น ชุดดำทั้งตัว · ห้ามรองเท้าแตะ", "e.g. All black · no sandals")}
              maxLength={300}
              onChange={(e) => setF({ ...f, dressCode: e.target.value })}
            />
          </label>
          {dirty && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => saveNightDetails(day.night, { checkIn: f.checkIn || null, checkOut: f.checkOut || null, dressCode: f.dressCode || null }))}
              className="h-11 bg-ink text-[14px] font-bold text-white"
            >
              {pending ? "…" : t("บันทึกคืนนี้", "Save this night")}
            </button>
          )}
          <div className="grid grid-cols-[1fr_1.4fr] gap-1.5">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => (s === "closed" ? setNightClosed(day.night, false, Math.max(day.patternSlots || 1, day.confirmed)) : setNightClosed(day.night, true)))
              }
              className="h-11 border-[1.5px] border-edge bg-white text-[13px] font-semibold"
            >
              {s === "closed" ? t("เปิดคืนนี้", "Reopen night") : t("ปิดคืนนี้", "Close this night")}
            </button>
            <button type="button" disabled={pending} onClick={() => run(() => backToPattern(day.night))} className="h-11 border-[1.5px] border-ink bg-white text-[13px] font-semibold">
              {t("กลับไปใช้รูปแบบ", "Back to pattern")}
            </button>
          </div>
          {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
        </>
      ) : past ? (
        <span className="text-[13px] leading-normal text-muted">
          {day.hasRow && day.openSlots !== null ? `${day.attended}/${day.openSlots} ${t("มา", "attended")} · ` : ""}
          {t("คืนนี้ผ่านไปแล้วและล็อกแล้ว Full House แก้ไขให้ได้ถ้าจำเป็น", "This night is over and locked. Full House can correct it if needed.")}
        </span>
      ) : (
        <span className="text-[13px] leading-normal text-muted">{t("ตั้งล่วงหน้าได้สูงสุด 2 เดือน", "Slots can be set up to two months ahead.")}</span>
      )}
    </div>
  );
}
