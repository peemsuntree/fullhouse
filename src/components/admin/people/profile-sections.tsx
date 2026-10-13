import Link from "next/link";
import { Badge, Empty } from "@/components/ui";
import { cn } from "@/lib/cn";
import { baht, margin } from "@/lib/money";
import type { Profile } from "@/server/queries/founder";
import { ApproveBankButton, PayeeReveal } from "./profile-client";
import { ReasonAction } from "./reason-action";
import { RateEdit } from "@/components/admin/rates/rate-forms";
import { FEE_LABEL, MISSING_LABEL, OFFER_LABEL, fmtStamp, shortDate } from "./labels";

const CARD = "border border-line bg-white";
const HEAD = "flex items-baseline justify-between gap-2 border-b border-line px-4 py-3";
const H = "display text-[22px] leading-none";
const MONO_S = "font-mono text-[11px] font-medium text-muted";

/* ───────── rotation ───────── */

export function RotationCard({ p, wide }: { p: Profile; wide?: boolean }) {
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>ROTATION · NIGHTS BY VENUE</span>
        <span className={MONO_S}>ATTENDED</span>
      </div>
      {p.rotation.length === 0 ? (
        <div className="px-4 py-4 text-[13px] text-muted">No attended nights in the last 4 months.</div>
      ) : (
        <div className="grid gap-px bg-hair font-mono text-[12px] font-medium" style={{ gridTemplateColumns: `${wide ? 180 : 110}px repeat(${p.months.length}, minmax(0,1fr))` }}>
          <span className="bg-white p-2" />
          {p.months.map((m) => (
            <span key={m.key} className="bg-white p-2 text-muted">
              {m.label}
            </span>
          ))}
          {p.rotation.map((r) => (
            <RotationRow key={r.venue} venue={r.venue} counts={r.counts} />
          ))}
        </div>
      )}
    </div>
  );
}

function RotationRow({ venue, counts }: { venue: string; counts: number[] }) {
  return (
    <>
      <span className="truncate bg-white p-2 font-sans text-[13px]">{venue}</span>
      {counts.map((n, i) => (
        <span key={i} className={cn("p-2 text-center font-semibold", n >= 2 ? "bg-brand text-white" : n ? "bg-brand-soft text-brand" : "bg-white text-edge")}>
          {n || "·"}
        </span>
      ))}
    </>
  );
}

/* ───────── rates ───────── */

