"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { baht, marginPct, sub, toSatang, fromSatang } from "@/lib/money";
import type { Lang } from "@/lib/time";
import { Photo } from "@/components/ui";
import { PageHeader } from "@/components/shell/page-header";
import { Sheet } from "@/components/ui/client";
import { builderAdd, builderMove, builderPublish, builderRemove, builderSetPrice } from "@/server/actions/builder";

export type DayCell = {
  night: string;
  label: string;
  slots: string;
  state: string;
  tone: "on" | "off" | "muted";
  href: string | null;
  selected: boolean;
};

type Suggestion = {
  personId: string;
  nickname: string;
  igHandle: string;
  list: string;
  kind: "KOL" | "F&F";
  type: string | null;
  typeLine: string;
  followers: string;
  restDays: number | null;
  rating: number | null;
  lastHere: string | null;
  venuePrice: string | null;
  netPay: string | null;
  /** last_dow = last price here on the same weekday, last = last price here */
  priceSource: "last_dow" | "last" | "rate" | "tier" | "none";
  /** weekday of the "last" price, e.g. "SAT" */
  priceDow: string | null;
  photo: string | null;
};

export type Item = {
  id: string;
  personId: string;
  nickname: string;
  igHandle: string;
  kind: "KOL" | "F&F";
  typeLine: string;
  followers: string;
  photo: string | null;
  venuePrice: string | null;
  netPay: string | null;
  priceSource: "last_dow" | "last" | "rate" | "tier" | "manual" | "none";
  pax: number;
  source: "builder" | "application";
  decision: "picked" | "passed" | "sent" | null;
  passReason: string | null;
  lastSend: { night: string; venuePrice: string | null; netPay: string | null } | null;
  timesHere: number;
  rating: number | null;
  previewPhotos: string[];
};

export type BuilderProps = {
  lang: Lang;
  venueNightId: string;
  basePath: string;
  venueName: string;
  kicker: string;
  nightLabel: string;
  facts: string;
  status: "draft" | "published" | "confirmed" | null;
  publishedAt: string | null;
  publishedOn: string | null;
  nightPast: boolean;
  tooFar: boolean;
  lowMarginPct: number;
  days: DayCell[];
  slots: { open: number | null; closed: boolean; used: number; confirmed: number; requested: number; sub: string };
  budget: { label: string; budget: string | null; left: string | null; booked: string };
  suggestions: Suggestion[];
  hidden: { personId: string; nickname: string; reason: "blacklisted" | "inactive" | "blocked" | "booked_elsewhere"; why: string; photo: string | null }[];
  items: Item[];
  bookedThisWeek: boolean;
  marginAvg: string | null;
  budgetLeftRaw: string | null;
};

const CHIPS = ["All", "KOL", "F&F", "Model", "Influencer", "DJ"] as const;
const HIDDEN_KIND: Record<string, [string, string, string]> = {
  blacklisted: ["แบล็กลิสต์", "BLACKLISTED", "text-brand"],
  inactive: ["ไม่แอคทีฟ", "INACTIVE", "text-muted"],
  blocked: ["บล็อกที่ร้านนี้", "BLOCKED HERE", "text-warn-ink"],
  booked_elsewhere: ["จองที่อื่น", "BOOKED ELSEWHERE", "text-muted"],
};
const PASS: Record<string, string> = { not_a_fit: "Not a fit", not_tonight: "Not tonight", too_expensive: "Too expensive", other: "Other" };

const mono = "font-mono font-medium";

/** Where a price came from: LAST SAT / LAST / RATE / TIER / SET (typed by hand). */
function SrcTag({ src, dow }: { src: string; dow?: string | null }) {
  if (src === "none") return null;
  const label = src === "manual" ? "SET" : src === "last_dow" ? `LAST${dow ? ` ${dow}` : ""}` : src.toUpperCase();
  return <span className={cn(mono, "border border-edge px-[3px] py-px text-[9px] font-semibold text-muted")}>{label}</span>;
}

const whole = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "" : String(Math.round(Number(v))));
const digits = (v: string) => v.replace(/[^\d]/g, "");

