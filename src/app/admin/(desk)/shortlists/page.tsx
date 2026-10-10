import Link from "next/link";
import { sql } from "drizzle-orm";
import { Page } from "@/components/shell/app-shell";
import { Badge, Empty, Label, Stats } from "@/components/ui";
import { NightCreateForm, SlotsInline } from "@/components/builder/night-forms";
import { withAuth } from "@/server/auth";
import { addDays, businessNight, fmtNight } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata = { title: "Shortlists" };

type Row = {
  id: string;
  night: string;
  venue_id: string;
  venue: string;
  area: string | null;
  open_slots: number | null;
  closed: boolean;
  pic_id: string | null;
  pic: string | null;
  status: "draft" | "published" | "confirmed" | null;
  items: number;
  picked: number;
  passed: number;
  sent: number;
  used: number;
  confirmed: number;
};

const STATUS: Record<string, { l: string; tone: "neutral" | "warnSoft" | "brandSoft" | "okSoft" | "ink" }> = {
  none: { l: "NO LIST", tone: "neutral" },
  draft: { l: "DRAFT", tone: "warnSoft" },
  published: { l: "PUBLISHED", tone: "brandSoft" },
  confirmed: { l: "CONFIRMED", tone: "okSoft" },
};

export default async function ShortlistsIndex({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const weeks = Math.min(4, Math.max(2, Number(sp.weeks) || 2));
  const from = businessNight();
  const to = addDays(from, weeks * 7 - 1);
  const venueF = sp.venue || "";
  const picF = sp.pic || "";
  const statusF = sp.status || "";

  const { rows, venues, pics } = await withAuth(async (tx) => {
    const rows = await tx.execute<Row>(sql`
      select n.id, n.night::text as night, v.id as venue_id, v.name as venue, v.area, n.open_slots, n.closed,
        v.pic_user_id as pic_id, u.name as pic, s.status::text as status,
        coalesce(i.items, 0)::int as items, coalesce(i.picked, 0)::int as picked, coalesce(i.passed, 0)::int as passed, coalesce(i.sent, 0)::int as sent,
        coalesce(b.used, 0)::int as used, coalesce(b.confirmed, 0)::int as confirmed
      from venue_nights n
      join venues v on v.id = n.venue_id and v.deleted_at is null
      left join users u on u.id = v.pic_user_id
      left join shortlists s on s.venue_night_id = n.id
      left join lateral (
        select count(*) filter (where removed_at is null) as items,
          count(*) filter (where removed_at is null and decision = 'picked') as picked,
          count(*) filter (where removed_at is null and decision = 'passed') as passed,
          count(*) filter (where decision = 'sent') as sent
        from shortlist_items where shortlist_id = s.id) i on true
      left join lateral (
        select sum(pax) filter (where status in ('requested','confirmed','attended','disputed')) as used,
          sum(pax) filter (where status in ('confirmed','attended','disputed')) as confirmed
        from bookings where venue_night_id = n.id) b on true
      where n.night between ${from} and ${to}
        and (n.closed = false or s.id is not null)
      order by n.night, v.name`);
    const venues = await tx.execute<{ id: string; name: string; stage: string }>(
      sql`select id, name, stage::text as stage from venues where deleted_at is null order by (stage in ('active','trial')) desc, name`,
    );
    const pics = await tx.execute<{ id: string; name: string }>(
      sql`select distinct u.id, u.name from venues v join users u on u.id = v.pic_user_id where v.deleted_at is null order by u.name`,
    );
    return { rows, venues, pics };
  });

  const filtered = rows.filter(
    (r) =>
      (!venueF || r.venue_id === venueF) &&
      (!picF || r.pic_id === picF) &&
      (!statusF || (statusF === "none" ? !r.status || (r.status === "draft" && !r.items) : statusF === "noslots" ? r.open_slots === null : r.status === statusF)),
  );
  const byNight = new Map<string, Row[]>();
  for (const r of filtered) byNight.set(r.night, [...(byNight.get(r.night) ?? []), r]);

  const open = rows.filter((r) => !r.closed && (r.open_slots ?? 0) > 0);
  const noSlots = rows.filter((r) => r.open_slots === null && !r.closed).length;
  const notStarted = open.filter((r) => !r.status || (r.status === "draft" && !r.items)).length;
  const drafts = open.filter((r) => r.status === "draft" && r.items > 0).length;
  const published = open.filter((r) => r.status === "published").length;
  const confirmed = open.filter((r) => r.status === "confirmed").length;

  const q = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(venueF && { venue: venueF }), ...(picF && { pic: picF }), ...(statusF && { status: statusF }), weeks: String(weeks), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/admin/shortlists?${p}`;
  };
  const activeVenues = venues.filter((v) => v.stage === "active" || v.stage === "trial");

  return (
    <Page>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Label>
            NEXT {weeks} WEEKS · {fmtNight(from, "en").toUpperCase()} – {fmtNight(to, "en").toUpperCase()}
          </Label>
          <h1 className="display text-[44px] leading-none lg:text-[56px]">SHORTLISTS</h1>
        </div>
        <div className="flex gap-1">
          {[2, 3, 4].map((w) => (
            <Link key={w} href={q({ weeks: String(w) })} className={cn("flex h-9 items-center border px-3 text-[13px] font-semibold", w === weeks ? "border-ink bg-ink text-white" : "border-line bg-white")}>
              {w} weeks
            </Link>
          ))}
        </div>
      </div>

      <Stats
        cols={5}
        items={[
          { l: "OPEN NIGHTS", v: open.length, sub: `${venues.filter((v) => v.stage === "active" || v.stage === "trial").length} active venues` },
          { l: "NO SLOTS SET", v: noSlots, sub: "ask the venue by 20:00", tone: noSlots ? "warn" : undefined },
          { l: "NOT STARTED", v: notStarted, sub: "slots set, no list yet", tone: notStarted ? "brand" : undefined },
          { l: "DRAFTS", v: drafts, sub: "built, not published" },
          { l: "PUBLISHED / CONFIRMED", v: `${published} / ${confirmed}`, sub: "venue picking / done" },
        ]}
        className="max-lg:grid-cols-2!"
      />

      <div className="flex flex-col gap-3 border border-line bg-white p-4 lg:flex-row lg:items-end lg:justify-between">
        <form className="flex flex-wrap items-end gap-2" method="get">
          <input type="hidden" name="weeks" value={weeks} />
          <label className="flex flex-col gap-1">
            <span className="label text-[10px]">VENUE</span>
            <select name="venue" defaultValue={venueF} className="h-10 min-w-[150px] border-[1.5px] border-edge bg-white px-2.5 text-[14px]">
              <option value="">All venues</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="label text-[10px]">PIC</span>
            <select name="pic" defaultValue={picF} className="h-10 min-w-[120px] border-[1.5px] border-edge bg-white px-2.5 text-[14px]">
              <option value="">All PICs</option>
              {pics.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="label text-[10px]">STATUS</span>
            <select name="status" defaultValue={statusF} className="h-10 min-w-[140px] border-[1.5px] border-edge bg-white px-2.5 text-[14px]">
              <option value="">Any</option>
              <option value="noslots">No slots set</option>
              <option value="none">No list yet</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="confirmed">Confirmed</option>
            </select>
          </label>
          <button className="h-10 bg-ink px-4 text-[13px] font-semibold text-white">Filter</button>
          {(venueF || picF || statusF) && (
            <Link href={`/admin/shortlists?weeks=${weeks}`} className="flex h-10 items-center px-2 font-mono text-[11px] text-muted hover:text-ink">
              CLEAR
            </Link>
          )}
        </form>
        <div className="flex flex-col gap-1.5 lg:items-end">
          <span className="label text-[10px]">NIGHT MISSING? ENTER SLOTS FOR THE VENUE</span>
          <NightCreateForm venues={activeVenues.length ? activeVenues : venues} minDate={from} maxDate={addDays(from, 61)} />
        </div>
      </div>

      {!filtered.length && <Empty title="No nights">No venue nights match. Venues set slots in their portal, or enter them above.</Empty>}

      {[...byNight.entries()].map(([night, list]) => (
        <section key={night} className="border border-line bg-white">
          <div className="flex items-baseline justify-between border-b border-line px-4 py-2.5">
            <span className="display text-[22px]">
              {fmtNight(night, "en")}
              {night === from && <span className="ml-2 text-brand">· TONIGHT</span>}
            </span>
            <span className="font-mono text-[11px] text-muted">{list.length} VENUES</span>
          </div>
          <div className="hidden gap-3 border-b border-line px-4 py-2 font-mono text-[10.5px] font-medium text-muted lg:grid" style={{ gridTemplateColumns: COLS }}>
            <span>VENUE</span>
            <span>PIC</span>
            <span>SLOTS</span>
            <span>LIST</span>
            <span>ON LIST</span>
            <span>VENUE PICKS</span>
            <span />
          </div>
          {list.map((r) => {
            const st = r.closed ? null : !r.status || (r.status === "draft" && !r.items) ? "none" : r.status;
            return (
              <div
                key={r.id}
                className="flex flex-col gap-2 border-b border-hair px-4 py-3 last:border-b-0 lg:grid lg:items-center lg:gap-3 lg:[grid-template-columns:var(--cols)]"
                style={{ "--cols": COLS } as React.CSSProperties}
              >
                  <div className="min-w-0">
                    <div className="display truncate text-[18px] leading-tight">{r.venue}</div>
                    <div className="font-mono text-[11px] text-muted">{r.area ?? "—"}</div>
                  </div>
                  <span className="text-[13px] lg:text-[14px]">{r.pic ?? "—"}</span>
                  <div>
                    {r.closed ? (
                      <span className="font-mono text-[12px] text-faint">Closed</span>
                    ) : r.open_slots === null ? (
                      <SlotsInline venueId={r.venue_id} night={r.night} current={null} />
                    ) : (
                      <span className="font-mono text-[13px] font-semibold">
                        {r.used}/{r.open_slots}
                        <span className="ml-1 font-medium text-muted">{r.confirmed ? `· ${r.confirmed} conf.` : ""}</span>
                      </span>
                    )}
                  </div>
                  <div>{st ? <Badge tone={STATUS[st].tone}>{STATUS[st].l}</Badge> : <span className="text-faint">—</span>}</div>
                  <span className="font-mono text-[13px]">{r.items || "—"}</span>
                  <span className="font-mono text-[12px] text-muted">
                    {r.sent || r.picked || r.passed ? `${r.sent} sent · ${r.picked} picked · ${r.passed} passed` : "—"}
                  </span>
                  <div className="text-right">
                    <Link
                      href={`/admin/shortlists/${r.id}`}
                      className={cn(
                        "inline-flex h-9 items-center px-3 text-[13px] font-semibold",
                        st === "none" && (r.open_slots ?? 0) > 0 ? "bg-brand text-white" : "border-[1.5px] border-ink bg-white",
                      )}
                    >
                      {st === "none" ? "Build →" : st === "draft" ? "Continue →" : "Open →"}
                    </Link>
                  </div>
              </div>
            );
          })}
        </section>
      ))}
    </Page>
  );
}

const COLS = "minmax(160px,1.4fr) 90px 170px 110px 70px minmax(150px,1.2fr) 120px";
