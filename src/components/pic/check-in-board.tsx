"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Display, Label, Photo, Segments, SEG } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { fmtNight, type Lang } from "@/lib/time";
import { cn } from "@/lib/cn";
import { doorCheckAction, doorMarkAction, setPaxAction, undoMarkAction } from "@/server/actions/pic";
import type { CheckInData, CheckInGuest } from "@/app/pic/_lib/checkin";
import { WalkInPanel } from "./walk-in-panel";

type Filter = "all" | "wait" | "in" | "no";

const NO_ENTRY: Record<string, [string, string]> = {
  face: ["หน้าไม่ตรง", "face"],
  dress: ["การแต่งกาย", "dress"],
  drunk: ["เมา", "drunk"],
  id: ["บัตร", "ID"],
  other: ["อื่น ๆ", "other"],
};

export function CheckInBoard({ data, lang }: { data: CheckInData; lang: Lang }) {
  const t = useT();
  const router = useRouter();
  const { night, guests, siblings } = data;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [pax, setPax] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [found, setFound] = useState<{ q: string; items: { id: string; nickname: string; igHandle: string }[] }>({ q: "", items: [] });
  const [, start] = useTransition();

  // blacklist check while typing ("kris" → NOT ALLOWED)
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    let live = true;
    const h = setTimeout(async () => {
      const r = await doorCheckAction(s).catch(() => []);
      if (live) setFound({ q: s, items: r });
    }, 220);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [q]);

  const ql = q.trim().toLowerCase().replace(/^@/, "");
  const blocked = q.trim().length >= 2 && found.q === q.trim() ? found.items : [];
  const shown = useMemo(
    () =>
      guests
        .filter((g) =>
          filter === "all"
            ? true
            : filter === "wait"
              ? g.status === "confirmed"
              : filter === "in"
                ? g.status === "attended"
                : g.status === "no_show" || g.status === "no_entry",
        )
        .filter((g) => !ql || g.nickname.toLowerCase().includes(ql) || g.handle.includes(ql)),
    [guests, filter, ql],
  );

  const arrived = guests.filter((g) => g.status === "attended");
  const paxIn = arrived.reduce((s, g) => s + (pax[g.id] ?? g.pax), 0);
  const noShows = guests.filter((g) => g.status === "no_show").length;
  const segs = guests.map((g) =>
    g.status === "attended" ? SEG.ok : g.status === "no_show" || g.status === "no_entry" ? SEG.brand : g.status === "disputed" ? SEG.warn : SEG.empty,
  );
  const slotsLeft = night.openSlots === null ? null : night.openSlots - night.used;

  const reasonIfLocked = () => {
    if (!night.locked) return null;
    const r = window.prompt(t("คืนนี้ล็อกแล้ว — ใส่เหตุผลที่แก้ไข", "This night is locked — reason for the change"));
    return r && r.trim().length >= 3 ? r.trim() : undefined;
  };

  const run = (id: string, fn: (reason: string | null) => Promise<unknown>) => {
    const reason = reasonIfLocked();
    if (reason === undefined) return;
    setBusy(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    start(async () => {
      const r = (await fn(reason)) as { error?: string } | undefined;
      if (r && r.error) setErrors((e) => ({ ...e, [id]: r.error! }));
      setBusy(null);
      router.refresh();
    });
  };

  const changePax = (g: CheckInGuest, v: number) => {
    const next = Math.max(1, Math.min(20, v));
    setPax((p) => ({ ...p, [g.id]: next }));
    if (g.status === "attended" && !g.exit) {
      setBusy(g.id);
      start(async () => {
        const r = await setPaxAction(g.id, next);
        if (r && "error" in r && r.error) setErrors((e) => ({ ...e, [g.id]: r.error! }));
        setBusy(null);
        router.refresh();
      });
    }
  };

  const filters: { k: Filter; label: string }[] = [
    { k: "all", label: t("ทั้งหมด", "All") },
    { k: "wait", label: t("รอ", "Waiting") },
    { k: "in", label: t("มาแล้ว", "Arrived") },
    { k: "no", label: t("ไม่มา", "No-show") },
  ];

  return (
    <div className="mx-auto w-full max-w-[1400px] pb-8 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex min-w-0 flex-col lg:gap-4">
        {/* header */}
        <div className="flex flex-col gap-3.5 border-b border-line px-4 pb-3.5 pt-3 lg:border-0 lg:p-0">
          <Link href="/pic" className="label lg:hidden">
            ← {t("คืนนี้", "TONIGHT")} · {fmtNight(night.night, lang)}
          </Link>
          {siblings.length > 1 && (
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:px-0">
              {siblings.map((s) => (
                <Link
                  key={s.id}
                  href={`/pic/check-in/${s.id}`}
                  className={cn(
                    "shrink-0 px-3 py-2 text-[13px] font-semibold",
                    s.id === night.id ? "bg-ink text-white" : "border border-line bg-white text-ink",
                  )}
                >
                  {s.name}
                </Link>
              ))}
            </div>
          )}
          <div className="flex items-end justify-between gap-3 lg:gap-5">
            <div className="flex min-w-0 flex-col gap-1">
              <Label className="hidden lg:block">
                {fmtNight(night.night, lang)} · {t(`เช็คอินก่อน ${night.checkIn}`, `In by ${night.checkIn}`)} ·{" "}
                {t(`ออกได้ ${night.checkOut}`, `Out ${night.checkOut}`)} · {t(`ล็อก ${night.lockTime}`, `Locks ${night.lockTime}`)}
              </Label>
              <Display as="h1" className="text-[40px] leading-[0.95] lg:text-[56px]">
                {night.venueName}
              </Display>
              <span className="text-[13px] text-muted lg:hidden">
                {t(`เช็คอินก่อน ${night.checkIn} · ออกได้ ${night.checkOut}`, `In by ${night.checkIn} · out ${night.checkOut}`)}
              </span>
            </div>
            <div className="flex shrink-0 flex-col items-end">
              <Label size={10}>
                {t("มาแล้ว", "ARRIVED")}
                <span className="hidden lg:inline">
                  {" "}
                  · PAX {paxIn} · {t("ไม่มา", "NO-SHOW")} {noShows}
                </span>
              </Label>
              <span className="display text-[72px] leading-[0.9]">
                {arrived.length}
                <span className="text-brand">/</span>
                {guests.length}
              </span>
            </div>
          </div>
          <Segments colors={segs.length ? segs : [SEG.empty]} height={8} gap={4} className="lg:hidden" />
          <div className="flex justify-between font-mono text-[11px] font-medium text-muted lg:hidden">
            <span>PAX {paxIn} {t("คน", "")}</span>
            <span>
              {t("ไม่มา", "No-show")} {noShows}
            </span>
            <span>{t(`ล็อกคืนนี้ ${night.lockTime}`, `Locks ${night.lockTime}`)}</span>
          </div>
          <Segments colors={segs.length ? segs : [SEG.empty]} height={8} gap={4} className="hidden lg:flex" />
          {night.locked && (
            <div className="bg-warn-soft px-3 py-2.5 text-[13px] text-warn-ink">
              {t("คืนนี้ล็อกแล้ว", "This night is locked")}
            </div>
          )}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="flex h-12 flex-1 items-center gap-2.5 border border-line bg-white px-3.5 lg:h-[46px]">
              <span className="text-muted">⌕</span>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("ค้นหาชื่อเล่น หรือ IG", "Search nickname or IG")}
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
              />
              {q && (
                <button type="button" onClick={() => setQ("")} className="text-muted" aria-label="clear">
                  ✕
                </button>
              )}
            </label>
            <div className="hidden lg:contents">
              <FilterTabs filters={filters} value={filter} onChange={setFilter} className="w-[304px] shrink-0 [&_button]:h-11" />
            </div>
          </div>
          {blocked.map((b) => (
            <div key={b.id} className="flex items-center justify-between bg-brand px-3.5 py-3.5 text-white lg:px-[18px]">
              <div className="flex flex-col gap-0.5">
                <span className="display text-[24px] lg:text-[26px]">{b.nickname} · NOT ALLOWED</span>
                <span className="text-[13px]">{t("ไม่อนุญาตให้เข้าร้าน — ห้ามเช็คอิน", "Not allowed in — do not check in")}</span>
              </div>
              <span className="display text-[40px]">✕</span>
            </div>
          ))}
          <FilterTabs filters={filters} value={filter} onChange={setFilter} className="lg:hidden" />
        </div>

        {/* desktop table */}
        <div className="hidden border border-line bg-white lg:block">
          <div className="label grid grid-cols-[48px_minmax(0,1fr)_116px_minmax(0,1.1fr)_224px] gap-3 border-b border-line px-[18px] py-2.5" style={{ fontSize: 10.5 }}>
            <span />
            <span>{t("ชื่อ · IG", "NAME · IG")}</span>
            <span>PAX</span>
            <span>{t("สถานะ", "STATUS")}</span>
            <span />
          </div>
          {shown.map((g) => (
            <GuestRow key={g.id} g={g} pax={pax[g.id] ?? g.pax} busy={busy === g.id} err={errors[g.id]} onPax={(v) => changePax(g, v)} run={run} layout="desk" />
          ))}
          {!shown.length && <div className="px-[18px] py-4 text-[13px] text-muted">{t("ไม่มีรายชื่อ", "No guests")}</div>}
        </div>

        {/* phone cards */}
        <div className="lg:hidden">
          {shown.map((g) => (
            <GuestRow key={g.id} g={g} pax={pax[g.id] ?? g.pax} busy={busy === g.id} err={errors[g.id]} onPax={(v) => changePax(g, v)} run={run} layout="phone" />
          ))}
          {!shown.length && <div className="px-4 py-4 text-[13px] text-muted">{t("ไม่มีรายชื่อ", "No guests")}</div>}
          <div className="p-4">
            <Link
              href={`/pic/check-in/${night.id}/walk-in`}
              className="flex h-[52px] w-full items-center justify-center border-[1.5px] border-dashed border-brand bg-white text-[15px] font-semibold text-brand"
            >
              + {t("เพิ่ม F&F walk-in", "Add F&F walk-in")}
            </Link>
          </div>
        </div>
      </div>

      {/* P4 walk-in panel (desktop) */}
      <aside className="hidden lg:block">
        <WalkInPanel venueNightId={night.id} slotsLeft={slotsLeft} />
      </aside>
    </div>
  );
}