/** Rates per venue. `editable` (the Rates tab) adds SET on each row: a standing rate for this KOL at that venue. */
export function RatesCard({ p, editable }: { p: Profile; editable?: boolean }) {
  const cols = editable ? "grid-cols-[minmax(0,1fr)_56px_80px_80px_80px_40px]" : "grid-cols-[minmax(0,1fr)_56px_80px_80px_80px]";
  const a = p.avg;
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>RATES</span>
        <span className={MONO_S}>
          {a.nights ? `90D AVG ${baht(a.venuePrice)} · NET ${baht(a.netPay)} · MARGIN ${baht(a.margin)} · ${a.nights} NIGHTS` : "NO ATTENDED NIGHTS IN 90 DAYS"}
        </span>
      </div>
      <div className={cn("grid gap-2 border-b border-line px-4 py-2 font-mono text-[10px] font-medium text-muted", cols)}>
        <span>VENUE</span>
        <span>SOURCE</span>
        <span className="text-right">VENUE</span>
        <span className="text-right">NET</span>
        <span className="text-right">MARGIN</span>
        {editable && <span />}
      </div>
      {p.rates.map((r) => (
        <div key={r.venueId} className={cn("grid items-center gap-2 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0", cols)}>
          <span className="truncate">
            {r.venue}
            {r.nights ? <span className="text-muted"> · {r.nights}×</span> : null}
          </span>
          <span className={cn("font-mono text-[9.5px] font-semibold", r.source === "rate" ? "text-ink" : "text-muted")} title={r.since ? `since ${r.since}` : undefined}>
            {r.source.toUpperCase()}
          </span>
          <span className="text-right font-mono text-[12px] font-semibold">{baht(r.venuePrice)}</span>
          <span className="text-right font-mono text-[12px] font-medium text-muted">{baht(r.netPay)}</span>
          <span className="text-right font-mono text-[12px] font-semibold">{r.venuePrice ? baht(margin(r.venuePrice, r.netPay)) : "—"}</span>
          {editable && <RateEdit personId={p.person.id} venueId={r.venueId} venuePrice={r.venuePrice} netPay={r.netPay} today={p.today} lowPct={p.lowPct} />}
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-2 bg-paper px-4 py-2.5 text-[12px] text-muted">
        <span>
          Tier default · {OFFER_LABEL[p.person.defaultOffer]} · {FEE_LABEL[p.person.defaultFeeTier]}
        </span>
        <span className="font-mono font-semibold text-ink">{p.tier ? `${baht(p.tier.venuePrice)} / ${baht(p.tier.netPay)}` : "no tier set"}</span>
      </div>
    </div>
  );
}

/* ───────── ratings ───────── */

export function RatingsCard({ p, limit }: { p: Profile; limit?: number }) {
  const list = limit ? p.ratings.slice(0, limit) : p.ratings;
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>RATINGS{p.avgRating !== null ? ` · ${p.avgRating.toFixed(1)} AVG` : ""}</span>
        <span className={MONO_S}>{p.ratings.length} RATED</span>
      </div>
      {list.length === 0 && <div className="px-4 py-4 text-[13px] text-muted">No venue ratings yet.</div>}
      {list.map((r) => (
        <div key={r.id} className="flex justify-between gap-2.5 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0">
          <span className="min-w-0">
            <b>{r.venue}</b> · <span className="text-muted">{shortDate(r.night)}{r.comment ? ` · ${r.comment}` : ""}</span>
          </span>
          <span className="shrink-0 tracking-[1px] text-brand">{"★".repeat(r.rating ?? 0) + "☆".repeat(5 - (r.rating ?? 0))}</span>
        </div>
      ))}
      {limit && p.ratings.length > limit && (
        <Link href="?tab=ratings" className="block px-4 py-2 text-right font-mono text-[11px] font-semibold text-brand">
          ALL {p.ratings.length} →
        </Link>
      )}
    </div>
  );
}

/* ───────── incidents ───────── */

const INC_TONE = { lateness: "warnSoft", conduct: "brandSoft", safety: "brand" } as const;

export function IncidentsCard({ p }: { p: Profile }) {
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>INCIDENTS · {p.incidents.length}</span>
      </div>
      {p.incidents.length === 0 && <div className="px-4 py-4 text-[13px] text-muted">None recorded.</div>}
      {p.incidents.map((i) => (
        <div key={i.id} className="flex flex-col gap-1 border-b border-hair px-4 py-3 text-[13px] last:border-b-0">
          <span>
            <Badge tone={INC_TONE[i.kind]} size={10}>
              {i.kind.toUpperCase()}
            </Badge>{" "}
            {i.venue ?? "—"} · {i.night ? shortDate(i.night) : fmtStamp(i.createdAt, false)}
            {i.by ? ` · by ${i.by}` : ""}
          </span>
          <span className="text-muted">{i.note}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────── payee ───────── */

export function PayeeCard({ p }: { p: Profile }) {
  const missing = p.readiness?.missing ?? null;
  const has = (k: string) => !!missing && !missing.includes(k);
  const notice = p.consents.find((c) => c.kind === "kol_notice" && !c.withdrawnAt);
  const status = !p.payee
    ? { l: "NO DETAILS", c: "text-brand" }
    : missing?.includes("needs_review")
      ? { l: "BANK CHANGE TO REVIEW", c: "text-warn-ink" }
      : missing && missing.length === 0
        ? { l: "READY TO PAY", c: "text-ok-ink" }
        : { l: `${missing?.length ?? 0} MISSING`, c: "text-brand" };
  const items: [boolean, string][] = [
    [has("legal_name"), "Legal name"],
    [has("tax_id"), "Tax ID"],
    [has("address"), "Address"],
    [has("bank_account"), `Bank${p.payee?.bank ? ` · ${p.payee.bank}${p.payee.accountLast4 ? ` •••${p.payee.accountLast4}` : ""}` : ""}`],
    [has("id_copy"), "ID copy"],
    [has("bank_book"), "Book bank copy"],
    [p.person.verified20, "Verified 20+"],
    [!!notice, notice ? `KOL Notice ${notice.version ?? ""}`.trim() : "KOL Notice"],
  ];
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>PAYEE</span>
        <span className={cn("font-mono text-[11px] font-semibold", status.c)}>{status.l}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5 px-4 py-3 text-[13px]">
        {items.map(([ok, l]) => (
          <span key={l} className={ok ? "" : "text-brand"}>
            {ok ? "✓" : "✕"} {l}
          </span>
        ))}
      </div>
      {p.payee?.needsReview && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hair bg-warn-soft px-4 py-2.5 text-[12px] text-warn-ink">
          <span>Bank details changed {fmtStamp(p.payee.updatedAt)}</span>
          <ApproveBankButton personId={p.person.id} />
        </div>
      )}
      {p.payee?.reviewedAt && !p.payee.needsReview && (
        <div className="px-4 pb-1 text-[12px] text-muted">
          Bank details approved by {p.payee.reviewedByName ?? "—"} · {fmtStamp(p.payee.reviewedAt, false)}
        </div>
      )}
      <div className="flex flex-col gap-2 px-4 pb-3 pt-1 text-[12px] text-muted">
        <span>
          {p.payee ? (p.payee.payeeType === "company" ? "Company → ภ.ง.ด.53" : "Individual → ภ.ง.ด.3") : "Payee type not set"}
          {missing && missing.length > 0 && <> · missing {missing.map((m) => MISSING_LABEL[m] ?? m).join(", ")}</>}
        </span>
        <PayeeReveal personId={p.person.id} hasPayee={!!p.payee} />
        {p.accessViews.length > 0 && (
          <details className="text-[11px]">
            <summary className="cursor-pointer font-mono font-medium">ACCESS LOG · {p.accessViews.length}</summary>
            <div className="mt-1 flex flex-col gap-0.5">
              {p.accessViews.map((a, i) => (
                <span key={i} className="font-mono">
                  {a.at} · {a.who ?? "—"} · {a.kind.replace("view_", "").replace("_", " ")}
                </span>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

/* ───────── venue blocks ───────── */

export function BlocksCard({ p }: { p: Profile }) {
  const active = p.blocks.filter((b) => !b.liftedAt);
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>VENUE BLOCKS · {active.length}</span>
      </div>
      {p.blocks.length === 0 && <div className="px-4 py-4 text-[13px] text-muted">Not blocked at any venue.</div>}
      {p.blocks.map((b) => (
        <div key={b.id} className={cn("flex items-center justify-between gap-3 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0", b.liftedAt && "opacity-60")}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span>
              <b>{b.venue}</b> · {b.source === "not_a_fit" ? "Not a fit" : b.source === "no_entry" ? "No entry + block" : b.source}
            </span>
            <span className="text-[12px] text-muted">
              {fmtStamp(b.createdAt, false)}
              {b.by ? ` · by ${b.by}` : ""}
              {b.note ? ` · ${b.note}` : ""}
              {b.liftedAt ? ` · lifted ${fmtStamp(b.liftedAt, false)} by ${b.liftedByName ?? "—"}: ${b.liftReason ?? ""}` : ""}
            </span>
          </div>
          {!b.liftedAt && <ReasonAction kind="liftBlock" id={b.id} name={`${p.person.nickname} @ ${b.venue}`} label="Lift…" variant="outlineInk" />}
        </div>
      ))}
    </div>
  );
}

/* ───────── consents ───────── */

const CONSENT_LABEL = { pdpa: "PDPA", photo_sharing: "Photo sharing", kol_notice: "KOL Notice" } as const;

export function ConsentsCard({ p }: { p: Profile }) {
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>CONSENTS</span>
      </div>
      {p.consents.length === 0 && <div className="px-4 py-4 text-[13px] text-muted">No consents recorded.</div>}
      {p.consents.map((c) => (
        <div key={c.id} className="flex justify-between gap-3 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0">
          <span>
            {CONSENT_LABEL[c.kind]}
            {c.version ? ` · ${c.version}` : ""}
          </span>
          <span className={cn("font-mono text-[12px]", c.withdrawnAt ? "text-brand" : "text-muted")}>
            {c.withdrawnAt ? `withdrawn ${fmtStamp(c.withdrawnAt, false)}` : `accepted ${fmtStamp(c.acceptedAt, false)}`}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ───────── bookings ───────── */

const BOOKING_TONE: Record<string, "okSoft" | "neutral" | "brandSoft" | "warnSoft" | "ink" | "brand"> = {
  attended: "okSoft",
  confirmed: "ink",
  requested: "neutral",
  declined: "neutral",
  cancelled: "neutral",
  no_show: "brandSoft",
  no_entry: "brand",
  disputed: "warnSoft",
};

export function BookingsTable({ p, limit }: { p: Profile; limit?: number }) {
  const list = limit ? p.bookings.slice(0, limit) : p.bookings;
  const cols = "90px minmax(0,1fr) 110px 80px 80px 80px minmax(0,1fr)";
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>BOOKINGS · {p.bookings.length}</span>
        <span className={MONO_S}>{p.upcoming} UPCOMING</span>
      </div>
      {list.length === 0 ? (
        <div className="px-4 py-4 text-[13px] text-muted">No bookings yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid gap-2 border-b border-line px-4 py-2 font-mono text-[10px] font-medium text-muted" style={{ gridTemplateColumns: cols }}>
              <span>NIGHT</span>
              <span>VENUE</span>
              <span>STATUS</span>
              <span className="text-right">VENUE</span>
              <span className="text-right">NET</span>
              <span className="text-right">MARGIN</span>
              <span>NOTE</span>
            </div>
            {list.map((b) => (
              <div key={b.id} className="grid items-center gap-2 border-b border-hair px-4 py-2 text-[13px] last:border-b-0" style={{ gridTemplateColumns: cols }}>
                <span className="font-mono text-[12px]">{shortDate(b.night, true)}</span>
                <span className="truncate">
                  {b.venue}
                  {b.pax > 1 ? <span className="text-muted"> · pax {b.pax}</span> : null}
                </span>
                <span>
                  {b.status === "disputed" ? (
                    <Link href={`/admin/m/disputes/${b.id}`}>
                      <Badge tone="warnSoft">DISPUTED →</Badge>
                    </Link>
                  ) : (
                    <Badge tone={BOOKING_TONE[b.status] ?? "neutral"}>{b.status.replace("_", "-").toUpperCase()}</Badge>
                  )}
                </span>
                <span className="text-right font-mono text-[12px]">{baht(b.venuePrice)}</span>
                <span className="text-right font-mono text-[12px] text-muted">{baht(b.netPay)}</span>
                <span className="text-right font-mono text-[12px] font-semibold">{b.venuePrice ? baht(margin(b.venuePrice, b.netPay)) : "—"}</span>
                <span className="truncate text-[12px] text-muted">
                  {[b.late && "late", b.leftEarly && "left early", b.statusReason].filter(Boolean).join(" · ") || ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {limit && p.bookings.length > limit && (
        <Link href="?tab=bookings" className="block px-4 py-2 text-right font-mono text-[11px] font-semibold text-brand">
          ALL {p.bookings.length} →
        </Link>
      )}
    </div>
  );
}

/* ───────── history ───────── */

function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v.length > 60 ? v.slice(0, 57) + "…" : v;
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (typeof v === "object") return "…";
  return String(v);
}

export function HistoryList({ p }: { p: Profile }) {
  const bk = new Map(p.bookings.map((b) => [b.id, `${b.venue} · ${shortDate(b.night)}`]));
  const blk = new Map(p.blocks.map((b) => [b.id, `block · ${b.venue}`]));
  const what = (t: string, id: string) => (t === "people" ? "Profile" : t === "payees" ? "Payee" : t === "bookings" ? `Booking · ${bk.get(id) ?? ""}` : t === "venue_blocks" ? (blk.get(id) ?? "Venue block") : t);
  return (
    <div className={CARD}>
      <div className={HEAD}>
        <span className={H}>HISTORY</span>
        <span className={MONO_S}>CHANGE LOG</span>
      </div>
      {p.history.length === 0 ? (
        <div className="p-4">
          <Empty title="No changes logged" />
        </div>
      ) : (
        p.history.map((h) => (
          <div key={h.id} className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 border-b border-hair px-4 py-2 text-[13px] last:border-b-0 max-md:grid-cols-1">
            <span className="font-mono text-[11px] text-muted">
              {fmtStamp(h.at)}
              <br />
              {h.by}
            </span>
            <span className="min-w-0">
              <span className="font-semibold">{what(h.table, h.recordId)}</span>{" "}
              {h.op === "insert" ? (
                <span className="text-muted">created</span>
              ) : h.op === "delete" ? (
                <span className="text-brand">deleted</span>
              ) : (
                <>
                  · <span className="font-mono text-[12px]">{h.field}</span> <span className="text-muted">{show(h.before)}</span> → <b>{show(h.after)}</b>
                </>
              )}
              {h.reason && <span className="block text-[12px] text-muted">Reason: {h.reason}</span>}
            </span>
          </div>
        ))
      )}
    </div>
  );
}
