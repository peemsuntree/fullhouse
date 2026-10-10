"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Toggle } from "@/components/ui/client";
import { useLang, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { doorNoEntry } from "@/server/actions/door";
import { NO_ENTRY_REASONS } from "./bits";
import type { DoorGuest, NoEntryReason } from "./types";

/**
 * No-entry form (H1): pick one of 5 reasons, two toggles, confirm.
 * "Don't send to this venue again" defaults on and is forced on for face / drunk.
 * "Report to Full House" defaults on for ID / face.
 */
export function NoEntryForm({ g, venueName, onDone }: { g: DoorGuest; venueName: string; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [reason, setReason] = useState<NoEntryReason | null>(null);
  const [note, setNote] = useState("");
  const [block, setBlock] = useState(true);
  const [report, setReport] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const forced = reason === "face" || reason === "drunk";

  function pick(r: NoEntryReason) {
    setReason(r);
    setReport(r === "id" || r === "face");
    if (r === "face" || r === "drunk") setBlock(true);
  }

  function confirm() {
    if (!reason) return setErr(t("เลือกเหตุผลก่อน", "Pick a reason first"));
    if (reason === "other" && !note.trim()) return setErr(t("เขียนโน้ตถึง Full House", "Add a note for Full House"));
    setErr(null);
    start(async () => {
      const r = await doorNoEntry(g.id, { reason, note: note.trim() || null, blockHere: forced || block, reportForBlacklist: report });
      if (r && typeof r === "object" && "error" in r && r.error) return setErr(r.error);
      router.refresh();
      onDone();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="display text-[36px] leading-none">{g.nickname}</div>
      <div className="label" style={{ fontSize: 10.5 }}>
        {t("ทำไม? · เลือกหนึ่งข้อ", "WHY? · PICK ONE")}
      </div>
      <div className="flex flex-col gap-1.5">
        {NO_ENTRY_REASONS.map((r) => {
          const on = reason === r.value;
          const [a, b] = lang === "th" ? r.th : r.en;
          return (
            <button
              key={r.value}
              type="button"
              onClick={() => pick(r.value)}
              className={cn("flex flex-col items-start gap-0.5 border px-3.5 py-2.5 text-left", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}
            >
              <span className="text-[15px] font-semibold">{a}</span>
              <span className={cn("text-[12px]", on ? "text-white/75" : "text-muted")}>{b}</span>
            </button>
          );
        })}
      </div>
      {reason && (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder={reason === "other" ? t("โน้ตถึง Full House (ต้องกรอก)", "Note for Full House (required)") : t("โน้ต (ไม่บังคับ)", "Note (optional)")}
          className="min-h-[64px] w-full border-[1.5px] border-edge bg-white px-3 py-2 text-[14px] outline-none placeholder:text-faint focus:border-ink"
        />
      )}
      <div className="flex items-start gap-3 bg-paper p-3">
        <div className="flex-1">
          <div className="text-[14px] font-semibold">{t("ไม่ต้องส่งมาร้านนี้อีก", "Don't send to this venue again")}</div>
          <div className="text-[12px] leading-snug text-muted">
            {t(
              `บล็อกเฉพาะร้านนี้ · ตัวสร้าง shortlist ของ Full House จะซ่อนคนนี้จาก ${venueName} · ปลดได้โดย founder เท่านั้น`,
              `Blocked here only. Full House's shortlist builder hides them for ${venueName}. Only a founder can lift it.`,
            )}
          </div>
        </div>
        <Toggle on={forced || block} onChange={setBlock} disabled={forced} />
      </div>
      <div className="flex items-start gap-3 bg-paper p-3">
        <div className="flex-1">
          <div className="text-[14px] font-semibold">{t("รายงาน Full House", "Report to Full House")}</div>
          <div className="text-[12px] leading-snug text-muted">
            {t("ให้ founder พิจารณาแบล็คลิสต์ทุกร้าน คุณจะไม่เห็นผลลัพธ์", "Ask founders to review for a blacklist across all venues. You won't see the outcome.")}
          </div>
        </div>
        <Toggle on={report} onChange={setReport} />
      </div>
      {err && <div className="bg-brand-soft px-3 py-2 text-[13px] font-semibold text-brand">{err}</div>}
      <button type="button" onClick={confirm} disabled={pending} className="display h-[54px] w-full bg-brand text-[20px] text-white disabled:opacity-50">
        {pending ? "…" : t("ยืนยันไม่ให้เข้า", "CONFIRM NO ENTRY")}
      </button>
      <div className="text-[12px] leading-snug text-muted">
        {t(
          "ไม่คิดเงิน ไม่จ่ายเงิน · บันทึกชื่อและเวลาของคุณ · PIC ได้รับแจ้งทันที",
          "Not charged, not paid. Logged with your name and time. Your PIC is notified now.",
        )}
      </div>
    </div>
  );
}