export function BuilderView(p: BuilderProps) {
  const th = p.lang === "th";
  const t = (a: string, b: string) => (th ? a : b);
  const [chip, setChip] = useState<(typeof CHIPS)[number]>("All");
  const [q, setQ] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [preview, setPreview] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [pubErr, setPubErr] = useState<string | null>(null);
  const [itemErr, setItemErr] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, { vp?: string; np?: string }>>({});
  // prices typed on a suggested row before + Add (per person)
  const [sp, setSp] = useState<Record<string, { vp?: string; np?: string }>>({});

  const run = (key: string, fn: () => Promise<unknown>, onErr: (e: string) => void = setErr) => {
    setBusy(key);
    setErr(null);
    start(async () => {
      try {
        const r = (await fn()) as { error?: string } | undefined;
        if (r && typeof r === "object" && "error" in r && r.error) onErr(r.error);
      } catch (e) {
        onErr(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setBusy(null);
      }
    });
  };

  const ql = q.trim().toLowerCase().replace(/^@/, "");
  const sugg = useMemo(
    () =>
      p.suggestions
        .filter((s) => chip === "All" || (chip === "KOL" ? s.kind === "KOL" : chip === "F&F" ? s.kind === "F&F" : s.type === chip))
        .filter((s) => !ql || s.nickname.toLowerCase().includes(ql) || s.igHandle.toLowerCase().includes(ql)),
    [p.suggestions, chip, ql],
  );

  // live numbers (draft prices while typing)
  const priced = p.items.map((i) => {
    const d = drafts[i.id];
    const vp = d?.vp !== undefined ? d.vp : (i.venuePrice ?? "");
    const np = d?.np !== undefined ? d.np : (i.netPay ?? "");
    return { ...i, vp, np };
  });
  const total = priced.reduce((s, i) => s + toSatang(i.vp), 0);
  const unsent = priced.filter((i) => i.decision !== "sent").reduce((s, i) => s + toSatang(i.vp), 0);
  const marginSum = priced.reduce((s, i) => s + toSatang(i.vp) - toSatang(i.np), 0);
  const ffCount = p.items.filter((i) => i.kind === "F&F").length;
  const paxTotal = p.items.reduce((s, i) => s + i.pax, 0);
  const avgMargin = p.items.length ? fromSatang(Math.round(marginSum / p.items.length)) : null;
  const budgetAfter = p.budget.left === null ? null : fromSatang(toSatang(p.budget.left) - unsent);
  const pricedTotal = priced.filter((i) => toSatang(i.vp) > 0);
  const avgPct = pricedTotal.length
    ? Math.round(pricedTotal.reduce((s, i) => s + marginPct(i.vp, i.np), 0) / pricedTotal.length)
    : null;

  const published = p.status === "published" || p.status === "confirmed";
  const pubLabel =
    p.status === "confirmed"
      ? t("✓ ร้านยืนยันแล้ว", "✓ VENUE CONFIRMED")
      : p.status === "published"
        ? `✓ ${t("ส่งแล้ว", "PUBLISHED")} ${p.publishedAt ?? ""}`
        : `${t("ส่งให้", "PUBLISH TO")} ${p.venueName.toUpperCase()}`;
  const pubBg = published ? "bg-ink" : p.items.length ? "bg-brand" : "bg-faint";
  const blockers: string[] = [];
  if (p.nightPast) blockers.push(t("คืนนี้ผ่านไปแล้ว", "That night has passed."));
  else if (p.tooFar) blockers.push(t("ส่งลิสต์ได้ล่วงหน้าไม่เกินหนึ่งเดือน", "Shortlists go out up to a month ahead."));
  if (p.slots.closed || !p.slots.open) blockers.push(t("ร้านยังไม่ได้ตั้งสล็อตคืนนี้", "The venue hasn't set open slots for this night."));
  const pubNote = published
    ? t(
        `แจ้งผู้จัดการร้านทาง LINE และอีเมลแล้ว${p.publishedOn ? ` (${p.publishedOn})` : ""} ราคาบนลิสต์ถูกล็อก`,
        `Venue managers notified by LINE and email${p.publishedOn ? ` (${p.publishedOn})` : ""}. Prices are now fixed on this list.`,
      )
    : null;

  const publish = () => {
    setPubErr(null);
    if (!p.items.length) return setPubErr(t("เพิ่มคนก่อนส่ง", "Add people before publishing."));
    run("publish", () => builderPublish(p.venueNightId), setPubErr);
  };

  const savePrice = (i: Item, field: "vp" | "np", value: string) => {
    const vp = field === "vp" ? value : (drafts[i.id]?.vp ?? i.venuePrice ?? "");
    const np = field === "np" ? value : (drafts[i.id]?.np ?? i.netPay ?? "");
    const clean = (s: string) => s.replace(/[^\d.]/g, "");
    const same = (a: string | null, b: string) => toSatang(a ?? "") === toSatang(clean(b));
    if (same(i.venuePrice, vp) && same(i.netPay, np)) return;
    setItemErr((m) => ({ ...m, [i.id]: "" }));
    run(`price:${i.id}`, () => builderSetPrice(i.id, clean(vp) || null, clean(np) || null), (e) => setItemErr((m) => ({ ...m, [i.id]: e })));
  };

  const slotsLabel = p.slots.open === null ? "—" : String(p.slots.open);
  const onList = new Set(p.items.map((i) => i.personId));
  const hiddenCounts = p.hidden.reduce<Record<string, number>>((m, h) => ((m[h.reason] = (m[h.reason] ?? 0) + 1), m), {});
  const hiddenLabel = `${showHidden ? "▾" : "▸"} ${p.hidden.length} ${t("ซ่อน", "HIDDEN")}${
    p.hidden.length
      ? " — " +
        Object.entries(hiddenCounts)
          .map(([k, c]) => `${c} ${HIDDEN_KIND[k][th ? 0 : 1]}`)
          .join(" · ")
      : ""
  }`;

  const publishButton = (big?: boolean) => (
    <button
      type="button"
      onClick={publish}
      disabled={pending && busy === "publish"}
      className={cn("display text-white disabled:opacity-60", pubBg, big ? "h-[54px] w-full text-[22px]" : "h-12 px-[22px] text-[20px]")}
    >
      {busy === "publish" ? "…" : pubLabel}
    </button>
  );

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      {/* header */}
      <PageHeader
        kicker={
          <>
            <Link href={p.basePath} className="hover:text-ink">
              {t("ชอร์ตลิสต์", "SHORTLISTS")}
            </Link>{" "}
            / {p.kicker}
          </>
        }
        title={
          <>
            {p.nightLabel}{" "}
            <span className="text-brand">
              —{" "}
              {p.status === "published"
                ? t("ส่งแล้ว", "Published")
                : p.status === "confirmed"
                  ? t("ยืนยันแล้ว", "Confirmed")
                  : p.items.length
                    ? t("ร่าง", "Draft")
                    : t("ยังไม่เริ่ม", "Not started")}
            </span>
          </>
        }
        sub={p.facts}
        right={
          <div className="flex flex-col items-stretch gap-1.5 lg:items-end">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPreview(true)}
                className="h-12 flex-1 border-[1.5px] border-ink bg-white px-[18px] text-[14px] font-semibold lg:flex-none"
              >
                {t("ดูแบบที่ร้านเห็น", "Preview as venue")}
              </button>
              <div className="hidden lg:block">{publishButton()}</div>
            </div>
            {pubErr && <span className="text-[13px] font-semibold text-brand lg:max-w-[420px] lg:text-right">{pubErr}</span>}
          </div>
        }
      />

      {/* day strip */}
      <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <div className="grid min-w-[620px] grid-cols-7 gap-px border border-line bg-line lg:min-w-0">
          {p.days.map((d) => {
            const cls = cn(
              "flex flex-col gap-[3px] px-3 py-2.5",
              d.selected ? "bg-brand text-white" : d.tone === "off" ? "bg-paper text-faint" : d.tone === "muted" ? "bg-white text-faint" : "bg-white text-ink",
              d.href && !d.selected && "hover:bg-brand-tint",
            );
            const inner = (
              <>
                <span className={cn(mono, "text-[11px]")}>{d.label}</span>
                <span className="display text-[20px] leading-none">{d.slots}</span>
                <span className="text-[12px] opacity-85">{d.state}</span>
              </>
            );
            return d.href ? (
              <Link key={d.night} href={d.href} className={cls}>
                {inner}
              </Link>
            ) : (
              <div key={d.night} className={cls}>
                {inner}
              </div>
            );
          })}
        </div>
      </div>

      {/* stat tiles */}
      <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
        <Tile
          l={t("สล็อตที่เปิด", "OPEN SLOTS")}
          v={slotsLabel}
          sub={
            <>
              {p.slots.sub}
              {p.slots.used > 0 && (
                <span className="block">
                  {t(`ใช้แล้ว ${p.slots.used} · ยืนยัน ${p.slots.confirmed} · รอ ${p.slots.requested}`, `${p.slots.used} used · ${p.slots.confirmed} confirmed · ${p.slots.requested} requested`)}
                </span>
              )}
            </>
          }
          warn={p.slots.open === null && !p.slots.closed}
        />
        <Tile
          l={t("ในชอร์ตลิสต์", "ON SHORTLIST")}
          v={String(p.items.length)}
          sub={`${p.items.length - ffCount} KOL · ${ffCount} F&F${paxTotal !== p.items.length ? ` · ${paxTotal} ${t("คน (รวมกลุ่ม)", "pax with groups")}` : ""}`}
        />
        <Tile
          l={`${t("งบคงเหลือ", "BUDGET LEFT")} · ${t("สัปดาห์", "WEEK")} ${p.budget.label}`}
          v={p.budget.left === null ? "—" : baht(p.budget.left)}
          sub={
            p.budget.budget === null
              ? t("ร้านไม่ได้ตั้งงบรายสัปดาห์", "No weekly budget set")
              : p.bookedThisWeek
                ? t(`จองแล้ว ${baht(p.budget.booked)} จาก ${baht(p.budget.budget)}`, `${baht(p.budget.booked)} booked of ${baht(p.budget.budget)}`)
                : t("สัปดาห์นี้ยังไม่มีการจอง", "Nothing booked yet this week")
          }
          warn={p.budget.left !== null && toSatang(p.budget.left) < 0}
        />
        <Tile
          l={t("มาร์จิ้นเฉลี่ยในลิสต์", "AVG MARGIN ON LIST")}
          v={avgMargin ? baht(avgMargin) : "—"}
          sub={`${t("ราคาร้าน − ค่าตอบแทน", "Venue price − net pay")}${avgPct !== null ? ` · ${avgPct}%` : ""}`}
          warn={avgPct !== null && avgPct < p.lowMarginPct}
        />
      </div>

      {err && (
        <div className="flex items-start justify-between gap-3 bg-brand px-3 py-2.5 text-[13px] text-white">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} className="font-mono text-[11px]">
            ✕
          </button>
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
        {/* SUGGESTED */}
        <div className="order-2 min-w-0 border border-line bg-white xl:order-1">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3.5">
            <span className="display text-[24px]">{t("แนะนำ", "SUGGESTED")}</span>
            <div className="flex h-[38px] w-full items-center gap-2 border border-line px-2.5 sm:w-[220px]">
              <span className="text-muted">⌕</span>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("ค้นหาชื่อเล่นหรือ IG", "Search nickname or IG")}
                className="min-w-0 flex-1 bg-transparent text-[14px] outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setChip(c)}
                  className={cn("h-[34px] border px-3 text-[13px] font-medium", chip === c ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}
                >
                  {c === "All" ? t("ทั้งหมด", "All") : c}
                </button>
              ))}
            </div>
            <span className={cn(mono, "ml-auto text-[11px] text-muted")}>{t("เรียง: พัก ↓ แล้วเรตติ้ง ↓", "SORT: REST ↓ THEN RATING ↓")}</span>
          </div>

          {/* desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <div className="min-w-[600px]">
              <div
                className={cn(mono, "grid items-center gap-1.5 border-b border-line px-3 py-2.5 text-[10px] text-muted")}
                style={{ gridTemplateColumns: GRID }}
              >
                <span />
                <span>{t("คน · ลิสต์ · ประเภท", "PERSON · LIST · TYPE")}</span>
                <span className="text-right">{t("ผู้ติดตาม", "FOLLOW.")}</span>
                <span className="text-right">{t("พัก", "REST")}</span>
                <span className="text-right">{t("เรตติ้ง", "RATING")}</span>
                <span>{t("ราคาจาก", "FROM")}</span>
                <span className="text-right">{t("ราคาร้าน", "VENUE")}</span>
                <span className="text-right">{t("ค่าตอบแทน", "NET")}</span>
                <span className="text-right">{t("มาร์จิ้น", "MARGIN")}</span>
                <span />
              </div>
              {sugg.map((s) => {
                const on = onList.has(s.personId);
                const typed = sp[s.personId];
                const vp = typed?.vp ?? whole(s.venuePrice);
                const np = typed?.np ?? whole(s.netPay);
                const edited = vp !== whole(s.venuePrice) || np !== whole(s.netPay);
                const low = vp && toSatang(vp) > 0 && marginPct(vp, np || "0") < p.lowMarginPct;
                return (
                  <div
                    key={s.personId}
                    className={cn("grid items-center gap-1.5 border-b border-hair px-3 py-2.5 text-[14px]", on ? "bg-brand-soft" : "bg-white")}
                    style={{ gridTemplateColumns: GRID }}
                  >
                    <Photo src={s.photo} className="h-10 w-10" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="display truncate text-[20px] leading-[1.05]">{s.nickname}</span>
                        <span className={cn(mono, "shrink-0 text-[10px] font-semibold", s.kind === "F&F" ? "text-warn-ink" : s.list === "Reserve" ? "text-muted" : "text-ink")}>
                          {s.list}
                        </span>
                      </div>
                      <span className={cn(mono, "truncate text-[11px] text-muted")}>@{s.igHandle}</span>
                      <span className="truncate text-[12px] text-body2">
                        {s.typeLine}
                        {s.lastHere && <span className="text-muted"> · {t("ล่าสุด", "last")} {s.lastHere}</span>}
                      </span>
                    </div>
                    <span className={cn(mono, "text-right text-[13px]")}>{s.followers}</span>
                    <span className="text-right font-mono text-[13px] font-semibold">{s.restDays === null ? t("ไม่เคย", "Never") : `${s.restDays}d`}</span>
                    <span className={cn(mono, "text-right text-[13px]")}>{s.rating ? `★ ${s.rating.toFixed(1)}` : t("ใหม่", "new")}</span>
                    <span className="whitespace-nowrap">
                      <SrcTag src={edited ? "manual" : s.priceSource} dow={s.priceDow} />
                    </span>
                    <RowPrice value={vp} disabled={on} strong onChange={(v) => setSp((d) => ({ ...d, [s.personId]: { ...d[s.personId], vp: v } }))} />
                    <RowPrice value={np} disabled={on} onChange={(v) => setSp((d) => ({ ...d, [s.personId]: { ...d[s.personId], np: v } }))} />
                    <span className={cn("text-right font-mono text-[13px] font-semibold", low && "text-warn-ink")}>{vp ? baht(sub(vp, np || "0")) : "—"}</span>
                    <div className="pl-4">
                      <AddButton
                        on={on}
                        busy={busy === `add:${s.personId}`}
                        onAdd={() =>
                          run(`add:${s.personId}`, () => builderAdd(p.venueNightId, s.personId, edited ? { venuePrice: vp || null, netPay: np || null } : undefined))
                        }
                        t={t}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* phone cards */}
          <div className="md:hidden">
            {sugg.map((s) => {
              const on = onList.has(s.personId);
              return (
                <div key={s.personId} className={cn("flex gap-3 border-b border-hair px-4 py-3", on ? "bg-brand-soft" : "bg-white")}>
                  <Photo src={s.photo} className="h-14 w-14 shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="display truncate text-[20px] leading-[1.05]">{s.nickname}</span>
                      <span className={cn(mono, "text-[10px] font-semibold", s.kind === "F&F" ? "text-warn-ink" : "text-ink")}>{s.list}</span>
                    </div>
                    <span className={cn(mono, "truncate text-[11px] text-muted")}>
                      @{s.igHandle} · {s.followers}
                    </span>
                    <span className="truncate text-[12px] text-body2">{s.typeLine}</span>
                    <span className={cn(mono, "text-[11px] text-muted")}>
                      {t("พัก", "Rest")} {s.restDays === null ? t("ไม่เคย", "never") : `${s.restDays}d`} · {s.rating ? `★ ${s.rating.toFixed(1)}` : t("ใหม่", "new")}
                      {s.lastHere ? ` · ${t("ล่าสุด", "last")} ${s.lastHere}` : ""}
                    </span>
                    <span className="flex items-center gap-1.5 text-[12px]">
                      <SrcTag src={s.priceSource} dow={s.priceDow} />
                      <b className="font-mono">{s.venuePrice ? baht(s.venuePrice) : "—"}</b>
                      <span className="font-mono text-muted">/ {s.netPay ? baht(s.netPay) : "—"}</span>
                    </span>
                  </div>
                  <div className="w-[86px] shrink-0 self-center">
                    <AddButton on={on} busy={busy === `add:${s.personId}`} onAdd={() => run(`add:${s.personId}`, () => builderAdd(p.venueNightId, s.personId))} t={t} />
                  </div>
                </div>
              );
            })}
          </div>

          {!sugg.length && <div className="px-4 py-6 text-[14px] text-muted">{t("ไม่มีใครตรงกับตัวกรอง", "Nobody matches these filters.")}</div>}

          <button
            type="button"
            onClick={() => setShowHidden((x) => !x)}
            className={cn(mono, "w-full bg-[#FAF8F6] px-4 py-3.5 text-left text-[12px] text-muted")}
          >
            {hiddenLabel}
          </button>
          {showHidden &&
            p.hidden.map((h) => (
              <div key={h.personId} className="grid grid-cols-[44px_minmax(0,1.5fr)_minmax(0,3fr)] items-center gap-3 border-t border-hair bg-[#FAF8F6] px-4 py-2.5 text-faint">
                <Photo src={h.photo} className="h-11 w-11" dim />
                <span className="display truncate text-[20px] line-through">{h.nickname}</span>
                <span className="text-[13px]">
                  <span className={cn("font-mono text-[11px] font-semibold", HIDDEN_KIND[h.reason][2])}>{HIDDEN_KIND[h.reason][th ? 0 : 1]}</span> · {h.why}
                </span>
              </div>
            ))}
        </div>

        {/* SHORTLIST panel — stays in view while the suggestions scroll (scrolls itself if taller than the screen) */}
        <div className="order-1 flex flex-col border-2 border-ink bg-white xl:sticky xl:top-5 xl:order-2 xl:max-h-[calc(100dvh-40px)] xl:overflow-y-auto">
          <div className="flex items-baseline justify-between border-b border-line p-4">
            <span className="display text-[28px]">{t("ชอร์ตลิสต์", "SHORTLIST")}</span>
            <span className={cn(mono, "text-[12px] text-muted")}>
              {p.items.length} {t("คน", "PEOPLE")} · {slotsLabel} {t("สล็อต", "SLOTS")}
            </span>
          </div>
          {!p.items.length && <div className="px-4 py-[30px] text-[14px] text-muted">{t("เพิ่มคนจากรายการแนะนำ", "Add people from the suggestions.")}</div>}
          {priced.map((i, idx) => {
            const low = toSatang(i.vp) > 0 && marginPct(i.vp, i.np) < p.lowMarginPct;
            const m = toSatang(i.vp) > 0 ? baht(fromSatang(toSatang(i.vp) - toSatang(i.np))) : "—";
            const sent = i.decision === "sent";
            const srcLabel =
              i.priceSource === "rate"
                ? t("เรทการ์ด", "rate card")
                : i.priceSource === "tier"
                  ? t("ค่าเริ่มต้นของเทียร์", "tier default")
                  : i.priceSource === "manual"
                    ? t("ตั้งเอง", "set by hand")
                    : i.priceSource === "last_dow" || i.priceSource === "last"
                      ? t("ราคาครั้งก่อนที่ร้านนี้", "last price here")
                      : "";
            const hint = i.lastSend
              ? `${t("ครั้งก่อนที่นี่", "Last here")} ${baht(i.lastSend.venuePrice)} / ${baht(i.lastSend.netPay)} · ${i.lastSend.night}`
              : i.kind === "F&F" && !i.venuePrice
                ? t("F&F · ไม่ต้องใส่ราคาก็ได้", "F&F · price optional")
                : `${t("ไม่เคยส่งที่นี่", "Never sent here")}${srcLabel ? ` · ${srcLabel}` : ""}`;
            return (
              <div key={i.id} className="flex flex-col gap-2 border-b border-hair px-4 py-3">
                <div className="grid grid-cols-[28px_40px_minmax(0,1fr)_auto] items-center gap-2.5">
                  <span className="display text-[22px] text-brand">{idx + 1}</span>
                  <Photo src={i.photo} className="h-10 w-10" />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="display truncate text-[20px] leading-none">{i.nickname}</span>
                    <span className="flex flex-wrap gap-1">
                      {i.source === "application" && <Tag tone="ink">{t("สมัครเอง", "APPLIED")}</Tag>}
                      {i.pax > 1 && <Tag tone="ink">PAX {i.pax}</Tag>}
                      {i.kind === "F&F" && <Tag tone="warn">F&F</Tag>}
                      {i.decision === "picked" && <Tag tone="ok">{t("ร้านเลือก", "VENUE PICKED")}</Tag>}
                      {i.decision === "passed" && <Tag tone="muted">{`${t("ร้านผ่าน", "PASSED")} · ${PASS[i.passReason ?? "other"] ?? ""}`}</Tag>}
                      {sent && <Tag tone="brand">{t("ส่งเป็นการจองแล้ว", "SENT AS BOOKING")}</Tag>}
                    </span>
                  </div>
                  <div className="flex gap-0.5">
                    <IconBtn label="↑" disabled={idx === 0 || !!busy} onClick={() => run(`mv:${i.id}`, () => builderMove(i.id, "up"))} />
                    <IconBtn label="↓" disabled={idx === priced.length - 1 || !!busy} onClick={() => run(`mv:${i.id}`, () => builderMove(i.id, "down"))} />
                    <IconBtn label="✕" muted disabled={sent || !!busy} onClick={() => run(`rm:${i.id}`, () => builderRemove(i.id))} />
                  </div>
                </div>
                {/* own full-width line so it never gets cut off by the row buttons */}
                <span className={cn(mono, "pl-[38px] text-[11px] leading-snug text-muted")}>{hint}</span>
                <div className="grid grid-cols-[1fr_1fr_90px] items-end gap-1.5 pl-[38px]">
                  <PriceInput
                    label={t("ราคาร้าน", "VENUE PRICE")}
                    strong
                    disabled={sent}
                    value={i.vp}
                    onChange={(v) => setDrafts((d) => ({ ...d, [i.id]: { ...d[i.id], vp: v } }))}
                    onCommit={(v) => savePrice(i, "vp", v)}
                  />
                  <PriceInput
                    label={t("ค่าตอบแทน", "NET PAY")}
                    disabled={sent}
                    value={i.np}
                    onChange={(v) => setDrafts((d) => ({ ...d, [i.id]: { ...d[i.id], np: v } }))}
                    onCommit={(v) => savePrice(i, "np", v)}
                  />
                  <div className="pb-1.5 text-right">
                    <div className={cn(mono, "text-[9.5px] text-muted")}>{low ? t("มาร์จิ้นต่ำ", "LOW MARGIN") : t("มาร์จิ้น", "MARGIN")}</div>
                    <div className={cn("font-mono text-[13px] font-semibold", low ? "text-warn-ink" : "text-ok-ink")}>
                      {m}
                      {toSatang(i.vp) > 0 && <span className="ml-1 text-[10.5px] font-medium">{marginPct(i.vp, i.np)}%</span>}
                    </div>
                  </div>
                </div>
                {busy === `price:${i.id}` && <span className={cn(mono, "pl-[38px] text-[10.5px] text-muted")}>{t("กำลังบันทึก…", "Saving…")}</span>}
                {itemErr[i.id] && <span className="pl-[38px] text-[12px] font-semibold text-brand">{itemErr[i.id]}</span>}
              </div>
            );
          })}
          <div className="flex flex-col gap-2.5 border-b border-line p-4 text-[14px]">
            <Line l={t("ถ้าร้านเลือกทุกคน", "If the venue picks all")} v={baht(fromSatang(total))} />
            <Line
              l={t("งบคงเหลือหลังจากนั้น", "Budget left after")}
              v={budgetAfter === null ? t("ไม่ได้ตั้งงบ", "No budget set") : baht(budgetAfter)}
              tone={budgetAfter !== null && toSatang(budgetAfter) < 0 ? "brand" : undefined}
            />
            <Line l={t("มาร์จิ้น Full House", "Full House margin")} v={baht(fromSatang(marginSum))} tone="ok" />
            {budgetAfter !== null && toSatang(budgetAfter) < 0 && (
              <span className="text-[12px] text-brand">{t("เกินงบ", "Over budget")}</span>
            )}
          </div>
          <div className="flex flex-col gap-2.5 p-4">
            {/* every add and price change is stored right away — publish when ready (e.g. build the week ahead) */}
            {!published && p.items.length > 0 && (
              <span className={cn(mono, "text-[11px] font-semibold", pending ? "text-muted" : "text-ok-ink")}>
                {pending ? t("กำลังบันทึก…", "SAVING…") : t("✓ บันทึกร่างแล้ว · ยังไม่ส่งให้ร้าน", "✓ DRAFT SAVED · NOT SENT")}
              </span>
            )}
            {publishButton(true)}
            {pubErr && <span className="text-[13px] font-semibold text-brand">{pubErr}</span>}
            {!published && blockers.length > 0 && <span className="text-[12px] font-semibold text-warn-ink">{blockers.join(" ")}</span>}
            {pubNote && <span className="text-[12px] leading-normal text-muted">{pubNote}</span>}
          </div>
        </div>
      </div>

      <Sheet open={preview} onClose={() => setPreview(false)} title={`${t("มุมมองร้าน", "VENUE VIEW")} · ${p.venueName.toUpperCase()} · ${p.nightLabel.toUpperCase()}`} edge="ink">
        <VenuePreview items={p.items} t={t} />
      </Sheet>
    </div>
  );
}

