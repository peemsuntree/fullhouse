"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Photo } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { saveRatings } from "@/server/actions/venue";

export type RateRow = { id: string; nick: string; sub: string; photo: string | null; rating: number | null; comment: string };

/** V6 — rate last night's guests 1–5 with an optional comment. */
export function RateNight({ rows, kicker, chips }: { rows: RateRow[]; kicker: string; chips: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, { rating: number | null; comment: string }>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, { rating: r.rating, comment: r.comment }])),
  );
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const rated = rows.filter((r) => vals[r.id]?.rating).length;
  const changed = rows.filter((r) => {
    const v = vals[r.id];
    return v?.rating && (v.rating !== r.rating || v.comment.trim() !== r.comment.trim());
  });

  const save = () => {
    setMsg(null);
    start(async () => {
      const res = await saveRatings(changed.map((r) => ({ bookingId: r.id, rating: vals[r.id].rating!, comment: vals[r.id].comment || null })));
      if (res && "error" in res) setMsg({ ok: false, text: res.error });
      else {
        setMsg({ ok: true, text: t("บันทึกแล้ว ขอบคุณ", "Saved — thank you.") });
        router.refresh();
      }
    });
  };
  const set = (id: string, p: Partial<{ rating: number | null; comment: string }>) => setVals((s) => ({ ...s, [id]: { ...s[id], ...p } }));

  const saveBtn = (cls: string) => (
    <button type="button" disabled={pending || !changed.length} onClick={save} className={cn("display bg-brand text-white disabled:bg-edge", cls)}>
      {pending ? "…" : `${t("บันทึกคะแนน", "SAVE RATINGS")} · ${rated}/${rows.length}`}
    </button>
  );
  const stars = (r: RateRow) => (
    <div className="grid grid-cols-5 gap-1">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = (vals[r.id]?.rating ?? 0) >= n;
        return (
          <button
            key={n}
            type="button"
            aria-label={`${n}`}
            onClick={() => set(r.id, { rating: n })}
            className={cn("display h-[46px] border text-[20px]", on ? "border-brand bg-brand text-white" : "border-line bg-white text-ink")}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
  const comment = (r: RateRow) => (
    <input
      value={vals[r.id]?.comment ?? ""}
      onChange={(e) => set(r.id, { comment: e.target.value })}
      maxLength={500}
      placeholder={t("ความเห็น (ไม่บังคับ)", "Comment (optional)")}
      className="h-[46px] w-full border border-line bg-paper px-3 text-[13px] outline-none placeholder:text-faint focus:border-ink focus:bg-white"
    />
  );

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="label">
            {kicker}
            <span className="hidden lg:inline"> · {t("KOL ไม่เห็นคะแนนรายคน", "KOLS NEVER SEE INDIVIDUAL RATINGS")}</span>
          </div>
          <div className="display text-[44px] leading-none lg:text-[56px]">{t("ให้คะแนนคืนนี้", "RATE THE NIGHT")}</div>
          <div className="mt-1 text-[13px] text-muted lg:hidden">
            {t("ช่วยให้ Full House เลือกคนได้ดีขึ้น KOL ไม่เห็นคะแนนรายคน", "Helps Full House pick better for you. KOLs never see individual ratings.")}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          {chips}
          <div className="hidden lg:block">{saveBtn("h-[52px] px-6 text-[20px]")}</div>
        </div>
      </div>
      {msg && <div className={cn("px-3 py-2 text-[13px] font-semibold", msg.ok ? "bg-ok-soft text-ok-ink" : "bg-brand-soft text-brand")}>{msg.text}</div>}

      {/* phone */}
      <div className="flex flex-col gap-3.5 lg:hidden">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-col gap-2.5 border border-line bg-white p-3.5">
            <div className="flex items-center gap-3">
              <Photo src={r.photo} className="h-12 w-12 flex-none" />
              <div className="flex flex-col gap-0.5">
                <span className="display text-[22px] leading-none">{r.nick}</span>
                <span className="text-[12px] text-muted">{r.sub}</span>
              </div>
            </div>
            {stars(r)}
            {comment(r)}
          </div>
        ))}
      </div>
      {/* desktop */}
      <div className="hidden border border-line bg-white lg:block">
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-[60px_220px_300px_minmax(0,1fr)] items-center gap-5 border-b border-hair px-[18px] py-3.5 last:border-b-0">
            <Photo src={r.photo} className="h-[52px] w-[52px]" />
            <div className="flex flex-col gap-0.5">
              <span className="display text-[24px] leading-none">{r.nick}</span>
              <span className="text-[12px] text-muted">{r.sub}</span>
            </div>
            {stars(r)}
            {comment(r)}
          </div>
        ))}
      </div>

      <div className="lg:hidden">{saveBtn("h-[54px] w-full text-[20px]")}</div>
    </div>
  );
}
