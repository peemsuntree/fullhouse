import Link from "next/link";
import { sql } from "drizzle-orm";
import { Page } from "@/components/shell/app-shell";
import { ACTIVE, STATUS_META, STATUS_ORDER, type BookingStatus } from "@/components/admin/board/status";
import { withAuth } from "@/server/auth";
import { addDays, businessNight, dow, fmtNight, fmtTime, monthOf, weekOf } from "@/lib/time";
import { add, baht, sub } from "@/lib/money";
import { cn } from "@/lib/cn";

export const metadata = { title: "Bookings" };

type B = {
  id: string;
  night: string;
  venue_id: string;
  status: BookingStatus;
  pax: number;
  nickname: string;
  lists: string;
  arrival_at: string | null;
  late: boolean;
  left_early: boolean;
  venue_price: string | null;
  net_pay: string | null;
};

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export default async function BookingsBoard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tonight = businessNight();
  const view = sp.view === "calendar" ? "calendar" : "grid";
  const anchor = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : tonight;
  const wk = weekOf(anchor);
  const monthAnchor = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : tonight;
  const mo = monthOf(monthAnchor);
  const statusF = (sp.status && sp.status in STATUS_META ? sp.status : "") as BookingStatus | "";
  const [cellVenue, cellNight] = (sp.cell ?? "").split("_");

  const from = view === "grid" ? wk.start : weekOf(mo.start).start;
  const to = view === "grid" ? wk.end : addDays(weekOf(mo.end).start, 6);

  const { venues, nights, bookings } = await withAuth(async (tx) => {
    const venues = await tx.execute<{ id: string; name: string; stage: string }>(sql`
      select v.id, v.name, v.stage::text as stage from venues v
      where v.deleted_at is null and (v.stage in ('active','trial')
        or exists (select 1 from bookings b where b.venue_id = v.id and b.night between ${from} and ${to}))
      order by (v.stage = 'active') desc, v.name`);
    const nights = await tx.execute<{ venue_id: string; night: string; open_slots: number | null; closed: boolean; id: string }>(sql`
      select id, venue_id, night::text as night, open_slots, closed from venue_nights where night between ${from} and ${to}`);
    const bookings = await tx.execute<B>(sql`
      select b.id, b.night::text as night, b.venue_id, b.status::text as status, b.pax, p.nickname, array_to_string(p.lists, ',') as lists,
        b.arrival_at::text as arrival_at, b.late, b.left_early, b.venue_price, b.net_pay
      from bookings b join people p on p.id = b.person_id
      where b.night between ${from} and ${to}
      order by b.night, array_position(array['disputed','attended','confirmed','requested','no_show','no_entry','declined','cancelled'], b.status::text), p.nickname`);
    return { venues, nights, bookings };
  });

  const nightBy = new Map(nights.map((n) => [`${n.venue_id}_${n.night}`, n]));
  const shown = bookings.filter((b) => !statusF || b.status === statusF);
  const cellBookings = new Map<string, B[]>();
  for (const b of shown) cellBookings.set(`${b.venue_id}_${b.night}`, [...(cellBookings.get(`${b.venue_id}_${b.night}`) ?? []), b]);
  const counts = STATUS_ORDER.reduce<Record<string, number>>((m, s) => ((m[s] = bookings.filter((b) => b.status === s).length), m), {});

  const q = (patch: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = { view: sp.view, week: sp.week, month: sp.month, status: statusF || undefined, cell: sp.cell, ...patch };
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, v);
    return `/admin/bookings?${u}`;
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(wk.start, i));
  const [, m1, d1] = wk.start.split("-").map(Number);
  const [y2, m2, d2] = wk.end.split("-").map(Number);
  const weekLabel = `WEEK ${d1}${m1 !== m2 ? ` ${MON[m1 - 1]}` : ""} – ${d2} ${MON[m2 - 1]} ${y2}`;
  const [my, mm] = mo.start.split("-").map(Number);
  const prevMonth = mm === 1 ? `${my - 1}-12` : `${my}-${String(mm - 1).padStart(2, "0")}`;
  const nextMonth = mm === 12 ? `${my + 1}-01` : `${my}-${String(mm + 1).padStart(2, "0")}`;

  // selected cell (default: tonight at the first venue with bookings)
  const selKey =
    cellVenue && cellNight
      ? `${cellVenue}_${cellNight}`
      : view === "grid"
        ? ([...cellBookings.keys()].find((k) => k.endsWith(`_${tonight}`)) ?? [...cellBookings.keys()][0] ?? "")
        : "";
  const sel = selKey ? (cellBookings.get(selKey) ?? []) : [];
  const [selV, selN] = selKey.split("_");
  const selVenue = venues.find((v) => v.id === selV);
  const selNight = selKey ? nightBy.get(selKey) : undefined;
  const attendedSel = sel.filter((b) => b.status === "attended");
  const selVp = attendedSel.reduce((s, b) => add(s, b.venue_price), "0");
  const selNp = attendedSel.reduce((s, b) => add(s, b.net_pay), "0");
  const activeSel = sel.filter((b) => ACTIVE.has(b.status));
  const expVp = activeSel.reduce((s, b) => add(s, b.venue_price), "0");
  const expNp = activeSel.reduce((s, b) => add(s, b.net_pay), "0");

  return (
    <Page>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-[44px] leading-none lg:text-[56px]">BOOKINGS</h1>
          <div className="mt-1 flex items-center gap-2 font-mono text-[12px] font-medium text-muted">
            {view === "grid" ? (
              <>
                <span>{weekLabel}</span>
                <Link href={q({ week: addDays(wk.start, -7), cell: undefined })} className="px-1 text-ink hover:text-brand" aria-label="Previous week">
                  ‹
                </Link>
                <Link href={q({ week: addDays(wk.start, 7), cell: undefined })} className="px-1 text-ink hover:text-brand" aria-label="Next week">
                  ›
                </Link>
                {(sp.week || sp.cell) && (
                  <Link href={q({ week: undefined, cell: undefined })} className="text-brand">
                    THIS WEEK
                  </Link>
                )}
              </>
            ) : (
              <>
                <span>
                  {MON[mm - 1]} {my}
                </span>
                <Link href={q({ month: prevMonth })} className="px-1 text-ink hover:text-brand" aria-label="Previous month">
                  ‹
                </Link>
                <Link href={q({ month: nextMonth })} className="px-1 text-ink hover:text-brand" aria-label="Next month">
                  ›
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 border-[1.5px] border-ink">
          <Link href={q({ view: "calendar", cell: undefined })} className={cn("flex h-10 items-center px-4 text-[13px] font-semibold", view === "calendar" && "bg-ink text-white")}>
            Calendar
          </Link>
          <Link href={q({ view: undefined })} className={cn("flex h-10 items-center px-4 text-[13px] font-semibold", view === "grid" && "bg-ink text-white")}>
            All venues
          </Link>
        </div>
      </div>

      {/* legend + status filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Link href={q({ status: undefined })} className={cn("flex h-8 items-center border px-2.5 font-mono text-[11px] font-medium", !statusF ? "border-ink bg-ink text-white" : "border-line bg-white text-muted")}>
          ALL · {bookings.length}
        </Link>
        {STATUS_ORDER.map((s) => (
          <Link
            key={s}
            href={q({ status: statusF === s ? undefined : s })}
            className={cn(
              "flex h-8 items-center gap-1.5 border px-2.5 font-mono text-[11px] font-medium",
              statusF === s ? "border-ink bg-ink text-white" : "border-line bg-white text-muted",
            )}
          >
            <span className="inline-block h-2.5 w-2.5" style={{ background: STATUS_META[s].color, outline: s === "declined" || s === "cancelled" ? "1px solid #CFC7C1" : undefined }} />
            {STATUS_META[s].label} · {counts[s]}
          </Link>
        ))}
      </div>

      {view === "grid" ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 overflow-x-auto border border-line bg-white">
            <div className="min-w-[760px]">
              <div className="grid border-b border-line font-mono text-[11px] font-medium text-muted" style={{ gridTemplateColumns: GRID }}>
                <span className="px-3.5 py-2.5">VENUE</span>
                {days.map((d) => (
                  <span key={d} className={cn("border-l border-hair px-2.5 py-2.5", d === tonight && "text-brand")}>
                    {fmtNight(d, "en").toUpperCase().split(" ").slice(0, 2).join(" ")}
                  </span>
                ))}
              </div>
              {venues.map((v) => (
                <div key={v.id} className="grid min-h-[72px] border-b border-hair" style={{ gridTemplateColumns: GRID }}>
                  <Link href={`/admin/venues/${v.id}`} className="display px-3.5 py-3 text-[18px] leading-tight hover:text-brand">
                    {v.name.toUpperCase()}
                  </Link>
                  {days.map((d) => {
                    const key = `${v.id}_${d}`;
                    const n = nightBy.get(key);
                    const bs = cellBookings.get(key) ?? [];
                    const all = bookings.filter((b) => b.venue_id === v.id && b.night === d);
                    const used = all.filter((b) => ACTIVE.has(b.status)).reduce((s, b) => s + b.pax, 0);
                    const closed = !n || n.closed;
                    const text = closed && !all.length ? (n ? "closed" : "—") : n?.open_slots === null ? "slots?" : `${used}/${n?.open_slots ?? 0}`;
                    const isSel = key === selKey;
                    return (
                      <Link
                        key={d}
                        href={q({ cell: key })}
                        scroll={false}
                        className={cn(
                          "flex flex-col gap-1.5 border-l border-hair p-2 hover:bg-brand-tint",
                          closed && !all.length ? "bg-[#FAF8F6]" : "bg-white",
                          isSel && "relative z-[1] outline-2 outline-brand",
                        )}
                      >
                        <span className={cn("font-mono text-[12px] font-semibold", closed && !all.length ? "text-faint" : text === "slots?" ? "text-warn-ink" : "text-ink")}>
                          {text}
                        </span>
                        <div className="flex flex-wrap gap-0.5">
                          {bs.map((b) => (
                            <span
                              key={b.id}
                              title={`${b.nickname} · ${STATUS_META[b.status].label}`}
                              className="h-2.5 w-2.5"
                              style={{ background: STATUS_META[b.status].color, outline: b.status === "declined" || b.status === "cancelled" ? "1px solid #CFC7C1" : undefined }}
                            />
                          ))}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="border-2 border-ink bg-white">
            {selVenue && selN ? (
              <>
                <div className="border-b border-line px-4 py-3.5">
                  <div className="font-mono text-[11px] font-medium text-muted">
                    {fmtNight(selN, "en").toUpperCase()} · {selNight?.closed ? "CLOSED" : selNight?.open_slots != null ? `${selNight.open_slots} SLOTS` : "NO SLOTS SET"}
                  </div>
                  <div className="display text-[28px]">{selVenue.name.toUpperCase()}</div>
                  {selNight && (
                    <Link href={`/admin/shortlists/${selNight.id}`} className="font-mono text-[11px] font-semibold text-brand">
                      SHORTLIST →
                    </Link>
                  )}
                </div>
                {!sel.length && <div className="px-4 py-6 text-[13px] text-muted">No bookings{statusF ? ` with status ${STATUS_META[statusF].label.toLowerCase()}` : ""}.</div>}
                {sel.map((b) => {
                  const ff = b.lists.split(",").includes("ff") && !b.lists.split(",").includes("kol") && !b.lists.split(",").includes("main");
                  const bits = [ff ? "F&F" : "KOL", b.arrival_at ? `in ${fmtTime(b.arrival_at)}${b.late ? " late" : ""}` : null, b.left_early ? "left early" : null, b.pax > 1 ? `pax ${b.pax}` : null].filter(Boolean);
                  return (
                    <Link key={b.id} href={`/admin/bookings/${b.id}`} className="flex items-center justify-between gap-2 border-b border-hair px-4 py-2.5 text-[13px] hover:bg-brand-tint">
                      <span className="min-w-0 truncate">
                        <b>{b.nickname}</b> <span className="text-muted">· {bits.join(" · ")}</span>
                      </span>
                      <span className={cn("shrink-0 px-[7px] py-[3px] font-mono text-[10.5px] font-semibold", STATUS_META[b.status].badge)}>{STATUS_META[b.status].label}</span>
                    </Link>
                  );
                })}
                <div className="flex justify-between gap-2 px-4 py-3.5 font-mono text-[12px] font-semibold">
                  {attendedSel.length ? (
                    <>
                      <span>VENUE {baht(selVp)}</span>
                      <span>NET {baht(selNp)}</span>
                      <span className="text-ok-ink">MARGIN {baht(sub(selVp, selNp))}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-muted">EXPECTED</span>
                      <span>VENUE {baht(expVp)}</span>
                      <span className="text-ok-ink">MARGIN {baht(sub(expVp, expNp))}</span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="px-4 py-6 text-[13px] text-muted">Pick a cell to see that night&apos;s bookings.</div>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto border border-line bg-white">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-7 border-b border-line font-mono text-[11px] font-medium text-muted">
              {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
                <span key={d} className="border-l border-hair px-2.5 py-2 first:border-l-0">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 }, (_, i) => addDays(from, i)).map((d) => {
                const inMonth = d >= mo.start && d <= mo.end;
                const bs = shown.filter((b) => b.night === d);
                const openNights = nights.filter((n) => n.night === d && !n.closed && (n.open_slots ?? 0) > 0);
                const slots = openNights.reduce((s, n) => s + (n.open_slots ?? 0), 0);
                const used = bookings.filter((b) => b.night === d && ACTIVE.has(b.status)).reduce((s, b) => s + b.pax, 0);
                const c = STATUS_ORDER.map((s) => [s, bs.filter((b) => b.status === s).length] as const).filter(([, n]) => n > 0);
                return (
                  <Link
                    key={d}
                    href={`/admin/bookings?week=${d}${statusF ? `&status=${statusF}` : ""}`}
                    className={cn(
                      "flex min-h-[104px] flex-col gap-1.5 border-b border-l border-hair p-2 hover:bg-brand-tint",
                      dow(d) === 1 && "border-l-0",
                      !inMonth && "bg-[#FAF8F6] text-faint",
                    )}
                  >
                    <span className={cn("flex justify-between font-mono text-[11px] font-semibold", d === tonight && "text-brand")}>
                      <span>{Number(d.slice(8))}</span>
                      {slots > 0 && (
                        <span className="font-medium text-muted">
                          {used}/{slots} · {openNights.length}v
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {c.map(([s, n]) => (
                        <span key={s} className="flex items-center gap-1 font-mono text-[10.5px] font-semibold">
                          <span className="inline-block h-2.5 w-2.5" style={{ background: STATUS_META[s].color, outline: s === "declined" || s === "cancelled" ? "1px solid #CFC7C1" : undefined }} />
                          {n}
                        </span>
                      ))}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <p className="text-[12px] text-muted">
        Slots count everyone booked (requested, confirmed, attended, disputed). Only attended bookings reach invoices, payouts and the P&amp;L.
      </p>
    </Page>
  );
}

const GRID = "150px repeat(7, minmax(0,1fr))";