// photo · person (+ last here) · followers · rest · rating · price from · venue price · net · margin · add
// spare width is shared by every column (not just the name), so wide screens don't open a gap mid-row
const GRID = "40px minmax(110px,2.4fr) minmax(46px,0.8fr) minmax(38px,0.6fr) minmax(44px,0.7fr) minmax(56px,0.8fr) minmax(64px,1fr) minmax(60px,1fr) minmax(58px,0.9fr) 80px";

function Tile({ l, v, sub: s, warn }: { l: string; v: string; sub: React.ReactNode; warn?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-white p-4">
      <span className={cn(mono, "text-[11px] text-muted")}>{l}</span>
      <span className={cn("display truncate text-[30px] leading-none lg:text-[36px]", warn && "text-brand")}>{v}</span>
      <span className="text-[12px] text-muted">{s}</span>
    </div>
  );
}

function Tag({ children, tone }: { children: React.ReactNode; tone: "ink" | "ok" | "warn" | "muted" | "brand" }) {
  const c = {
    ink: "border border-ink text-ink",
    ok: "bg-ok-soft text-ok-ink",
    warn: "bg-warn-soft text-warn-ink",
    muted: "bg-chip text-muted",
    brand: "bg-brand-soft text-brand",
  }[tone];
  return <span className={cn("px-1 py-px font-mono text-[9px] font-semibold", c)}>{children}</span>;
}