function FilterTabs({
  filters,
  value,
  onChange,
  className,
}: {
  filters: { k: Filter; label: string }[];
  value: Filter;
  onChange: (f: Filter) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-4 border border-line bg-white", className)}>
      {filters.map((f) => (
        <button
          key={f.k}
          type="button"
          onClick={() => onChange(f.k)}
          className={cn("h-10 text-[13px] font-semibold", value === f.k ? "bg-ink text-white" : "bg-white text-muted")}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

function GuestRow({
  g,
  pax,
  busy,
  err,
  onPax,
  run,
  layout,
}: {
  g: CheckInGuest;
  pax: number;
  busy: boolean;
  err?: string;
  onPax: (v: number) => void;
  run: (id: string, fn: (reason: string | null) => Promise<unknown>) => void;
  layout: "desk" | "phone";
}) {
  const t = useT();
  const isWait = g.status === "confirmed";
  const isIn = g.status === "attended" && !g.exit;
  const isOut = g.status === "attended" && !!g.exit;
  const isNo = g.status === "no_show" || g.status === "no_entry";
  const isDisputed = g.status === "disputed";
  const dim = isNo;
  const canPax = isWait || isIn;
  const canUndo = !!g.picMark && (isIn || isNo);

  const badge = isWait ? (
    <Badge tone="neutral">{t("รอเช็คอิน", "Waiting")}</Badge>
  ) : g.status === "attended" ? (
    <Badge tone="okSoft">
      {t("มาแล้ว", "In")} {g.arrival}
    </Badge>
  ) : g.status === "no_show" ? (
    <Badge tone="brandSoft">{t("ไม่มา", "No-show")}</Badge>
  ) : g.status === "no_entry" ? (
    <Badge tone="brandSoft">
      {t("ไม่ให้เข้า", "No entry")}
      {g.noEntryReason ? ` · ${t(...(NO_ENTRY[g.noEntryReason] ?? NO_ENTRY.other))}` : ""}
    </Badge>
  ) : (
    <Badge tone="warnSoft">{t("ข้อมูลไม่ตรง · รอตัดสิน", "Disputed · founder decides")}</Badge>
  );
  const late = g.lateBy ? <Badge tone="warnSoft">{t(`สาย +${g.lateBy} นาที`, `Late +${g.lateBy} min`)}</Badge> : null;
  const markLabel = (m: string | null, at: string | null) =>
    m === "attended" ? t(`มาแล้ว${at ? " " + at : ""}`, `arrived${at ? " " + at : ""}`) : m === "no_show" ? t("ไม่มา", "no-show") : m === "no_entry" ? t("ไม่ให้เข้า", "no entry") : "—";
  const disputeShort = t(
    `คุณ: ${markLabel(g.picMark, g.picMarkAt)} · ร้าน: ${markLabel(g.venueMark, g.venueMarkAt)}`,
    `You: ${markLabel(g.picMark, g.picMarkAt)} · Venue: ${markLabel(g.venueMark, g.venueMarkAt)}`,
  );
  const disputeText = t(
    `คุณบันทึก “${markLabel(g.picMark, g.picMarkAt)}” แต่ร้านบันทึก “${markLabel(g.venueMark, g.venueMarkAt)}” — ไม่นำไปคิดเงินจนกว่าผู้ก่อตั้งตัดสิน`,
    `You recorded “${markLabel(g.picMark, g.picMarkAt)}”, the venue recorded “${markLabel(g.venueMark, g.venueMarkAt)}” — out of billing until a founder decides`,
  );

  const stepper = (
    <div className={cn("flex items-center border border-edge bg-white", !canPax && "opacity-50")}>
      <button type="button" disabled={!canPax || busy || pax <= 1} onClick={() => onPax(pax - 1)} className={cn("text-[17px] text-muted", layout === "desk" ? "h-10 w-[34px]" : "h-11 w-9")}>
        −
      </button>
      <span className="min-w-[22px] text-center font-mono text-[14px] font-semibold">{pax}</span>
      <button type="button" disabled={!canPax || busy} onClick={() => onPax(pax + 1)} className={cn("text-[17px] text-muted", layout === "desk" ? "h-10 w-[34px]" : "h-11 w-9")}>
        +
      </button>
    </div>
  );

  const inBtn = (h: string) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => run(g.id, (reason) => doorMarkAction(g.id, "attended", pax, reason))}
      className={cn("bg-ok font-bold text-white disabled:opacity-50", h)}
    >
      {busy ? "…" : t("มาแล้ว", "Arrived")}
    </button>
  );
  const noBtn = (h: string) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => run(g.id, (reason) => doorMarkAction(g.id, "no_show", undefined, reason))}
      className={cn("border-[1.5px] border-edge bg-white font-bold text-ink disabled:opacity-50", h)}
    >
      {t("ไม่มา", "No-show")}
    </button>
  );
  const undoBtn = (cls: string) => (
    <button type="button" disabled={busy} onClick={() => run(g.id, (reason) => undoMarkAction(g.id, reason))} className={cn("border border-edge bg-white text-muted disabled:opacity-50", cls)}>
      {busy ? "…" : t("แก้ไข", "Edit")}
    </button>
  );
  const typeTag = (
    <span className={cn("border px-[5px] py-0.5 font-mono text-[10px] font-semibold", g.kind === "KOL" ? "border-ink text-ink" : "border-warn-ink text-warn-ink")}>
      {g.kind}
      {g.walkIn ? " · WALK-IN" : ""}
    </span>
  );

  if (layout === "desk") {
    return (
      <div className="grid grid-cols-[48px_minmax(0,1fr)_116px_minmax(0,1.1fr)_224px] items-center gap-3 border-b border-hair px-[18px] py-3 last:border-b-0">
        <Photo src={g.photo} className="h-11 w-11" dim={dim} />
        <div className={cn("flex min-w-0 flex-col gap-[3px]", dim && "opacity-45")}>
          <div className="flex items-center gap-2">
            <span className="display truncate text-[24px]">{g.nickname}</span>
            {typeTag}
          </div>
          <span className="truncate font-mono text-[12px] font-medium text-muted">@{g.handle}</span>
        </div>
        <div className="justify-self-start">{stepper}</div>
        <div className="flex flex-col items-start gap-1">
          <div className="flex flex-wrap gap-1.5">
            {badge}
            {late}
          </div>
          {isOut && <span className="text-[12px] text-muted">{t(`หน้าร้านเช็คเอาท์ ${g.exit}`, `Checked out by the door ${g.exit}`)}</span>}
          {isDisputed && <span className="text-[12px] leading-snug text-warn-ink">{disputeShort}</span>}
          {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
        </div>
        <div>
          {isWait && (
            <div className="grid grid-cols-[1.5fr_1fr] gap-1.5">
              {inBtn("h-11 text-[15px]")}
              {noBtn("h-11 text-[15px]")}
            </div>
          )}
          {isIn && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] leading-tight text-muted">{t("หน้าร้านจะเช็คเอาท์ให้", "Front of house checks out")}</span>
              {canUndo && undoBtn("h-10 shrink-0 px-3.5 text-[13px]")}
            </div>
          )}
          {isNo && canUndo && undoBtn("h-10 px-3.5 text-[13px]")}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 border-b border-line bg-white px-4 py-3.5">
      <div className="flex items-center gap-3">
        <Photo src={g.photo} className="h-12 w-12 shrink-0" dim={dim} />
        <div className={cn("flex min-w-0 flex-1 flex-col gap-[3px]", dim && "opacity-45")}>
          <div className="flex items-center gap-2">
            <span className="display truncate text-[24px]">{g.nickname}</span>
            {typeTag}
          </div>
          <span className="truncate font-mono text-[12px] font-medium text-muted">@{g.handle}</span>
        </div>
        <div className="shrink-0">{stepper}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {badge}
        {late}
        {isOut && <span className="text-[12px] text-muted">{t(`หน้าร้านเช็คเอาท์ ${g.exit}`, `Checked out by the door ${g.exit}`)}</span>}
      </div>
      {isWait && (
        <div className="grid grid-cols-[1.6fr_1fr] gap-2">
          {inBtn("h-[52px] text-[17px]")}
          {noBtn("h-[52px] text-[17px]")}
        </div>
      )}
      {isIn && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] text-muted">{t("หน้าร้านจะเช็คเอาท์ให้", "Front of house checks guests out")}</span>
          {canUndo && undoBtn("h-11 px-[18px] text-[14px]")}
        </div>
      )}
      {isNo && canUndo && undoBtn("h-11 text-[14px]")}
      {isDisputed && <div className="bg-warn-soft px-3 py-2.5 text-[13px] leading-normal text-warn-ink">{disputeText}</div>}
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </div>
  );
}
