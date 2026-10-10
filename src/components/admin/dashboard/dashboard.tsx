import Link from "next/link";
import { Badge, Empty, Label, type Tone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { baht } from "@/lib/money";
import { fmtNight } from "@/lib/time";
import type { Need, NeedTone, dashboardData } from "@/server/queries/founder";

type D = Awaited<ReturnType<typeof dashboardData>>;

const H = "display text-[24px] leading-none";

export function KpiRow({ d }: { d: D }) {
  const blocked = d.blocked.length;
  const kpis: { l: string; v: string; s: string; href: string; hot?: boolean; tone?: "brand" }[] = [
    {
      l: "TONIGHT",
      v: `${d.totals.booked} / ${d.totals.slots}`,
      s: `booked across ${d.tonight.length} venue${d.tonight.length === 1 ? "" : "s"} · ${d.totals.arrived} arrived`,
      href: "/admin/bookings",
      hot: true,
    },
    {
      l: "MARGIN THIS WEEK",
      v: baht(d.weekMarginTotal),
      s: `${shortRange(d.week.start, d.week.end)} · attended only`,
      href: "/admin/money/pnl",
    },
    {
      l: "CASH · " + fmtNight(d.month.start, "en", { dow: false }).split(" ")[1].toUpperCase(),
      v: baht(d.cash.net),
      s: "after venue WHT, KOL pay, expenses",
      href: "/admin/money/pnl",
    },
    {
      l: "OVERDUE INVOICES",
      v: d.overdue.length ? `${d.overdue.length} · ${baht(d.overdueTotal)}` : "0",
      s: d.overdue.length ? d.overdue.map((o) => o.venue).slice(0, 2).join(", ") : "nothing overdue",
      href: "/admin/money/receipts",
      tone: d.overdue.length ? "brand" : undefined,
    },
    {
      l: "PAYOUTS DUE",
      v: `${d.due.length} · ${baht(d.dueTotal)}`,
      s: blocked ? `${blocked} blocked — missing details` : "none blocked",
      href: "/admin/money/payrun",
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-3 lg:grid-cols-5">
      {kpis.map((k) => (
        <Link
          key={k.l}
          href={k.href}
          className={cn("flex min-w-0 flex-col gap-1.5 p-4 transition hover:brightness-[.97]", k.hot ? "bg-brand text-white" : "bg-white text-ink")}
        >
          <span className="font-mono text-[11px] font-medium opacity-80">{k.l}</span>
          <span className={cn("display truncate text-[30px] leading-none xl:text-[38px]", k.tone === "brand" && "text-brand")}>{k.v}</span>
          <span className="text-[12px] opacity-80">{k.s}</span>
        </Link>
      ))}
    </div>
  );
}

function shortRange(a: string, b: string) {
  return `${fmtNight(a, "en", { dow: false })} – ${fmtNight(b, "en", { dow: false })}`;
}

export function TonightTable({ d }: { d: D }) {
  const cols = "minmax(0,1.4fr) 70px 100px 80px 90px 90px minmax(0,1.2fr)";
  return (
    <div className="border border-line bg-white">
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3.5">
        <span className={H}>ALL VENUES TONIGHT</span>
        <span className="font-mono text-[11px] font-medium text-muted">
          {fmtNight(d.night, "en").toUpperCase()} · LOCKS {String(d.lockHour).padStart(2, "0")}:00
        </span>
      </div>
      {d.tonight.length === 0 ? (
        <div className="p-4">
          <Empty title="No venue nights tonight">No venue has open slots or bookings for {fmtNight(d.night, "en")}.</Empty>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="label grid gap-3 border-b border-line px-4 py-2.5" style={{ gridTemplateColumns: cols, fontSize: 10.5 }}>
              <span>VENUE</span>
              <span>SLOTS</span>
              <span>BOOKED</span>
              <span>ARRIVED</span>
              <span>PIC</span>
              <span className="text-right">MARGIN</span>
              <span>FLAG</span>
            </div>
            {d.tonight.map((t) => {
              const flags: { l: string; tone: string; href?: string }[] = [];
              if (t.disputed) flags.push({ l: `${t.disputed} disputed`, tone: "text-warn-ink font-semibold", href: t.dispute_id ? `/admin/m/disputes/${t.dispute_id}` : undefined });
              if (t.late) flags.push({ l: `${t.late} late`, tone: "text-warn-ink" });
              if (t.no_show) flags.push({ l: `${t.no_show} no-show`, tone: "text-brand" });
              if (t.requested) flags.push({ l: `${t.requested} awaiting PIC`, tone: "text-muted" });
              const open = (t.open_slots ?? 0) - t.booked;
              if (open > 0) flags.push({ l: `${open} slot${open > 1 ? "s" : ""} unfilled`, tone: "text-muted" });
              if (open < 0) flags.push({ l: `${-open} over slots`, tone: "text-brand" });
              if (!t.arrived && t.booked && !t.disputed) flags.push({ l: `starts ${t.check_in.slice(0, 5)}`, tone: "text-muted" });
              return (
                <div key={t.venue_id} className="grid items-center gap-3 border-b border-hair px-4 py-3 text-[14px] last:border-b-0" style={{ gridTemplateColumns: cols }}>
                  <Link href={`/admin/venues/${t.venue_id}`} className="display truncate text-[20px] leading-none uppercase hover:text-brand">
                    {t.name}
                  </Link>
                  <span className="font-mono text-[13px] font-medium">{t.open_slots ?? "—"}</span>
                  <span className="font-mono text-[13px] font-medium">
                    {t.booked}
                    {t.ff ? <span className="text-muted"> ({t.ff} F&F)</span> : null}
                  </span>
                  <span className="font-mono text-[13px] font-semibold">{t.arrived}</span>
                  <span className="truncate">{t.pic ?? "—"}</span>
                  <span className="text-right font-mono text-[13px] font-semibold">{baht(t.margin)}</span>
                  <span className="flex flex-wrap gap-x-2 text-[12px]">
                    {flags.length === 0 ? (
                      <span className="text-muted">—</span>
                    ) : (
                      flags.map((f, i) =>
                        f.href ? (
                          <Link key={i} href={f.href} className={cn(f.tone, "underline underline-offset-2")}>
                            {f.l}
                          </Link>
                        ) : (
                          <span key={i} className={f.tone}>
                            {f.l}
                          </span>
                        ),
                      )
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function MarginBars({ d }: { d: D }) {
  const max = Math.max(1, ...d.weekMargin.map((w) => Number(w.margin)));
  return (
    <div className="flex flex-col gap-3 border border-line bg-white p-4">
      <div className="flex items-baseline justify-between">
        <span className={H}>MARGIN BY VENUE · WEEK</span>
        <span className="font-mono text-[11px] font-medium text-muted">{shortRange(d.week.start, d.week.end).toUpperCase()}</span>
      </div>
      {d.weekMargin.length === 0 ? (
        <span className="text-[13px] text-muted">No attended bookings yet this week.</span>
      ) : (
        d.weekMargin.map((w, i) => (
          <Link key={w.venue_id} href={`/admin/venues/${w.venue_id}`} className="grid grid-cols-[110px_minmax(0,1fr)_88px] items-center gap-2.5 text-[13px] hover:text-brand">
            <span className="truncate">{w.name}</span>
            <div className="h-3.5 bg-hair">
              <div className={cn("h-3.5", i === 0 ? "bg-brand" : "bg-ink")} style={{ width: `${Math.max(2, (Number(w.margin) / max) * 100)}%` }} />
            </div>
            <span className="text-right font-mono text-[12px] font-semibold">
              {baht(w.margin)}
              <span className="block text-[10px] font-medium text-muted">{w.attended} attended</span>
            </span>
          </Link>
        ))
      )}
    </div>
  );
}

const NEED_TONE: Record<NeedTone, Tone> = { warn: "warnSoft", brand: "brandSoft", neutral: "neutral", brandSolid: "brand" };

export function NeedsList({ needs }: { needs: Need[] }) {
  return (
    <div className="border border-line bg-white">
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3.5">
        <span className={H}>NEEDS YOU</span>
        {needs.length > 0 && <span className="font-mono text-[11px] font-semibold text-brand">{needs.length}</span>}
      </div>
      {needs.length === 0 ? (
        <div className="px-4 py-4 text-[13px] text-muted">All clear — nothing waiting on a founder.</div>
      ) : (
        <div className="max-h-[520px] overflow-y-auto">
          {needs.map((n, i) => (
            <Link key={i} href={n.href} className="flex items-center justify-between gap-2.5 border-b border-hair px-4 py-3 last:border-b-0 hover:bg-paper">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[14px] font-semibold">{n.title}</span>
                <span className="truncate text-[12px] text-muted">{n.sub}</span>
              </div>
              <Badge tone={NEED_TONE[n.tone]} className="shrink-0">
                {n.tag}
              </Badge>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function VatCard({ d }: { d: D }) {
  const { gross, threshold, warn, crossLabel } = d.vat;
  const pct = threshold ? Math.min(100, (gross / threshold) * 100) : 0;
  const year = d.today.slice(0, 4);
  return (
    <div className="flex flex-col gap-2 border border-line bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={H}>VAT THRESHOLD</span>
        <span className="font-mono text-[13px] font-semibold">
          {baht(gross)} / {baht(threshold)}
        </span>
      </div>
      <div className="relative h-3 bg-hair">
        <div className={cn("h-3", gross >= warn ? "bg-brand" : "bg-ink")} style={{ width: `${pct}%` }} />
        <div className="absolute -bottom-1 -top-1 w-0.5 bg-brand" style={{ left: `${(warn / threshold) * 100}%` }} />
      </div>
      <span className="text-[12px] text-muted">
        Gross receipts {year} · {Math.round(pct)}%
        {gross >= threshold
          ? " · over the threshold — register for VAT within 30 days."
          : crossLabel
            ? ` · at this pace you cross ${baht(threshold)} around ${crossLabel}.`
            : " · no receipts recorded yet this year."}{" "}
        Red mark = {baht(warn)} early-warning.
      </span>
    </div>
  );
}

export function CashNote({ d }: { d: D }) {
  return (
    <div className="flex flex-col gap-1 border border-line bg-white p-4">
      <Label size={10}>CASH THIS MONTH</Label>
      <div className="grid grid-cols-3 gap-2 font-mono text-[12px]">
        <span>
          <span className="block text-[10px] text-muted">RECEIPTS</span>
          {baht(d.cash.receipts)}
        </span>
        <span>
          <span className="block text-[10px] text-muted">KOL PAID</span>
          {d.cash.payments ? "−" : ""}
          {baht(d.cash.payments)}
        </span>
        <span>
          <span className="block text-[10px] text-muted">EXPENSES</span>
          {d.cash.expenses ? "−" : ""}
          {baht(d.cash.expenses)}
        </span>
      </div>
    </div>
  );
}