function Line({ l, v, tone }: { l: string; v: string; tone?: "ok" | "brand" }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted">{l}</span>
      <span className={cn("font-mono text-[14px] font-semibold", tone === "ok" && "text-ok-ink", tone === "brand" && "text-brand")}>{v}</span>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, muted }: { label: string; onClick: () => void; disabled?: boolean; muted?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn("h-9 w-8 border border-line bg-white disabled:opacity-35", muted && "text-muted")}
      aria-label={label === "✕" ? "Remove" : label === "↑" ? "Move up" : "Move down"}
    >
      {label}
    </button>
  );
}

/** Small inline price box on a suggested row (whole baht). */
function RowPrice({ value, onChange, disabled, strong }: { value: string; onChange: (v: string) => void; disabled?: boolean; strong?: boolean }) {
  return (
    <input
      value={value}
      inputMode="numeric"
      disabled={disabled}
      onChange={(e) => onChange(digits(e.target.value))}
      placeholder="—"
      className={cn(
        "h-8 w-full min-w-0 border border-edge bg-white px-1.5 text-right font-mono text-[13px] outline-none focus:border-ink disabled:border-transparent disabled:bg-transparent",
        strong ? "font-semibold" : "text-body2",
      )}
    />
  );
}

function AddButton({ on, busy, onAdd, t }: { on: boolean; busy: boolean; onAdd: () => void; t: (a: string, b: string) => string }) {
  return (
    <button
      type="button"
      disabled={on || busy}
      onClick={onAdd}
      className={cn(
        "h-[36px] w-full whitespace-nowrap border-[1.5px] px-1 text-[12.5px] font-semibold",
        on ? "border-brand bg-white text-brand" : "border-ink bg-ink text-white disabled:opacity-60",
      )}
    >
      {busy ? "…" : on ? t("✓ เพิ่มแล้ว", "✓ Added") : t("+ เพิ่ม", "+ Add")}
    </button>
  );
}

