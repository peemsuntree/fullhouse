"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Photo, Segments } from "@/components/ui";
import { Sheet } from "@/components/ui/client";
import { useLang, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { fmtNight } from "@/lib/time";
import { doorCheck, doorCheckIn, doorCheckOut, doorNoShow, doorUndo, type NotAllowedMatch } from "@/server/actions/door";
import { KindTag, STATE_SEG, StatusBadge, reasonLabel, timesLabel } from "./bits";
import { NoEntryForm } from "./no-entry";
import type { DoorGuest, DoorNight } from "./types";

type Filter = "all" | "waiting" | "inside" | "done";

const DONE = new Set(["out", "no_show", "no_entry"]);

/**
 * H1 · Guest list — phone rows + desktop/tablet table with a right detail panel.
 * Tap a name for the detail sheet. Search filters by nickname / IG; 2+ chars also
 * runs the blacklist check (H2 banner → full-screen red state).
 */
export function GuestList({ guests, night, userName }: { guests: DoorGuest[]; night: DoorNight; userName: string }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"detail" | "noEntry" | null>(null);
  const [deskNoEntry, setDeskNoEntry] = useState(false);
  const [blocked, setBlocked] = useState<NotAllowedMatch[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, start] = useTransition();
  const seq = useRef(0);

  // blacklist check (debounced)
  useEffect(() => {
    const query = q.trim();
    const n = ++seq.current;
    if (query.length < 2) {
      const id = window.setTimeout(() => n === seq.current && setBlocked([]), 0);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(async () => {
      try {
        const r = await doorCheck(query);
        if (n === seq.current) setBlocked(r);
      } catch {
        /* ignore — list search still works */
      }
    }, 250);
    return () => window.clearTimeout(id);
  }, [q]);

  const counts = useMemo(() => {
    const c = { waiting: 0, inside: 0, done: 0 };
    for (const g of guests) {
      if (g.state === "waiting") c.waiting++;
      else if (g.state === "inside") c.inside++;
      else c.done++;
    }
    return c;
  }, [guests]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^@/, "");
    return guests.filter((g) => {
      if (filter === "waiting" && g.state !== "waiting") return false;
      if (filter === "inside" && g.state !== "inside") return false;
      if (filter === "done" && !DONE.has(g.state)) return false;
      if (s && !g.nickname.toLowerCase().includes(s) && !(g.ig ?? "").toLowerCase().includes(s)) return false;
      return true;
    });
  }, [guests, filter, q]);

  const current = guests.find((g) => g.id === selected) ?? null;

  function run(id: string, fn: () => Promise<unknown>) {
    setErr(null);
    setPendingId(id);
    start(async () => {
      try {
        const r = (await fn()) as { error?: string } | undefined;
        if (r && typeof r === "object" && r.error) setErr(r.error);
        else router.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setPendingId(null);
      }
    });
  }

  const act = {
    in: (g: DoorGuest) => run(g.id, () => doorCheckIn(g.id)),
    noShow: (g: DoorGuest) => run(g.id, () => doorNoShow(g.id)),
    out: (g: DoorGuest) => run(g.id, () => doorCheckOut(g.id)),
    undo: (g: DoorGuest) => run(g.id, () => doorUndo(g.id)),
    noEntry: (g: DoorGuest) => {
      setSelected(g.id);
      setSheet("noEntry");
      setDeskNoEntry(true);
    },
    open: (g: DoorGuest) => {
      setSelected(g.id);
      setSheet("detail");
      setDeskNoEntry(false);
    },
  };

  const inside = counts.inside;
  const total = guests.length;
  const kicker = `${fmtNight(night.night, lang).toUpperCase()} · ${timesLabel(night.checkIn, night.checkOut, lang)}`;
  const filters: { v: Filter; l: string }[] = [
    { v: "all", l: t("ทั้งหมด", "All") },
    { v: "waiting", l: t("รอ", "Waiting") },
    { v: "inside", l: t("ข้างใน", "Inside") },
    { v: "done", l: t("เสร็จ", "Done") },
  ];

  const searchBox = (
    <label className="flex h-12 min-w-0 flex-1 items-center gap-2.5 border border-line bg-white px-3.5">
      <span className="text-muted">⌕</span>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("ค้นหาชื่อเล่น หรือ IG", "Search nickname or IG")}
        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {q && (
        <button type="button" onClick={() => setQ("")} className="font-mono text-[11px] font-semibold text-muted">
          {t("ล้าง", "CLEAR")}
        </button>
      )}
    </label>
  );

  const filterTabs = (cls: string) => (
    <div className={cn("grid border border-line bg-white", cls)}>
      {filters.map((f) => (
        <button
          key={f.v}
          type="button"
          onClick={() => setFilter(f.v)}
          className={cn("h-10 px-1 text-[13px] font-semibold lg:h-12", filter === f.v ? "bg-ink text-white" : "bg-white text-muted")}
        >
          {f.l}
          {f.v !== "all" && <span className="ml-1 font-mono text-[10.5px] opacity-70">{counts[f.v]}</span>}
        </button>
      ))}
    </div>
  );

  const banners = blocked.map((b) => (
    <Link
      key={b.personId}
      href={`/door/not-allowed?q=${encodeURIComponent(q.trim())}`}
      className="flex items-center gap-3 bg-brand px-4 py-3 text-white"
    >
      <div className="min-w-0 flex-1">
        <div className="display text-[24px] leading-none">
          {b.nickname} · {t("ห้ามเข้า", "NOT ALLOWED")}
        </div>
        <div className="mt-1 text-[13px] leading-snug">{t("ห้ามให้เข้า · มีปัญหาโทรหา PIC", "Do not let in. Call your PIC if there's a problem.")}</div>
      </div>
      <span className="display text-[44px] leading-none">✕</span>
    </Link>
  ));

  return (
    <div className="xl:grid xl:min-h-dvh xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        {/* header */}
        <div className="flex flex-col gap-3 border-b border-line px-4 pb-3.5 pt-2 lg:gap-4 lg:border-b-0 lg:px-8 lg:pt-7">
          <div className="flex items-center justify-between lg:hidden">
            <span className="bg-ink px-2 py-1 font-mono text-[11px] font-semibold text-white">{night.venueName.toUpperCase()} · DOOR</span>
            <span className="font-mono text-[11px] font-medium text-muted">{userName.toUpperCase()}</span>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="label" style={{ fontSize: 11 }}>
                {kicker}
              </div>
              <div className="display text-[44px] leading-none lg:text-[56px]">{t("คืนนี้", "TONIGHT")}</div>
            </div>
            <div className="text-right">
              <div className="label" style={{ fontSize: 10 }}>
                {t("ข้างใน", "INSIDE")}
              </div>
              <div className="display mt-1 text-[64px] leading-none lg:text-[72px]">
                {inside}
                <span className="text-brand">/</span>
                {total}
              </div>
            </div>
          </div>
          <Segments colors={guests.map((g) => STATE_SEG[g.state])} height={6} className="lg:hidden" />
          <Segments colors={guests.map((g) => STATE_SEG[g.state])} height={8} className="hidden lg:flex" />
          {night.locked && (
            <div className="bg-ink px-3 py-2.5 text-[13px] text-white">
              {t("คืนนี้ล็อกแล้ว · เปลี่ยนได้โดย Full House เท่านั้น", "This night is locked. Only Full House can change it now.")}
            </div>
          )}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
            {searchBox}
            {filterTabs("grid-cols-4 lg:w-[320px] lg:shrink-0")}
          </div>
          {banners.length > 0 && <div className="flex flex-col gap-1.5">{banners}</div>}
        </div>

        {err && (
          <div className="mx-4 mt-3 flex items-start justify-between gap-3 bg-brand-soft px-3 py-2 text-[13px] font-semibold text-brand lg:mx-8">
            <span>{err}</span>
            <button type="button" onClick={() => setErr(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}

        {/* phone rows */}
        <div className="lg:hidden">
          {shown.map((g) => (
            <div key={g.id} className="flex flex-col gap-2.5 border-b border-line bg-white px-4 py-3">
              <button type="button" onClick={() => act.open(g)} className="flex items-center gap-3 text-left">
                <Photo src={g.photo} className="h-12 w-12 shrink-0" dim={g.state === "no_show"} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="display truncate text-[22px] leading-none">{g.nickname}</span>
                    <KindTag kind={g.kind} />
                  </div>
                  <span className="truncate font-mono text-[12px] font-medium text-muted">
                    {g.ig ? `@${g.ig}` : "—"} · pax {g.pax}
                  </span>
                </div>
                <StatusBadge g={g} />
              </button>
              <RowNotes g={g} />
              {!night.locked && <RowActions g={g} act={act} pending={pendingId === g.id} size="phone" />}
            </div>
          ))}
          {shown.length === 0 && <EmptyRow q={q} />}
        </div>

        {/* desktop table */}
        <div className="hidden px-8 lg:block">
          <div className="border border-line bg-white">
            <div
              className="label grid items-center gap-4 border-b border-line px-[18px] py-2.5"
              style={{ gridTemplateColumns: "48px minmax(0,1fr) 60px 170px 270px", fontSize: 10.5 }}
            >
              <span />
              <span>{t("แขก · IG", "GUEST · IG")}</span>
              <span>PAX</span>
              <span>{t("สถานะ", "STATUS")}</span>
              <span />
            </div>
            {shown.map((g) => (
              <div
                key={g.id}
                className={cn(
                  "grid items-center gap-4 border-b border-hair px-[18px] py-3 last:border-b-0",
                  selected === g.id && "bg-brand-tint",
                )}
                style={{ gridTemplateColumns: "48px minmax(0,1fr) 60px 170px 270px" }}
              >
                <button type="button" onClick={() => act.open(g)} aria-label={g.nickname}>
                  <Photo src={g.photo} className="h-12 w-12" dim={g.state === "no_show"} />
                </button>
                <button type="button" onClick={() => act.open(g)} className="flex min-w-0 flex-col items-start gap-1 text-left">
                  <span className="flex items-center gap-2">
                    <span className="display truncate text-[24px] leading-none">{g.nickname}</span>
                    <KindTag kind={g.kind} />
                  </span>
                  <span className="truncate font-mono text-[12.5px] font-medium text-muted">{g.ig ? `@${g.ig}` : "—"}</span>
                  <RowNotes g={g} />
                </button>
                <span className="font-mono text-[14px] font-semibold">{g.pax}</span>
                <span>
                  <StatusBadge g={g} />
                </span>
                <div>{!night.locked && <RowActions g={g} act={act} pending={pendingId === g.id} size="desk" />}</div>
              </div>
            ))}
            {shown.length === 0 && <EmptyRow q={q} />}
          </div>
        </div>

        <div className="px-4 py-4 text-[12px] leading-relaxed text-muted lg:px-8 lg:text-[13px]">
          {t(
            "PIC เห็นรายชื่อเดียวกัน ถ้าคุณกับ PIC บันทึกไม่ตรงกัน Full House จะตรวจสอบ",
            "Your PIC sees the same list. If you and the PIC record different results, Full House reviews it.",
          )}
        </div>
      </div>

      {/* desktop right panel */}
      <aside className="hidden border-l border-line bg-paper p-5 xl:block">
        <div className="sticky top-6">
          {current && deskNoEntry && current.state === "waiting" && !night.locked ? (
            <div className="border-2 border-brand bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="label">{t("ไม่ให้เข้า", "NO ENTRY")}</span>
                <button type="button" onClick={() => setDeskNoEntry(false)} aria-label="Close" className="text-[18px] leading-none">
                  ✕
                </button>
              </div>
              <NoEntryForm g={current} venueName={night.venueName} onDone={() => setDeskNoEntry(false)} />
            </div>
          ) : current ? (
            <div className="border-2 border-ink bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="label">{t("รายละเอียดแขก", "GUEST DETAIL")}</span>
                <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="text-[18px] leading-none">
                  ✕
                </button>
              </div>
              <GuestDetail g={current} night={night} act={act} pending={pendingId === current.id} layout="panel" />
            </div>
          ) : (
            <div className="flex flex-col gap-1 border-[1.5px] border-dashed border-edge p-4">
              <div className="display text-[20px] text-faint">{t("แตะชื่อแขก", "TAP A GUEST")}</div>
              <div className="text-[13px] text-muted">{t("ดูรูป จำนวนคน เวลาเข้า-ออก และเบอร์ PIC", "See photos, pax, in/out times and your PIC's number.")}</div>
            </div>
          )}
        </div>
      </aside>

      {/* phone / tablet sheets (desktop uses the right panel) */}
      <div className="xl:hidden">
        <Sheet open={!!current && sheet === "detail"} onClose={() => setSheet(null)} title={t("แขก", "GUEST")}>
          {current && <GuestDetail g={current} night={night} act={act} pending={pendingId === current.id} layout="sheet" />}
        </Sheet>
        <Sheet open={!!current && sheet === "noEntry" && current.state === "waiting"} onClose={() => setSheet(null)} title={t("ไม่ให้เข้า", "NO ENTRY")}>
          {current && <NoEntryForm g={current} venueName={night.venueName} onDone={() => setSheet(null)} />}
        </Sheet>
      </div>
    </div>
  );
}

type Act = Record<"in" | "noShow" | "out" | "undo" | "noEntry" | "open", (g: DoorGuest) => void>;

function RowActions({ g, act, pending, size }: { g: DoorGuest; act: Act; pending: boolean; size: "phone" | "desk" }) {
  const t = useT();
  const h = size === "phone" ? "h-[52px] text-[18px]" : "h-[46px] text-[17px]";
  if (g.state === "waiting")
    return (
      <div className="grid gap-1.5" style={{ gridTemplateColumns: "1.5fr 1fr 1fr" }}>
        <button type="button" disabled={pending} onClick={() => act.in(g)} className={cn("display bg-ok text-white disabled:opacity-50", h)}>
          {pending ? "…" : t("เช็คอิน", "CHECK IN")}
        </button>
        <button type="button" disabled={pending} onClick={() => act.noShow(g)} className={cn("display border-[1.5px] border-edge bg-white text-ink disabled:opacity-50", h)}>
          {t("ไม่มา", "NO-SHOW")}
        </button>
        <button type="button" disabled={pending} onClick={() => act.noEntry(g)} className={cn("display border-[1.5px] border-brand bg-white text-brand disabled:opacity-50", h)}>
          {t("ไม่ให้เข้า", "NO ENTRY")}
        </button>
      </div>
    );
  if (g.state === "inside")
    return (
      <button type="button" disabled={pending} onClick={() => act.out(g)} className={cn("display w-full bg-ink text-white disabled:opacity-50", h, size === "phone" && "text-[19px]")}>
        {pending ? "…" : t("เช็คเอาท์", "CHECK OUT")}
      </button>
    );
  return null;
}

/** Small notes under a row: refused reason, disputed, recorded by the PIC. */
function RowNotes({ g }: { g: DoorGuest }) {
  const t = useT();
  const lang = useLang();
  const notes: { text: string; tone: "brand" | "warn" | "muted" }[] = [];
  if (g.state === "no_entry") notes.push({ text: reasonLabel(g.noEntryReason, lang) ?? t("ไม่ให้เข้า", "Refused"), tone: "brand" });
  if (g.disputed) notes.push({ text: t("PIC บันทึกต่างกัน · Full House ตรวจสอบ", "PIC recorded a different result · Full House reviews"), tone: "warn" });
  else if (g.byPic) notes.push({ text: t("บันทึกโดย PIC", "Recorded by the PIC"), tone: "muted" });
  if (g.state === "out" && g.early) notes.push({ text: t("ออกก่อนเวลา", "Left early"), tone: "muted" });
  if (!notes.length) return null;
  return (
    <div className="flex flex-wrap gap-x-2 text-[12px] leading-snug">
      {notes.map((n, i) => (
        <span key={i} className={cn(n.tone === "brand" ? "text-brand" : n.tone === "warn" ? "font-semibold text-warn-ink" : "text-muted")}>
          {n.text}
        </span>
      ))}
    </div>
  );
}

function EmptyRow({ q }: { q: string }) {
  const t = useT();
  return (
    <div className="px-4 py-6 text-center text-[13px] text-muted">
      {q.trim() ? t("ไม่พบชื่อนี้ในรายชื่อคืนนี้", "No one on tonight's list matches.") : t("ไม่มีแขกในหมวดนี้", "No guests here.")}
    </div>
  );
}

/** Detail used in the phone sheet and the desktop right panel. */
function GuestDetail({ g, night, act, pending, layout }: { g: DoorGuest; night: DoorNight; act: Act; pending: boolean; layout: "sheet" | "panel" }) {
  const t = useT();
  const stat = (l: string, v: React.ReactNode) => (
    <div className="min-w-0 bg-white p-2.5">
      <div className="label" style={{ fontSize: 10 }}>
        {l}
      </div>
      <div className="display mt-1 text-[24px] leading-none">{v}</div>
    </div>
  );
  const photo = <Photo src={g.photo} ratio={layout === "panel" ? "4/5" : "3/4"} label="PHOTO · MATCH AT DOOR" dim={g.state === "no_show"} className="w-full" />;
  return (
    <div className="flex flex-col gap-3">
      {layout === "sheet" ? (
        <div className="grid gap-3" style={{ gridTemplateColumns: "120px minmax(0,1fr)" }}>
          {photo}
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="display break-words text-[40px] leading-none">{g.nickname}</div>
            <div className="font-mono text-[12px] font-medium text-muted">
              {g.ig ? `@${g.ig}` : "—"} · {g.kind}
            </div>
            <div>
              <StatusBadge g={g} />
            </div>
          </div>
        </div>
      ) : (
        <>
          {photo}
          <div className="display break-words text-[40px] leading-none">{g.nickname}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px] font-medium text-muted">
              {g.ig ? `@${g.ig}` : "—"} · {g.kind}
            </span>
            <StatusBadge g={g} />
          </div>
        </>
      )}
      <div className="grid grid-cols-3 gap-px border border-line bg-line">
        {stat("PAX", g.pax)}
        {stat(t("เข้า", "IN"), g.inAt ?? "—")}
        {stat(t("ออก", "OUT"), g.outAt ?? "—")}
      </div>
      <RowNotes g={g} />
      <div className="text-[13px]">
        {night.pic ? (
          <>
            {t("PIC คืนนี้", "PIC tonight")}: <span className="font-semibold">{night.pic.name}</span>
            {night.pic.phone && (
              <>
                {" · "}
                <a href={`tel:${night.pic.phone.replace(/\s/g, "")}`} className="font-mono font-semibold text-brand">
                  {night.pic.phone}
                </a>
              </>
            )}
          </>
        ) : (
          <span className="text-muted">{t("ยังไม่มี PIC คืนนี้", "No PIC assigned tonight")}</span>
        )}
      </div>
      {!night.locked && (
        <>
          {g.state === "waiting" && (
            <>
              <div className="grid gap-2" style={{ gridTemplateColumns: "1.6fr 1fr" }}>
                <button type="button" disabled={pending} onClick={() => act.in(g)} className="display h-[52px] bg-ok text-[18px] text-white disabled:opacity-50">
                  {pending ? "…" : t("เช็คอิน", "CHECK IN")}
                </button>
                <button type="button" disabled={pending} onClick={() => act.noShow(g)} className="display h-[52px] border-[1.5px] border-edge bg-white text-[18px] disabled:opacity-50">
                  {t("ไม่มา", "NO-SHOW")}
                </button>
              </div>
              <button type="button" disabled={pending} onClick={() => act.noEntry(g)} className="display h-12 border-[1.5px] border-brand bg-white text-[17px] text-brand disabled:opacity-50">
                {t("ไม่ให้เข้า…", "NO ENTRY…")}
              </button>
            </>
          )}
          {g.state === "inside" && (
            <button type="button" disabled={pending} onClick={() => act.out(g)} className="display h-[52px] bg-ink text-[19px] text-white disabled:opacity-50">
              {pending ? "…" : t("เช็คเอาท์", "CHECK OUT")}
            </button>
          )}
          {g.venueMarked && (
            <button type="button" disabled={pending} onClick={() => act.undo(g)} className="h-11 border-[1.5px] border-edge bg-white text-[14px] font-semibold text-muted disabled:opacity-50">
              {t("ย้อนกลับ · บันทึกชื่อคุณ", "Undo · logged with your name")}
            </button>
          )}
        </>
      )}
      {night.locked && (
        <div className="bg-chip px-3 py-2 text-[12px] text-muted">
          {t("ล็อกแล้ว · เปลี่ยนได้โดย Full House เท่านั้น", "Locked. Only Full House can change it.")}
        </div>
      )}
    </div>
  );
}
