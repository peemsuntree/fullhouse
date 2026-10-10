"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { Photo } from "@/components/ui";
import { Sheet } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { baht, num } from "@/lib/money";
import { decideItem, sendPicksForNight } from "@/server/actions/venue";
import { KolDetail, type CardItem } from "./kol-detail";

type Reason = "not_a_fit" | "not_tonight" | "too_expensive" | "other";
type Dec = { decision: CardItem["decision"]; passReason: string | null };

export type BoardProps = {
  night: string;
  venueNightId: string;
  venueName: string;
  titleDow: string;
  titleRest: string;
  nightLabel: string;
  open: number;
  booked: number;
  budget: { budget: string | null; booked: string; left: string | null };
  items: CardItem[];
  chips: React.ReactNode;
  confirmed?: boolean;
};

export function ShortlistBoard(p: BoardProps) {
  const t = useT();
  const REASONS: { v: Reason; label: string; sub: string }[] = [
    { v: "not_a_fit", label: t("ไม่เหมาะ", "Not a fit"), sub: t("จะไม่ถูกเสนอให้คุณอีก", "Won't be suggested to you again") },
    { v: "not_tonight", label: t("ไม่ใช่คืนนี้", "Not tonight"), sub: t("เสนอได้ในคืนอื่น", "Can be suggested another night") },
    { v: "too_expensive", label: t("แพงไป", "Too expensive"), sub: t("Full House ใช้ปรับลิสต์ครั้งหน้า", "Full House uses this to adjust future lists") },
    { v: "other", label: t("อื่น ๆ", "Other"), sub: t("บอก PIC ของคุณทาง LINE", "Tell your PIC on LINE") },
  ];
  const reasonLabel = (r: string | null) => REASONS.find((x) => x.v === r)?.label ?? "—";

  const base: Record<string, Dec> = Object.fromEntries(p.items.map((i) => [i.id, { decision: i.decision, passReason: i.passReason }]));
  const [dec, setDec] = useOptimistic(base, (s, a: { id: string; d: Dec }) => ({ ...s, [a.id]: a.d }));
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState<CardItem | null>(null);
  const [other, setOther] = useState<{ open: boolean; note: string }>({ open: false, note: "" });
  const [detail, setDetail] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { names: string[]; over: boolean }>(null);

  const d = (i: CardItem) => dec[i.id] ?? { decision: i.decision, passReason: i.passReason };
  const picked = p.items.filter((i) => d(i).decision === "picked");
  const pickedPax = picked.reduce((s, i) => s + i.pax, 0);
  const used = p.booked + pickedPax;
  const total = picked.reduce((s, i) => s + num(i.amount), 0);
  const hasBudget = p.budget.budget !== null;
  const budget = num(p.budget.budget);
  const leftBefore = num(p.budget.left);
  const leftAfter = leftBefore - total;
  const over = hasBudget && leftAfter < 0;
  const bookedPct = hasBudget && budget > 0 ? Math.min(100, (num(p.budget.booked) / budget) * 100) : 0;
  const pickPct = hasBudget && budget > 0 ? Math.max(0, Math.min(100 - bookedPct, (total / budget) * 100)) : 0;
  const people = p.items.length;

  function decide(i: CardItem, decision: "picked" | "passed" | null, reason?: Reason, note?: string) {
    setErr(null);
    start(async () => {
      setDec({ id: i.id, d: { decision, passReason: reason ?? null } });
      const r = await decideItem(i.id, decision, reason, note);
      if (r && "error" in r) setErr(`${i.nick}: ${r.error}`);
    });
  }
  function send() {
    if (!picked.length) return;
    setErr(null);
    const names = picked.map((i) => i.nick);
    start(async () => {
      const r = await sendPicksForNight(p.venueNightId);
      if (r && "error" in r) setErr(r.error);
      else setSent({ names, over: !!r?.overBudget });
    });
  }
  function closeSheet() {
    setSheet(null);
    setOther({ open: false, note: "" });
  }

  const segs = Array.from({ length: Math.max(p.open, used) }, (_, k) => (k < p.booked ? "bg-ink" : k < used ? "bg-brand" : "bg-line"));

  const actionsFor = (i: CardItem, big = false) => {
    const x = d(i);
    if (x.decision === "sent")
      return (
        <div className={cn("col-span-2 flex items-center justify-between border border-line px-3.5", big ? "h-14" : "h-11 lg:h-11")}>
          <span className="text-[13px] text-muted">{t("ส่งแล้ว", "Sent")}</span>
          {i.bookingBadge && <span className={cn("px-2 py-1 font-mono text-[11px] font-semibold", i.bookingBadge.cls)}>{i.bookingBadge.label}</span>}
        </div>
      );
    if (x.decision === "passed")
      return (
        <div className={cn("col-span-2 flex items-center justify-between border border-dashed border-edge px-3.5", big ? "h-14" : "h-[52px] lg:h-11")}>
          <span className="text-[13px] text-muted">
            {t("ผ่าน", "Passed")} · <b className="text-ink">{reasonLabel(x.passReason)}</b>
          </span>
          {x.passReason !== "not_a_fit" && (
            <button type="button" disabled={pending} onClick={() => decide(i, null)} className="py-3 pl-3 font-mono text-[12px] font-semibold text-brand lg:text-[11px]">
              {t("ยกเลิก", "UNDO")}
            </button>
          )}
        </div>
      );
    const isPicked = x.decision === "picked";
    const dis = !isPicked && used + i.pax > p.open;
    const h = big ? "h-14 text-[22px]" : "h-[52px] text-[20px] lg:h-11 lg:text-[17px]";
    return (
      <>
        <button type="button" disabled={pending} onClick={() => setSheet(i)} className={cn("display border-[1.5px] border-edge bg-white text-ink", h)}>
          {t("ผ่าน", "PASS")}
        </button>
        <button
          type="button"
          disabled={pending || dis}
          onClick={() => decide(i, isPicked ? null : "picked")}
          className={cn(
            "display border-[1.5px]",
            h,
            isPicked ? "border-brand bg-white text-brand" : dis ? "border-line bg-hair text-faint" : "border-brand bg-brand text-white",
          )}
        >
          {isPicked
            ? t("✓ เลือกแล้ว", "✓ PICKED")
            : dis
              ? t("ที่ว่างไม่พอ", "NOT ENOUGH SLOTS")
              : big
                ? `${t("เลือก", "PICK")} · ${i.price}`
                : i.pax > 1
                  ? `${t("เลือก", "PICK")} · ${i.pax} ${t("ที่", "SLOTS")}`
                  : t("เลือก", "PICK")}
        </button>
      </>
    );
  };

  const pickNo = (i: CardItem) => String(picked.findIndex((x) => x.id === i.id) + 1).padStart(2, "0");
  const detailItem = p.items.find((i) => i.id === detail) ?? null;

  const card = (i: CardItem) => {
    const x = d(i);
    const isPicked = x.decision === "picked";
    const dis = x.decision !== "sent" && !isPicked && x.decision !== "passed" && used + i.pax > p.open;
    const op = x.decision === "passed" ? "opacity-40" : dis ? "opacity-55" : "";
    return (
      <div key={i.id} className={cn("relative flex flex-col border-2 bg-white", isPicked ? "border-brand" : "border-line")}>
        <button type="button" onClick={() => setDetail(i.id)} className={cn("grid h-[240px] grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 text-left lg:h-[220px]", op)}>
          <Photo src={i.photos[0]} label={t("รูป 1", "KOL PHOTO 1")} className="row-span-2 h-full" />
          <Photo src={i.photos[1]} label={t("รูป 2", "PHOTO 2")} className="h-full" />
          <Photo src={i.photos[2]} label={t("รูป 3", "PHOTO 3")} className="h-full" />
        </button>
        {isPicked && <div className="display absolute left-3 top-3 bg-brand px-2.5 py-1 text-[20px] leading-[1.1] text-white lg:left-2.5 lg:top-2.5 lg:text-[18px]">{t("เลือก", "PICKED")} · {pickNo(i)}</div>}
        {x.decision === "sent" && i.bookingBadge && (
          <div className={cn("absolute left-3 top-3 px-2 py-1 font-mono text-[11px] font-semibold", i.bookingBadge.cls)}>{i.bookingBadge.label}</div>
        )}
        {i.kind === "F&F" && <div className="absolute right-3 top-3 bg-ink px-2 py-1 font-mono text-[11px] font-semibold text-white lg:right-2.5 lg:top-2.5 lg:text-[10px]">F&amp;F {t("แขก", "GUEST")}</div>}
        <div className={cn("flex flex-col gap-3 px-4 pb-3 pt-3.5 lg:gap-2.5 lg:px-3.5 lg:pt-3", op)}>
          <div className="flex items-end justify-between gap-3">
            <button type="button" onClick={() => setDetail(i.id)} className="flex min-w-0 flex-col gap-1 text-left">
              <span className="display break-words text-[34px] leading-[0.95] lg:text-[30px]">{i.nick}</span>
              <span className="text-[13px] text-muted lg:text-[12px]">{i.typeLine}</span>
              {i.igHandle && <span className="font-mono text-[12px] font-medium text-ink lg:text-[11px]">@{i.igHandle}</span>}
            </button>
            <div className="flex flex-none flex-col items-end gap-0.5">
              <span className="font-mono text-[10px] font-medium text-muted lg:hidden">{t("ราคาของคุณ", "YOUR PRICE")}</span>
              <span className="display text-[28px] leading-none lg:text-[26px]">{i.price}</span>
            </div>
          </div>
          <div className="grid grid-cols-3 border-y border-line">
            <Fact l={t("ผู้ติดตาม", "FOLLOWERS")} v={i.followers} />
            <Fact l={t("มาที่นี่", "NIGHTS HERE")} v={i.nightsHere ? `${i.nightsHere}×` : t("ครั้งแรก", "First")} border />
            <Fact l={t("คะแนนของคุณ", "YOUR RATING")} v={i.rating ?? "—"} border />
          </div>
        </div>
        {i.pax > 1 && (
          <div className={cn("flex items-center gap-1.5 px-4 pb-3 lg:px-3.5 lg:pb-2.5", op)}>
            <span className="mr-0.5 font-mono text-[10px] font-semibold">
              {i.pax} PAX · {t("มาพร้อม", "COMING WITH")}
            </span>
            {Array.from({ length: i.pax - 1 }, (_, k) => (
              <div key={k} className="relative h-[50px] w-10 border border-edge lg:h-[43px] lg:w-[34px]">
                <Photo src={i.guests[k] ?? null} className="absolute inset-0" />
                {!i.guests[k] && <span className="absolute inset-x-0 bottom-0.5 text-center font-mono text-[9px] font-semibold text-muted">+{k + 1}</span>}
              </div>
            ))}
          </div>
        )}
        <div className="mt-auto grid grid-cols-[1fr_1.4fr] gap-2 px-4 pb-4 lg:gap-1.5 lg:px-3.5 lg:pb-3.5">{actionsFor(i)}</div>
      </div>
    );
  };

  const errBar = err ? <div className="bg-brand-soft px-3 py-2 text-[12px] font-semibold text-brand">{err}</div> : null;
  const overNote = over ? (
    <div className="text-[12px] text-warn-ink">
      {t("เกินงบสัปดาห์นี้", "Over this week's budget by")} {baht(-leftAfter)} — {t("ยังส่งได้", "you can still send.")}
    </div>
  ) : null;
  const sendBtn = (cls: string) => (
    <button type="button" disabled={pending || !picked.length} onClick={send} className={cn("display text-white", picked.length ? "bg-brand" : "bg-edge", cls)}>
      {pending ? "…" : t("ส่งตัวเลือก →", "SEND PICKS →")}
    </button>
  );

  return (
    <>
      <div className="grid gap-4 pb-[150px] lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6 lg:pb-0">
        <div className="flex min-w-0 flex-col gap-3.5 lg:gap-[18px]">
          <div className="flex items-center justify-between lg:hidden">
            <Link href="/venue" className="font-mono text-[12px] font-medium text-muted">
              ← {t("หน้าหลัก", "HOME")}
            </Link>
            <span className="border border-edge bg-white px-2.5 py-[7px] font-mono text-[11px] font-medium uppercase">{p.venueName}</span>
          </div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="font-mono text-[11px] font-medium tracking-[.08em] text-muted">
                {t("ชอร์ตลิสต์ · คัดโดย FULL HOUSE", "SHORTLIST · CURATED BY FULL HOUSE")}
                <span className="hidden lg:inline"> · {t("เปิดจนกว่าคุณจะส่งตัวเลือก", "OPEN UNTIL YOU SEND PICKS")}</span>
              </div>
              <div className="display mt-1 text-[52px] leading-[1.05] lg:text-[64px] lg:leading-[1.1]">
                {p.titleDow} <span className="text-brand">{p.titleRest}</span>
              </div>
              <div className="mt-1 text-[13px] text-muted lg:hidden">
                {people} {p.confirmed ? t("คน · ส่งตัวเลือกแล้ว", "people · picks sent") : t("คน · เปิดจนกว่าคุณจะส่งตัวเลือก", "people · open until you send picks")}
              </div>
            </div>
            {p.chips}
          </div>
          {/* phone stats */}
          <div className="grid grid-cols-2 gap-px border border-line bg-line lg:hidden">
            <div className="flex flex-col gap-2 bg-white p-3">
              <span className="font-mono text-[10px] font-medium text-muted">{t("ที่ว่าง", "SLOTS")}</span>
              <span className="display text-[28px] leading-none">
                {used}
                <span className="text-faint"> / {p.open}</span>
              </span>
              <div className="flex gap-[3px]">
                {segs.map((c, k) => (
                  <div key={k} className={cn("h-1.5 flex-1", c)} />
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2 bg-white p-3">
              <span className="font-mono text-[10px] font-medium text-muted">{t("งบสัปดาห์คงเหลือ", "WEEK BUDGET LEFT")}</span>
              <span className={cn("display text-[28px] leading-none", over ? "text-warn-ink" : "text-ink")}>{hasBudget ? baht(Math.max(leftAfter, 0)) : "—"}</span>
              <div className="flex h-1.5 bg-hair">
                <div className="bg-ink" style={{ width: `${bookedPct}%` }} />
                <div className="bg-brand" style={{ width: `${pickPct}%` }} />
              </div>
            </div>
          </div>
          <div className="lg:hidden">{errBar}</div>
          <div className="grid gap-3.5 lg:grid-cols-2 xl:grid-cols-3">{p.items.map(card)}</div>
        </div>

        {/* desktop tray */}
        <div className="sticky top-7 hidden flex-col border-2 border-ink bg-white lg:flex">
          <div className="flex items-baseline justify-between border-b border-line p-4">
            <span className="display text-[28px]">
              {picked.length} {t("เลือกแล้ว", "PICKED")}
            </span>
            <span className="font-mono text-[12px] font-medium text-muted">
              {used}/{p.open} {t("ที่", "SLOTS")}
            </span>
          </div>
          <div className="flex gap-1 border-b border-line px-4 py-3">
            {segs.map((c, k) => (
              <div key={k} className={cn("h-2 flex-1", c)} />
            ))}
          </div>
          {picked.map((i) => (
            <div key={i.id} className="flex items-center justify-between border-b border-hair px-4 py-3">
              <span className="display text-[22px]">{i.nick}</span>
              <span className="font-mono text-[13px] font-semibold">{i.price}</span>
            </div>
          ))}
          <div className="flex flex-col gap-2.5 p-4">
            <div className="flex justify-between text-[14px]">
              <span className="text-muted">{t("รวม", "Total")}</span>
              <span className="font-mono font-semibold">{baht(total)}</span>
            </div>
            {hasBudget && (
              <>
                <div className="flex justify-between text-[14px]">
                  <span className="text-muted">{t("งบสัปดาห์คงเหลือหลังส่ง", "Week budget left after")}</span>
                  <span className={cn("font-mono font-semibold", over ? "text-warn-ink" : "text-ink")}>{baht(Math.max(leftAfter, 0))}</span>
                </div>
                <div className="flex h-2 bg-hair">
                  <div className="bg-ink" style={{ width: `${bookedPct}%` }} />
                  <div className="bg-brand" style={{ width: `${pickPct}%` }} />
                </div>
              </>
            )}
            {overNote}
            {errBar}
            {sendBtn("mt-1 h-14 text-[22px]")}
            <span className="text-[12px] leading-normal text-muted">
              {t("PIC ของคุณจะยืนยันแต่ละคนกับ KOL", "Your PIC confirms each pick with the KOL.")}
            </span>
          </div>
        </div>
      </div>

      {/* phone tray */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t-[3px] border-brand bg-white px-4 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 lg:hidden">
        {overNote}
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="display text-[26px] leading-none">
              {picked.length} {t("เลือกแล้ว", "PICKED")}
            </span>
            <span className="font-mono text-[12px] font-medium text-muted">
              {baht(total)} · {used}/{p.open} {t("ที่", "slots")}
            </span>
          </div>
          {sendBtn("h-[54px] px-5 text-[20px]")}
        </div>
      </div>

      <Sheet open={!!sheet} onClose={closeSheet} title={t("ทำไมถึงผ่าน?", "WHY PASS?")}>
        {sheet && (
          <div className="flex flex-col gap-2">
            <span className="display mb-1.5 text-[34px] leading-none lg:text-[36px]">{sheet.nick}</span>
            {REASONS.map((r) => (
              <button
                key={r.v}
                type="button"
                onClick={() => {
                  if (r.v === "other") return setOther({ ...other, open: true });
                  decide(sheet, "passed", r.v);
                  closeSheet();
                }}
                className={cn("flex min-h-14 flex-col gap-0.5 border border-line bg-paper px-3.5 py-2.5 text-left", r.v === "other" && other.open && "border-ink")}
              >
                <span className="text-[15px] font-semibold">{r.label}</span>
                <span className="text-[12px] text-muted">{r.sub}</span>
              </button>
            ))}
            {other.open && (
              <div className="flex flex-col gap-2">
                <textarea
                  value={other.note}
                  onChange={(e) => setOther({ ...other, note: e.target.value })}
                  maxLength={500}
                  placeholder={t("โน้ตถึง PIC (ไม่บังคับ)", "Note for your PIC (optional)")}
                  className="min-h-[72px] border-[1.5px] border-edge px-3 py-2 text-[14px] outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={() => {
                    decide(sheet, "passed", "other", other.note);
                    closeSheet();
                  }}
                  className="display h-12 bg-ink text-[18px] text-white"
                >
                  {t("ผ่าน", "PASS")}
                </button>
              </div>
            )}
            <button type="button" onClick={closeSheet} className="h-12 font-mono text-[12px] font-medium text-muted">
              {t("ยกเลิก", "CANCEL")}
            </button>
          </div>
        )}
      </Sheet>

      {detailItem && (
        <KolDetail item={detailItem} nightLabel={p.nightLabel} onClose={() => setDetail(null)} actions={actionsFor(detailItem, true)} />
      )}

      {sent && (
        <div className="fixed inset-0 z-50 flex flex-col justify-between bg-brand px-6 pb-9 pt-16 text-white lg:items-center lg:justify-center lg:gap-10">
          <div className="flex w-full max-w-[520px] flex-col gap-3.5">
            <span className="font-mono text-[11px] font-medium">
              {p.nightLabel.split(" · ")[0]} · {p.venueName.toUpperCase()}
            </span>
            <span className="display text-[84px] leading-[0.88]">
              {t("ส่งแล้ว", "PICKS")}
              <br />
              {t("เรียบร้อย", "SENT.")}
            </span>
            <span className="text-[15px] leading-normal">
              {t("PIC กำลังยืนยันกับ KOL ทีละคน คุณจะได้รับข้อความ LINE เมื่อมีการตอบกลับ", "Your PIC is confirming each one with the KOL. You'll get a LINE message as they come back.")}
            </span>
            {sent.over && <span className="text-[13px] font-semibold">{t("เกินงบสัปดาห์นี้แล้ว", "This week is now over budget.")}</span>}
            <div className="border-t border-white/50">
              {sent.names.map((n) => (
                <div key={n} className="flex justify-between border-b border-white/50 py-2.5">
                  <span className="display text-[22px]">{n}</span>
                  <span className="self-center font-mono text-[12px] font-medium">{t("รอยืนยัน", "REQUESTED")}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex w-full max-w-[520px] flex-col gap-2">
            <Link href={`/venue/requests?night=${p.night}`} className="display flex h-[54px] items-center justify-center bg-white text-[20px] text-brand">
              {t("ดูคำขอ", "SEE REQUESTS")}
            </Link>
            <button type="button" onClick={() => setSent(null)} className="h-11 font-mono text-[12px] font-medium text-white/80">
              {t("กลับไปที่ชอร์ตลิสต์", "BACK TO THE SHORTLIST")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Fact({ l, v, border }: { l: string; v: string; border?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-0.5 py-2 lg:py-[7px]", border && "border-l border-line pl-2.5 lg:pl-2")}>
      <span className="font-mono text-[10px] font-medium text-muted lg:text-[9.5px]">{l}</span>
      <span className="font-mono text-[15px] font-semibold lg:text-[13px]">{v}</span>
    </div>
  );
}
