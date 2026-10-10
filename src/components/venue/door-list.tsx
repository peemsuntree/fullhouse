"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { doorCheckOut, doorMark, doorUndo } from "@/server/actions/venue";

export type DoorRow = {
  id: string;
  nick: string;
  handle: string | null;
  kind: "KOL" | "F&F";
  pax: number;
  photo: string | null;
  state: "wait" | "in" | "out" | "noshow" | "noentry";
  badge: string;
  badgeCls: string;
  review: boolean;
  canUndo: boolean;
};

/** V5 — tonight's guest list for owners/managers: check in, no-show, check out. No prices. */
export function DoorList({ rows, title, sub, total }: { rows: DoorRow[]; title: string; sub: string; total: number }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null);
  const [, start] = useTransition();
  const inside = rows.filter((r) => r.state === "in").length;
  const qq = q.trim().toLowerCase().replace(/^@/, "");
  const shown = qq ? rows.filter((r) => r.nick.toLowerCase().includes(qq) || (r.handle ?? "").toLowerCase().includes(qq)) : rows;

  const run = (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    setErr(null);
    start(async () => {
      const r = (await fn()) as { error?: string } | undefined;
      if (r && "error" in r && r.error) setErr({ id, msg: r.error });
      else router.refresh();
      setBusy(null);
    });
  };

  const actions = (r: DoorRow, big: boolean) => {
    const h = big ? "h-[50px] text-[18px]" : "h-[46px] text-[17px]";
    const dis = busy === r.id;
    return (
      <div className="flex flex-col gap-1">
        {r.state === "wait" && (
          <div className="grid grid-cols-[1.6fr_1fr] gap-2 lg:grid-cols-[1.5fr_1fr] lg:gap-1.5">
            <button type="button" disabled={dis} onClick={() => run(r.id, () => doorMark(r.id, "attended"))} className={cn("display bg-ok text-white", h)}>
              {t("เช็กอิน", "CHECK IN")}
            </button>
            <button type="button" disabled={dis} onClick={() => run(r.id, () => doorMark(r.id, "no_show"))} className={cn("display border-[1.5px] border-edge bg-white text-ink", h)}>
              {t("ไม่มา", "NO-SHOW")}
            </button>
          </div>
        )}
        {r.state === "in" && (
          <button type="button" disabled={dis} onClick={() => run(r.id, () => doorCheckOut(r.id))} className={cn("display w-full bg-ink text-white", h)}>
            {t("เช็กเอาต์", "CHECK OUT")}
          </button>
        )}
        {r.canUndo && r.state !== "wait" && (
          <button type="button" disabled={dis} onClick={() => run(r.id, () => doorUndo(r.id))} className="self-end font-mono text-[11px] font-semibold text-muted hover:text-ink">
            {t("ยกเลิกการบันทึก", "UNDO")}
          </button>
        )}
        {err?.id === r.id && <span className="text-[12px] font-semibold text-brand">{err.msg}</span>}
      </div>
    );
  };

  const search = (
    <label className="flex h-12 items-center gap-2.5 border border-line bg-white px-3.5 lg:w-[320px]">
      <span className="text-muted">⌕</span>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("ค้นหาชื่อเล่นหรือ IG", "Search nickname or IG")}
        className="w-full bg-transparent text-[15px] outline-none placeholder:text-faint"
      />
    </label>
  );
  const counter = (
    <div className="text-right">
      <div className="font-mono text-[10px] font-medium text-muted">{t("อยู่ข้างใน", "INSIDE")}</div>
      <div className="display mt-1 text-[64px] leading-none">
        {inside}
        <span className="text-brand">/</span>
        {total}
      </div>
    </div>
  );

  return (
    <>
      {/* phone */}
      <div className="-mx-4 -mt-3 flex flex-col lg:hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 pb-3.5 pt-2">
          <div className="flex items-end justify-between">
            <div>
              <div className="label">{title}</div>
              <div className="display text-[40px] leading-none">{t("คืนนี้", "TONIGHT")}</div>
              <div className="text-[12px] text-muted">{sub}</div>
            </div>
            {counter}
          </div>
          {search}
        </div>
        {shown.map((r) => (
          <div key={r.id} className="flex flex-col gap-2.5 border-b border-line bg-white px-4 py-3.5">
            <div className="flex items-center gap-3">
              <Photo src={r.photo} className="h-11 w-11 flex-none" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="display text-[22px] leading-none">{r.nick}</span>
                  <span className="border border-ink px-[5px] py-0.5 font-mono text-[10px] font-semibold">{r.kind}</span>
                </div>
                <span className="font-mono text-[12px] font-medium text-muted">
                  {r.handle ? `@${r.handle} · ` : ""}pax {r.pax}
                </span>
              </div>
              <div className="flex flex-none flex-col items-end gap-1">
                <span className={cn("px-2 py-1 font-mono text-[11px] font-semibold", r.badgeCls)}>{r.badge}</span>
                {r.review && <span className="font-mono text-[9.5px] font-semibold text-warn-ink">{t("FH กำลังตรวจสอบ", "FH REVIEWING")}</span>}
              </div>
            </div>
            {actions(r, true)}
          </div>
        ))}
        {shown.length === 0 && <div className="px-4 py-6 text-[13px] text-muted">{q ? t("ไม่พบชื่อนี้ในรายชื่อคืนนี้", "No one on tonight's list matches.") : t("ยังไม่มีแขกคืนนี้", "No guests on tonight's list yet.")}</div>}
        <div className="p-4 text-[12px] leading-normal text-muted">
          {t("PIC ของคุณเห็นรายชื่อเดียวกัน ถ้าคุณกับ PIC บันทึกไม่ตรงกัน Full House จะตรวจสอบ", "Your PIC sees the same list. If you and the PIC record different results, Full House reviews it.")}
        </div>
      </div>

      {/* desktop */}
      <div className="hidden flex-col gap-[18px] lg:flex">
        <div className="flex items-end justify-between gap-5">
          <div>
            <div className="label">
              {title} · {sub.toUpperCase()}
            </div>
            <div className="display text-[56px] leading-none">{t("คืนนี้", "TONIGHT")}</div>
          </div>
          <div className="flex items-end gap-4">
            {search}
            {counter}
          </div>
        </div>
        <div className="border border-line bg-white">
          <div className="grid grid-cols-[60px_minmax(0,1fr)_90px_minmax(0,1fr)_80px_200px_320px] gap-4 border-b border-line px-[18px] py-2.5 font-mono text-[10.5px] font-medium text-muted">
            <span />
            <span>{t("แขก", "GUEST")}</span>
            <span>{t("ประเภท", "TYPE")}</span>
            <span>IG</span>
            <span>PAX</span>
            <span>{t("สถานะ", "STATUS")}</span>
            <span />
          </div>
          {shown.map((r) => (
            <div key={r.id} className="grid grid-cols-[60px_minmax(0,1fr)_90px_minmax(0,1fr)_80px_200px_320px] items-center gap-4 border-b border-hair px-[18px] py-3 last:border-b-0">
              <Photo src={r.photo} className="h-12 w-12" />
              <span className="display text-[24px]">{r.nick}</span>
              <span className="justify-self-start border border-ink px-[7px] py-[3px] font-mono text-[11px] font-semibold">{r.kind}</span>
              <span className="truncate font-mono text-[13px] font-medium text-muted">{r.handle ? `@${r.handle}` : "—"}</span>
              <span className="font-mono text-[14px] font-semibold">{r.pax}</span>
              <div className="flex flex-col items-start gap-1">
                <span className={cn("px-[9px] py-[5px] font-mono text-[11px] font-semibold", r.badgeCls)}>{r.badge}</span>
                {r.review && <span className="font-mono text-[10px] font-semibold text-warn-ink">{t("FH กำลังตรวจสอบ", "FULL HOUSE REVIEWING")}</span>}
              </div>
              {actions(r, false)}
            </div>
          ))}
          {shown.length === 0 && <div className="px-[18px] py-6 text-[13px] text-muted">{q ? t("ไม่พบชื่อนี้ในรายชื่อคืนนี้", "No one on tonight's list matches.") : t("ยังไม่มีแขกคืนนี้", "No guests on tonight's list yet.")}</div>}
        </div>
        <span className="text-[13px] text-muted">
          {t("PIC ของคุณเห็นรายชื่อเดียวกัน ถ้าคุณกับ PIC บันทึกไม่ตรงกัน Full House จะตรวจสอบ", "Your PIC sees the same list. If you and the PIC record different results, Full House reviews it.")}
        </span>
      </div>
    </>
  );
}
