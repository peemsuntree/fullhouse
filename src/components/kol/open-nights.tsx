"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/client";
import { applyNights, withdrawApplication, type NightPick } from "@/server/actions/kol";
import { useT } from "@/lib/i18n/client";
import { baht } from "@/lib/money";
import { cn } from "@/lib/cn";
import { BottomBar, kolInput } from "./ui";
import { UploadTile, type Uploaded } from "./upload";

export type OpenNight = {
  id: string;
  night: string;
  dow: string;
  tonight: boolean;
  day: number;
  venue: string;
  area: string;
  sub: string;
  pay: string | null;
  left: number;
  thisWeek: boolean;
  app: { id: string; status: "pending" | "approved" | "declined" | "withdrawn"; pax: number; reason: string | null } | null;
  bookingId: string | null;
  busyElsewhere: boolean;
};

type Guest = { nickname: string; igHandle: string; photo: Uploaded | null };
type Pick = { pax: number; guests: Guest[] };

const STATE = {
  approved: { bar: "bg-ok-soft text-ok-ink", line: "border-ok", box: "border-ok bg-ok" },
  pending: { bar: "bg-warn-soft text-warn-ink", line: "border-warn", box: "border-warn bg-warn" },
  declined: { bar: "bg-chip text-muted", line: "border-line", box: "border-line bg-line" },
} as const;

/** K8 list + apply sheet. */
export type StripDay = { date: string; dow: string; day: number };

