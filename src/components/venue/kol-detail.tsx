"use client";
import { useEffect, useState } from "react";
import { Photo } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";

export type CardItem = {
  id: string;
  personId: string;
  nick: string;
  kind: "KOL" | "F&F";
  typeLine: string;
  followers: string;
  nightsHere: number;
  lastHere: string | null;
  rating: string | null;
  /** formatted price ("฿3,500" / "No charge") */
  price: string;
  /** numeric venue price for totals */
  amount: string;
  pax: number;
  decision: "picked" | "passed" | "sent" | null;
  passReason: string | null;
  photos: (string | null)[];
  guests: (string | null)[];
  bookingStatus: string | null;
  bookingBadge: { label: string; cls: string } | null;
  igHandle: string | null;
  history: { night: string; stars: number | null; note: string | null }[];
};

function stars(n: number | null) {
  if (!n) return "—";
  return "★".repeat(n) + "☆".repeat(5 - n);
}

/** V3 — KOL card detail: full sheet on phone, modal over the shortlist on desktop. */
export function KolDetail({
  item,
  nightLabel,
  onClose,
  actions,
}: {
  item: CardItem;
  nightLabel: string;
  onClose: () => void;
  actions: React.ReactNode;
}) {
  const t = useT();
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const facts = (
    <div className="grid grid-cols-3 gap-px border border-line bg-line">
      <div className="flex flex-col gap-0.5 bg-white p-3">
        <span className="font-mono text-[10px] font-medium text-muted">{t("ผู้ติดตาม", "FOLLOWERS")}</span>
        <span className="display text-[24px] lg:text-[26px]">{item.followers}</span>
      </div>
      <div className="flex flex-col gap-0.5 bg-white p-3">
        <span className="font-mono text-[10px] font-medium text-muted">{t("มาที่นี่", "NIGHTS HERE")}</span>
        <span className="display text-[24px] lg:text-[26px]">{item.nightsHere}</span>
        <span className="text-[11px] text-faint">{item.lastHere ? `${t("ล่าสุด", "last")} ${item.lastHere}` : t("ครั้งแรก", "first time")}</span>
      </div>
      <div className="flex flex-col gap-0.5 bg-white p-3">
        <span className="font-mono text-[10px] font-medium text-muted">{t("คะแนนเฉลี่ย", "AVG RATING")}</span>
        <span className="display text-[24px] lg:text-[26px]">{item.rating ?? "—"}</span>
        <span className="text-[11px] text-faint">{t("จากทีมของคุณ", "from your team")}</span>
      </div>
    </div>
  );
  const ig = (
    <div className="flex items-center gap-2.5 border border-line bg-white px-3.5 py-3 text-[13px] text-muted">
      <span className="border border-ink px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">IG</span>
      {item.igHandle ? <span className="font-mono font-semibold text-ink">@{item.igHandle}</span> : t("จะเห็น IG เมื่อการจองได้รับการยืนยัน", "Handle appears once the booking is confirmed.")}
    </div>
  );
  const history = item.history.length ? (
    <div className="flex flex-col gap-2">
      <span className="display text-[20px]">{t("คืนที่ผ่านมากับคุณ", "YOUR PAST NIGHTS")}</span>
      <div className="border border-line bg-white">
        {item.history.map((h) => (
          <div key={h.night} className="flex flex-col gap-1 border-b border-hair px-3.5 py-2.5 last:border-b-0">
            <div className="flex justify-between gap-3">
              <span className="font-mono text-[12px] font-semibold">{h.night}</span>
              <span className="flex-none tracking-[2px] text-brand">{stars(h.stars)}</span>
            </div>
            {h.note && <span className="text-[13px] text-muted">{h.note}</span>}
          </div>
        ))}
      </div>
    </div>
  ) : null;
  const head = (big: boolean) => (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <div className={cn("display break-words leading-[0.95]", big ? "text-[72px]" : "text-[52px]")}>{item.nick}</div>
        <div className="mt-1 text-[14px] text-muted lg:text-[15px]">{item.typeLine}</div>
      </div>
      <div className="flex-none text-right">
        <div className="font-mono text-[10px] font-medium text-muted">{t("ราคาของคุณ", "YOUR PRICE")}</div>
        <div className={cn("display leading-none", big ? "text-[40px]" : "text-[34px]")}>{item.price}</div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 lg:flex lg:items-center lg:justify-center lg:bg-[rgba(20,17,17,.45)] lg:p-6" onClick={onClose} role="dialog" aria-modal="true">
      {/* phone */}
      <div className="flex h-full flex-col bg-paper lg:hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex-1 overflow-y-auto pb-6">
          <div className="relative h-[440px]">
            <div
              className="flex h-full snap-x snap-mandatory overflow-x-auto"
              onScroll={(e) => setIdx(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
            >
              {item.photos.map((p, i) => (
                <Photo key={i} src={p} label={`${t("รูป", "PHOTO")} ${i + 1}`} className="h-full w-full flex-none snap-start" />
              ))}
            </div>
            <div className="pointer-events-none absolute inset-x-4 top-4 flex justify-between">
              <button type="button" onClick={onClose} aria-label="Back" className="pointer-events-auto flex h-11 w-11 items-center justify-center bg-white text-[18px]">
                ←
              </button>
              <span className="self-center bg-white px-2.5 py-1.5 font-mono text-[12px] font-semibold">
                {idx + 1} / {item.photos.length}
              </span>
            </div>
            <div className="absolute bottom-3.5 right-4 flex gap-1">
              {item.photos.map((_, i) => (
                <div key={i} className={cn("h-1 w-[22px]", i === idx ? "bg-ink" : "bg-edge")} />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-4 p-4">
            {head(false)}
            {facts}
            {ig}
            {history}
          </div>
        </div>
        <div className="grid grid-cols-[1fr_1.5fr] gap-2 border-t border-line bg-white px-4 pb-7 pt-3">{actions}</div>
      </div>

      {/* desktop */}
      <div className="hidden max-h-full w-[1040px] max-w-full grid-cols-[520px_minmax(0,1fr)] overflow-hidden bg-paper lg:grid" onClick={(e) => e.stopPropagation()}>
        <div className="grid h-[660px] grid-rows-[1fr_120px] gap-1">
          <Photo src={item.photos[idx]} label={`${t("รูป", "KOL PHOTO")} ${idx + 1} / ${item.photos.length}`} className="h-full" />
          <div className="grid grid-cols-3 gap-1">
            {item.photos.map((p, i) => (
              <button key={i} type="button" onClick={() => setIdx(i)} className={cn("relative", i === idx && "outline-2 -outline-offset-2 outline-ink")}>
                <Photo src={p} className="absolute inset-0" />
              </button>
            ))}
          </div>
        </div>
        <div className="flex max-h-[660px] flex-col gap-[18px] overflow-y-auto p-7">
          <div className="flex justify-between">
            <span className="label">{nightLabel}</span>
            <button type="button" onClick={onClose} aria-label="Close" className="text-[20px] leading-none">
              ✕
            </button>
          </div>
          {head(true)}
          {facts}
          {history}
          {ig}
          <div className="mt-auto grid grid-cols-[1fr_1.5fr] gap-2">{actions}</div>
        </div>
      </div>
    </div>
  );
}