function PriceInput({
  label,
  value,
  onChange,
  onCommit,
  strong,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onCommit: (v: string) => void;
  strong?: boolean;
  disabled?: boolean;
}) {
  const shown = value ? String(Math.round(Number(value.replace(/[^\d.]/g, "")) || 0) || "") : "";
  return (
    <label className="flex flex-col gap-0.5">
      <span className={cn(mono, "text-[9.5px] text-muted")}>{label}</span>
      <span className={cn("flex h-9 items-center gap-0.5 px-2", strong ? "border-[1.5px] border-ink" : "border border-edge", disabled && "bg-paper")}>
        <span className="font-mono text-[12px] font-semibold">฿</span>
        <input
          inputMode="numeric"
          disabled={disabled}
          value={shown}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))}
          onBlur={(e) => onCommit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="w-full min-w-0 bg-transparent font-mono text-[13px] font-semibold outline-none"
          placeholder="0"
        />
      </span>
    </label>
  );
}

/** What the venue sees (V2): photos, nickname, type, followers, its own price. Never net pay or margin. */
function VenuePreview({ items, t }: { items: Item[]; t: (a: string, b: string) => string }) {
  if (!items.length) return <div className="py-6 text-[14px] text-muted">{t("ยังไม่มีใครในลิสต์", "Nobody on the list yet.")}</div>;
  return (
    <div className="flex flex-col gap-3">
      {items.map((i) => (
        <div key={i.id} className="border border-line">
          <div className="grid grid-cols-3 gap-0.5">
            {[0, 1, 2].map((k) => (
              <Photo key={k} src={i.previewPhotos[k] ?? null} ratio="3/4" />
            ))}
          </div>
          <div className="flex items-end justify-between gap-3 p-3">
            <div className="min-w-0">
              <div className="display truncate text-[24px] leading-none">{i.nickname}</div>
              <div className="mt-0.5 font-mono text-[11px] font-medium text-ink">@{i.igHandle}</div>
              <div className="mt-1 text-[12px] text-body2">
                {i.typeLine} · {i.followers} {t("ผู้ติดตาม", "followers")}
                {i.pax > 1 ? ` · ${t("กลุ่ม", "group of")} ${i.pax}` : ""}
              </div>
              <div className="font-mono text-[11px] text-muted">
                {i.timesHere ? t(`มาที่นี่ ${i.timesHere} ครั้ง`, `${i.timesHere}× here`) : t("ครั้งแรกที่นี่", "First time here")}
                {i.rating ? ` · ★ ${i.rating.toFixed(1)}` : ""}
              </div>
            </div>
            <div className="display shrink-0 text-[22px]">{i.venuePrice && toSatang(i.venuePrice) > 0 ? baht(i.venuePrice) : t("ไม่มีค่าใช้จ่าย", "No charge")}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