export function OpenNights({ nights, days, areas, canApply }: { nights: OpenNight[]; days: StripDay[]; areas: string[]; canApply: boolean }) {
  const t = useT();
  const router = useRouter();
  // first day that has something open (or is already yours)
  const [date, setDate] = useState<string>(() => days.find((d) => nights.some((n) => n.night === d.date))?.date ?? days[0]?.date ?? "");
  const [area, setArea] = useState<string>("all");
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [sheet, setSheet] = useState<string | null>(null);
  const [draft, setDraft] = useState<Pick>({ pax: 1, guests: [] });
  const [err, setErr] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const shown = useMemo(() => nights.filter((n) => n.night === date && (area === "all" || n.area === area)), [nights, date, area]);
  const dayInfo = (d: string) => {
    const ns = nights.filter((n) => n.night === d);
    const mine = ns.some((n) => n.bookingId);
    const applied = ns.some((n) => n.app?.status === "pending" || n.app?.status === "approved" || picks[n.id]);
    const open = ns.filter((n) => !n.bookingId && !n.busyElsewhere && n.left > 0).length;
    return { open, mine, applied, busy: !mine && ns.some((n) => n.busyElsewhere) };
  };
  const current = sheet ? nights.find((n) => n.id === sheet) : null;
  const pickIds = Object.keys(picks);
  const pickPax = pickIds.reduce((s, k) => s + picks[k].pax, 0);

  const open = (n: OpenNight) => {
    if (n.bookingId) return router.push(`/kol/bookings/${n.bookingId}`);
    if (n.busyElsewhere || n.app?.status === "declined") return;
    if (!n.app && n.left <= 0) return;
    const cur = picks[n.id];
    setDraft(cur ? { pax: cur.pax, guests: cur.guests.map((g) => ({ ...g })) } : { pax: 1, guests: [] });
    setErr(null);
    setSheet(n.id);
  };
  const setPax = (pax: number) =>
    setDraft((d) => ({
      pax,
      guests: Array.from({ length: pax - 1 }, (_, i) => d.guests[i] ?? { nickname: "", igHandle: "", photo: null }),
    }));
  const missingPhotos = draft.guests.filter((g) => !g.photo).length;

  const submit = () => {
    if (!pickIds.length || pending) return;
    setErr(null);
    start(async () => {
      const payload: NightPick[] = pickIds.map((id) => ({
        venueNightId: id,
        pax: picks[id].pax,
        guests: picks[id].guests.map((g) => ({ nickname: g.nickname, igHandle: g.igHandle, photoFileId: g.photo?.id ?? null })),
      }));
      const r = await applyNights(payload);
      const f: Record<string, string> = {};
      for (const x of r.failed ?? []) f[x.venueNightId] = x.error;
      setFailed(f);
      setPicks((p) => Object.fromEntries(Object.entries(p).filter(([k]) => f[k])));
      if (r.error && !r.failed) setErr(r.error);
      router.refresh();
    });
  };


  return (
    <>
      {!canApply && (
        <Link href="/kol/onboarding" className="flex items-center justify-between gap-3 bg-brand px-3.5 py-3 text-white">
          <span className="text-[13px] font-semibold">{t("ทำ onboarding ให้เสร็จก่อน", "Finish onboarding first")}</span>
          <span className="font-mono text-[12px] font-semibold">→</span>
        </Link>
      )}
      {/* 7-day strip: tap a night */}
      <div className="grid grid-cols-7 border border-line bg-white">
        {days.map((d, i) => {
          const info = dayInfo(d.date);
          const on = d.date === date;
          const empty = !info.open && !info.mine && !info.applied;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setDate(d.date)}
              className={cn(
                "relative flex flex-col items-center gap-0.5 py-2",
                i > 0 && "border-l border-line",
                on ? "bg-ink text-white" : empty ? "text-faint" : "text-ink",
              )}
            >
              <span className={cn("text-[11px]", i === 0 && !on && "text-brand")}>{i === 0 ? t("คืนนี้", "TONIGHT") : d.dow}</span>
              <span className="display text-[24px] leading-none">{d.day}</span>
              <span className={cn("font-mono text-[10px]", on ? "text-white/70" : "text-muted")}>{info.open ? info.open : "–"}</span>
              {(info.mine || info.applied || info.busy) && (
                <span className={cn("absolute right-1 top-1 h-1.5 w-1.5", info.mine ? "bg-ok" : info.applied ? "bg-warn" : "bg-edge")} />
              )}
            </button>
          );
        })}
      </div>
      {areas.length > 1 && (
        <select value={area} onChange={(e) => setArea(e.target.value)} className={cn(kolInput, "h-10 text-[13px]")}>
          <option value="all">{t("ทุกย่าน", "All areas")}</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      )}

      {shown.length === 0 && (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">
          {nights.length === 0 ? t("ยังไม่มีร้านเปิดรับใน 7 วันข้างหน้า", "No venue is taking applications in the next 7 days") : t("คืนนี้ยังไม่มีร้านเปิดรับ", "No venues open this night")}
        </div>
      )}

      {shown.map((n) => {
        const pick = picks[n.id];
        const st = n.app?.status === "approved" || n.app?.status === "pending" || n.app?.status === "declined" ? n.app.status : null;
        const full = !st && !pick && n.left <= 0;
        const disabled = !n.bookingId && (n.busyElsewhere || full || st === "declined");
        const state = n.bookingId
          ? t("งานของคุณคืนนี้ · ดู brief →", "Your job this night · see the brief →")
          : n.busyElsewhere
            ? t("คุณมีงานคืนนี้แล้ว", "You already have a job this night")
            : st === "approved"
              ? t(`✓ PIC อนุมัติแล้ว · ร้านกำลังเลือก · ${n.app!.pax} คน`, `✓ PIC approved · venue is choosing · ${n.app!.pax} pax`)
              : st === "pending"
                ? t(`ส่งแล้ว · รอ PIC ตรวจ · ${n.app!.pax} คน`, `Sent · waiting for PIC · ${n.app!.pax} pax`)
                : st === "declined"
                  ? t("ยังไม่ผ่านรอบนี้", "Not this time")
                  : pick
                    ? t(`เลือกแล้ว · ${pick.pax} คน · แตะเพื่อแก้`, `Selected · ${pick.pax} pax · tap to edit`)
                    : full
                      ? t("เต็มแล้ว", "Full")
                      : t("แตะเพื่อสมัคร", "Tap to apply");
        const s = st ? STATE[st] : null;
        return (
          <button
            key={n.id}
            type="button"
            onClick={() => open(n)}
            disabled={disabled}
            className={cn(
              "flex flex-col border-2 bg-white p-0 text-left text-ink",
              s ? s.line : pick ? "border-brand" : "border-line",
              disabled && "opacity-55",
            )}
          >
            <div className="flex w-full items-center gap-3 px-3.5 py-3">
              <div className="flex w-[52px] shrink-0 flex-col">
                <span className={cn("font-mono text-[10px] font-medium", n.tonight ? "text-brand" : "text-muted")}>{n.dow}</span>
                <span className="display text-[28px] leading-[1.1]">{n.day}</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="display truncate text-[22px] leading-[1.05]">{n.venue}</span>
                <span className="text-[12px] text-muted">{n.sub}</span>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-mono text-[10px] font-medium text-muted">{t("คุณได้รับ", "YOU GET")}</div>
                <div className="display text-[22px] leading-[1.1]">{n.pay ? baht(n.pay) : "—"}</div>
              </div>
            </div>
            <div className={cn("flex w-full items-center justify-between border-t border-hair px-3.5 py-2.5", s ? s.bar : pick ? "bg-brand-soft text-brand" : "bg-white text-muted")}>
              <span className="text-[13px] font-semibold">{state}</span>
              <span
                className={cn(
                  "flex h-[22px] w-[22px] items-center justify-center border-[1.5px] text-[12px] text-white",
                  s ? s.box : pick ? "border-brand bg-brand" : "border-edge bg-white",
                )}
              >
                {st || pick ? "✓" : ""}
              </span>
            </div>
            {failed[n.id] && <div className="w-full bg-brand-soft px-3.5 py-2 text-[12px] font-semibold text-brand">{failed[n.id]}</div>}
            {st === "declined" && n.app?.reason && <div className="w-full px-3.5 pb-2 text-[12px] text-muted">{n.app.reason}</div>}
          </button>
        );
      })}

      {canApply && (
        <BottomBar aboveTabs className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="display text-[22px] leading-[1.1]">{t(`เลือก ${pickIds.length} คืน`, `${pickIds.length} night${pickIds.length === 1 ? "" : "s"} selected`)}</span>
            <span className="text-[12px] text-muted">
              {pickPax > 0
                ? t(`ส่งให้ PIC ตรวจก่อน · รวม ${pickPax} คน`, `Your PIC checks first · ${pickPax} people in all`)
                : t("ส่งให้ PIC ตรวจก่อน · รวมคนที่มาด้วย", "Your PIC checks first · guests included")}
            </span>
            {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
          </div>
          <button
            type="button"
            onClick={submit}
            disabled={!pickIds.length || pending}
            className={cn("h-[50px] shrink-0 px-[18px] text-[15px] font-bold text-white", pickIds.length ? "bg-brand" : "bg-edge")}
          >
            {pending ? "…" : t("ส่งสมัคร →", "Apply →")}
          </button>
        </BottomBar>
      )}
      {canApply && <div className="h-24" />}

      <Sheet open={!!current} onClose={() => setSheet(null)} title={current?.app?.status === "pending" ? t("ใบสมัครของคุณ", "YOUR APPLICATION") : t("สมัครคืนนี้", "APPLY FOR THIS NIGHT")}>
        {current && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="display text-[30px] leading-[1.1]">
                {current.venue} · {current.dow} {current.day}
              </div>
              <div className="text-[12px] text-muted">{current.sub}</div>
            </div>

            {current.app && current.app.status !== "declined" ? (
              <>
                <div className={cn("px-3 py-2.5 text-[13px]", current.app.status === "approved" ? "bg-ok-soft text-ok-ink" : "bg-warn-soft text-warn-ink")}>
                  {current.app.status === "approved"
                    ? t(`PIC อนุมัติแล้ว · ${current.app.pax} คน · ร้านกำลังเลือกจาก shortlist`, `Your PIC approved · ${current.app.pax} pax · the venue is choosing from its shortlist`)
                    : t(`ส่งแล้ว · ${current.app.pax} คน · รอ PIC ตรวจ`, `Sent · ${current.app.pax} pax · waiting for your PIC`)}
                </div>
                {current.app.status === "pending" && (
                  <WithdrawButton
                    appId={current.app.id}
                    onDone={() => {
                      setSheet(null);
                      router.refresh();
                    }}
                  />
                )}
              </>
            ) : !canApply ? (
              <div className="bg-brand-soft px-3 py-2.5 text-[13px] text-brand">{t("ทำ onboarding ให้เสร็จก่อน", "Finish onboarding first")}</div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="font-mono text-[11px] font-medium text-muted">{t("มากี่คน · รวมตัวคุณ", "HOW MANY PEOPLE · INCLUDING YOU")}</span>
                  <div className="grid grid-cols-4 border-[1.5px] border-ink">
                    {[1, 2, 3, 4].map((n) => {
                      const on = n === 4 ? draft.pax >= 4 : draft.pax === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setPax(n === 4 ? Math.max(4, draft.pax) : n)}
                          className={cn("display h-[50px] text-[22px]", on ? "bg-ink text-white" : "bg-white text-ink")}
                        >
                          {n === 4 ? "4+" : n}
                        </button>
                      );
                    })}
                  </div>
                  {draft.pax >= 4 && (
                    <div className="flex items-center justify-between bg-paper px-3 py-2 text-[13px]">
                      <span>{t("จำนวนคน (สูงสุด 6)", "People (max 6)")}</span>
                      <div className="flex items-center">
                        <button type="button" className="h-9 w-9 border border-line bg-white" onClick={() => setPax(Math.max(4, draft.pax - 1))}>
                          −
                        </button>
                        <span className="display w-10 text-center text-[20px]">{draft.pax}</span>
                        <button type="button" className="h-9 w-9 border border-line bg-white" onClick={() => setPax(Math.min(6, draft.pax + 1))}>
                          +
                        </button>
                      </div>
                    </div>
                  )}
                  {current.left > 0 && draft.pax > current.left && (
                    <span className="text-[12px] text-warn-ink">{t(`ร้านเหลือ ${current.left} ที่`, `${current.left} slot${current.left > 1 ? "s" : ""} left`)}</span>
                  )}
                </div>

                {draft.pax > 1 ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="font-mono text-[11px] font-medium text-muted">{t("รูปคนที่มาด้วย · ร้านจะเห็นก่อนเลือก", "GUEST PHOTOS · THE VENUE SEES THEM BEFORE PICKING")}</span>
                    {draft.guests.map((g, i) => (
                      <div key={i} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2.5">
                        <UploadTile
                          kind="guest_photo"
                          onUploaded={(f) => setDraft((d) => ({ ...d, guests: d.guests.map((x, j) => (j === i ? { ...x, photo: f } : x)) }))}
                          className={cn(
                            "relative flex aspect-[3/4] items-center justify-center overflow-hidden border-[1.5px] text-[12px] text-muted",
                            g.photo ? "border-solid border-ok" : "border-dashed border-brand bg-paper",
                          )}
                        >
                          {({ busy, error }) =>
                            g.photo?.url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={g.photo.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                            ) : (
                              <span className={cn("px-1 text-center", error && "text-brand")}>{busy ? "…" : error ? t("ลองใหม่", "Retry") : t("+ รูป", "+ Photo")}</span>
                            )
                          }
                        </UploadTile>
                        <div className="flex min-w-0 flex-col gap-1.5">
                          <span className="display text-[20px] leading-none">GUEST +{i + 1}</span>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              value={g.nickname}
                              onChange={(e) => setDraft((d) => ({ ...d, guests: d.guests.map((x, j) => (j === i ? { ...x, nickname: e.target.value } : x)) }))}
                              placeholder={t("ชื่อเล่น", "Nickname")}
                              className={cn(kolInput, "min-h-10 px-2.5 text-[13px]")}
                            />
                            <input
                              value={g.igHandle}
                              onChange={(e) => setDraft((d) => ({ ...d, guests: d.guests.map((x, j) => (j === i ? { ...x, igHandle: e.target.value } : x)) }))}
                              placeholder={t("IG (ไม่บังคับ)", "IG (optional)")}
                              autoCapitalize="none"
                              className={cn(kolInput, "min-h-10 px-2.5 text-[13px]")}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                    <span className="text-[11px] leading-normal text-muted">
                      {t("หน้าชัด คนจริงที่จะมา · ถ้าหน้าประตูไม่ตรงกับรูป ร้านมีสิทธิ์ไม่ให้เข้า", "Clear face, the real person coming · if they don't match at the door, the venue can refuse entry")}
                    </span>
                  </div>
                ) : (
                  <div className="bg-paper px-3 py-2.5 text-[13px] text-muted">{t("มาคนเดียว · ร้านจะเห็นรูปโปรไฟล์ของคุณ", "Coming alone · the venue sees your profile photos")}</div>
                )}
                <div className="text-[12px] leading-normal text-muted">
                  {t("ทุกคนนับเป็น 1 ช่องของร้าน · คนที่มาด้วยไม่ได้รับค่าตอบแทน เว้นแต่ PIC ตกลงไว้", "Everyone counts as one venue slot · guests aren't paid unless your PIC agreed")}
                </div>
                <button
                  type="button"
                  disabled={missingPhotos > 0}
                  onClick={() => {
                    setPicks((p) => ({ ...p, [current.id]: { pax: draft.pax, guests: draft.guests } }));
                    setFailed((f) => {
                      const c = { ...f };
                      delete c[current.id];
                      return c;
                    });
                    setSheet(null);
                  }}
                  className={cn("h-[54px] text-[16px] font-bold text-white", missingPhotos ? "bg-edge" : "bg-brand")}
                >
                  {missingPhotos ? t(`เพิ่มรูปอีก ${missingPhotos} คน`, `Add ${missingPhotos} more photo${missingPhotos > 1 ? "s" : ""}`) : picks[current.id] ? t("อัปเดต", "Update") : t("เลือกคืนนี้", "Select this night")}
                </button>
                {picks[current.id] && (
                  <button
                    type="button"
                    onClick={() => {
                      setPicks((p) => {
                        const c = { ...p };
                        delete c[current.id];
                        return c;
                      });
                      setSheet(null);
                    }}
                    className="h-10 font-mono text-[11px] font-semibold text-brand"
                  >
                    {t("ไม่สมัครคืนนี้", "DON'T APPLY FOR THIS NIGHT")}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

function WithdrawButton({ appId, onDone }: { appId: string; onDone: () => void }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(t("ถอนใบสมัครคืนนี้?", "Withdraw this application?"))) return;
          start(async () => {
            const r = await withdrawApplication(appId);
            if (r && typeof r === "object" && "error" in r) setErr(r.error);
            else onDone();
          });
        }}
        className="h-12 border-[1.5px] border-edge bg-white text-[14px] font-semibold text-brand disabled:opacity-60"
      >
        {pending ? "…" : t("ถอนใบสมัคร", "Withdraw application")}
      </button>
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </>
  );
}
