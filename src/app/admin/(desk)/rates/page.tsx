import Link from "next/link";
import { sql } from "drizzle-orm";
import { Page } from "@/components/shell/app-shell";
import { Empty, Label } from "@/components/ui";
import { SetRateForm, TierRow } from "@/components/admin/rates/rate-forms";
import { withAuth } from "@/server/auth";
import { addDays, bkkToday, fmtNight } from "@/lib/time";
import { baht } from "@/lib/money";
import { cn } from "@/lib/cn";

export const metadata = { title: "Rate card" };

const OFFER: Record<string, string> = { standard_bottle: "Std Bottle", premium_bottle: "Premium", bottle_service: "Bottle Service" };
const OFFER_FULL: Record<string, string> = { standard_bottle: "Standard Bottle", premium_bottle: "Premium Bottle", bottle_service: "Bottle Service" };
const FEE: Record<string, string> = { none: "None", standard: "Standard", upper: "Upper", content: "Content" };
const OFFER_ORDER = ["standard_bottle", "premium_bottle", "bottle_service"];
const FEE_ORDER = ["none", "standard", "upper", "content"];

type Person = { id: string; nickname: string; ig_handle: string; lists: string; type: string | null; offer: string; fee: string; status: string };

export default async function RateCardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const today = bkkToday();
  const typeF = sp.type ?? "";
  const listF = sp.list ?? "";
  const qF = (sp.q ?? "").trim().toLowerCase().replace(/^@/, "");
  const allVenues = sp.venues === "all";
  const selP = sp.p ?? "";
  const selV = sp.v ?? "";

  const data = await withAuth(async (tx) => {
    const venues = await tx.execute<{ id: string; name: string; stage: string }>(sql`
      select id, name, stage::text as stage from venues where deleted_at is null
        ${allVenues ? sql`` : sql`and stage in ('active','trial')`}
      order by (stage = 'active') desc, name`);
    const people = await tx.execute<Person>(sql`
      select id, nickname, ig_handle, array_to_string(lists, ',') as lists, type, default_offer::text as offer, default_fee_tier::text as fee, status::text as status
      from people where deleted_at is null and merged_into_id is null and status <> 'blacklisted'
      order by lower(nickname)`);
    const current = await tx.execute<{ person_id: string; venue_id: string; venue_price: string; net_pay: string; effective_from: string }>(sql`
      select distinct on (person_id, venue_id) person_id, venue_id, venue_price, net_pay, effective_from::text as effective_from
      from rates where effective_from <= ${today}
      order by person_id, venue_id, effective_from desc, created_at desc`);
    const future = await tx.execute<{ person_id: string; venue_id: string; venue_price: string; effective_from: string }>(sql`
      select distinct on (person_id, venue_id) person_id, venue_id, venue_price, effective_from::text as effective_from
      from rates where effective_from > ${today} order by person_id, venue_id, effective_from asc`);
    const tiers = await tx.execute<{ id: string; offer: string; fee_tier: string; venue_price: string; net_pay: string }>(
      sql`select id, offer::text as offer, fee_tier::text as fee_tier, venue_price, net_pay from tiers`,
    );
    const avg = await tx.execute<{ person_id: string; vp: string; np: string; m: string; pct: string | null; n: number }>(sql`
      select person_id, round(avg(venue_price), 0) as vp, round(avg(net_pay), 0) as np,
        round(avg(venue_price - net_pay), 0) as m,
        round(100 * sum(venue_price - net_pay) / nullif(sum(venue_price), 0)) as pct, count(*)::int as n
      from bookings where status = 'attended' and night >= ${addDays(today, -90)} and venue_price is not null
      group by person_id`);
    const [s] = await tx.execute<{ low: string }>(sql`select low_margin_pct as low from settings limit 1`);

    let detail = null as null | {
      history: { venue_price: string; net_pay: string; effective_from: string; set_by: string | null; created_at: string }[];
      sends: { night: string; venue: string; pic: string | null; venue_price: string | null; net_pay: string | null; status: string }[];
    };
    if (selP && selV && /^[0-9a-f-]{36}$/i.test(selP) && /^[0-9a-f-]{36}$/i.test(selV)) {
      const history = await tx.execute<{ venue_price: string; net_pay: string; effective_from: string; set_by: string | null; created_at: string }>(sql`
        select r.venue_price, r.net_pay, r.effective_from::text as effective_from, u.name as set_by, r.created_at::text as created_at
        from rates r left join users u on u.id = r.set_by
        where r.person_id = ${selP} and r.venue_id = ${selV} order by r.effective_from desc, r.created_at desc limit 10`);
      const sends = await tx.execute<{ night: string; venue: string; pic: string | null; venue_price: string | null; net_pay: string | null; status: string }>(sql`
        select b.night::text as night, v.name as venue, u.name as pic, b.venue_price, b.net_pay, b.status::text as status
        from bookings b join venues v on v.id = b.venue_id left join users u on u.id = b.pic_user_id
        where b.person_id = ${selP} and b.status in ('attended','confirmed','requested')
        order by b.night desc limit 5`);
      detail = { history, sends };
    }
    return { venues, people, current, future, tiers, avg, low: Number(s?.low ?? 25), detail };
  });

  const { venues, current, future, tiers, avg, low, detail } = data;
  const rateBy = new Map(current.map((r) => [`${r.person_id}:${r.venue_id}`, r]));
  const futureBy = new Map(future.map((r) => [`${r.person_id}:${r.venue_id}`, r]));
  const tierBy = new Map(tiers.map((t) => [`${t.offer}:${t.fee_tier}`, t]));
  const avgBy = new Map(avg.map((a) => [a.person_id, a]));
  const types = [...new Set(data.people.map((p) => p.type).filter(Boolean))].sort() as string[];

  const people = data.people.filter(
    (p) =>
      (!typeF || p.type === typeF) &&
      (!listF || p.lists.split(",").includes(listF)) &&
      (!qF || p.nickname.toLowerCase().includes(qF) || p.ig_handle.includes(qF)),
  );

  const href = (patch: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = { type: typeF, list: listF, q: sp.q, venues: sp.venues, p: selP, v: selV, ...patch };
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, v);
    return `/admin/rates?${u}`;
  };

  const selPerson = data.people.find((p) => p.id === selP);
  const selVenue = venues.find((v) => v.id === selV);
  const selRate = selPerson && selVenue ? rateBy.get(`${selP}:${selV}`) : undefined;
  const selTier = selPerson ? tierBy.get(`${selPerson.offer}:${selPerson.fee}`) : undefined;
  const selAvg = selPerson ? avgBy.get(selPerson.id) : undefined;
  const cols = `180px repeat(${Math.max(venues.length, 1)}, minmax(118px,1fr)) 150px`;
  const sortedTiers = [...tiers].sort(
    (a, b) => OFFER_ORDER.indexOf(a.offer) - OFFER_ORDER.indexOf(b.offer) || FEE_ORDER.indexOf(a.fee_tier) - FEE_ORDER.indexOf(b.fee_tier),
  );

  return (
    <Page>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Label>PRICE GUIDE</Label>
          <h1 className="display text-[44px] leading-none lg:text-[56px]">RATE CARD</h1>
          <p className="mt-1 max-w-[760px] text-[14px] text-muted">
            Each cell: the rate set for that KOL at that venue (venue price / net pay). Grey = no rate, tier default. PICs set the real price on every
            shortlist — this only suggests. Setting a rate adds a new row; old rates stay in history.
          </p>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Search nickname or IG" className="h-10 w-[180px] border border-edge bg-white px-2.5 text-[13px]" />
          <select name="type" defaultValue={typeF} className="h-10 border border-edge bg-white px-2 text-[13px]">
            <option value="">Type: All</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select name="list" defaultValue={listF} className="h-10 border border-edge bg-white px-2 text-[13px]">
            <option value="">List: All</option>
            <option value="main">Main</option>
            <option value="kol">KOL</option>
            <option value="ff">F&amp;F</option>
            <option value="reserve">Reserve</option>
          </select>
          <select name="venues" defaultValue={sp.venues ?? ""} className="h-10 border border-edge bg-white px-2 text-[13px]">
            <option value="">Active venues</option>
            <option value="all">All venues</option>
          </select>
          <button className="h-10 bg-ink px-4 text-[13px] font-semibold text-white">Filter</button>
        </form>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 overflow-x-auto border border-line bg-white">
          <div style={{ minWidth: 180 + venues.length * 118 + 150 }}>
            <div className="grid bg-ink font-mono text-[11px] font-medium text-white" style={{ gridTemplateColumns: cols }}>
              <span className="px-3.5 py-3">KOL · TIER</span>
              {venues.map((v) => (
                <span key={v.id} className="truncate border-l border-[#3A3232] px-2.5 py-3 uppercase">
                  {v.name}
                </span>
              ))}
              <span className="border-l border-[#3A3232] bg-brand px-2.5 py-3">90D GLOBAL AVG</span>
            </div>
            {!people.length && <Empty title="Nobody" className="m-4">No one matches these filters.</Empty>}
            {people.map((p) => {
              const tier = tierBy.get(`${p.offer}:${p.fee}`);
              const a = avgBy.get(p.id);
              return (
                <div key={p.id} className="grid border-b border-hair" style={{ gridTemplateColumns: cols }}>
                  <div className="flex min-w-0 flex-col gap-px px-3.5 py-2.5">
                    <span className="display truncate text-[18px] leading-[1.05]">{p.nickname}</span>
                    <span className="truncate font-mono text-[10px] font-medium text-muted">
                      {OFFER[p.offer]} · {FEE[p.fee]}
                      {p.status === "inactive" ? " · INACTIVE" : ""}
                    </span>
                  </div>
                  {venues.map((v) => {
                    const r = rateBy.get(`${p.id}:${v.id}`);
                    const f = futureBy.get(`${p.id}:${v.id}`);
                    const sel = p.id === selP && v.id === selV;
                    const vp = r?.venue_price ?? tier?.venue_price;
                    const np = r?.net_pay ?? tier?.net_pay;
                    return (
                      <Link
                        key={v.id}
                        href={href({ p: p.id, v: v.id })}
                        scroll={false}
                        className={cn(
                          "flex flex-col gap-px border-l border-hair px-2.5 py-2.5 hover:bg-brand-tint",
                          !r && "bg-[#FAF8F6]",
                          sel && "relative z-[1] bg-white outline-2 outline-ink",
                        )}
                      >
                        <span className="flex items-center gap-1">
                          <span className={cn("font-mono text-[13px] font-semibold", r ? "text-ink" : "text-faint")}>{vp ? baht(vp) : "—"}</span>
                          {!r && vp && <span className="border border-edge px-[3px] font-mono text-[8.5px] font-semibold text-faint">TIER</span>}
                        </span>
                        <span className="font-mono text-[11px] font-medium text-faint">{np ? baht(np) : "—"}</span>
                        {f && <span className="font-mono text-[9.5px] text-warn-ink">→ {baht(f.venue_price)} from {fmtNight(f.effective_from, "en", { dow: false })}</span>}
                      </Link>
                    );
                  })}
                  <div className="flex flex-col gap-px border-l border-hair bg-brand-soft px-2.5 py-2.5">
                    <span className="font-mono text-[13px] font-semibold">{a ? baht(a.vp) : "—"}</span>
                    <span className="font-mono text-[11px] font-medium text-muted">
                      {a ? `net ${baht(a.np)} · m ${baht(a.m)}` : p.lists.split(",").includes("ff") ? "case by case" : "no attended nights"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 border-2 border-ink bg-white p-4">
            <Label size={11}>PRICE HISTORY</Label>
            {selPerson && selVenue ? (
              <>
                <div className="display text-[28px] leading-[1.1]">
                  {selPerson.nickname} @ {selVenue.name}
                </div>
                <span className="text-[12px] text-muted">
                  {selRate
                    ? `Current rate ${baht(selRate.venue_price)} / ${baht(selRate.net_pay)} since ${fmtNight(selRate.effective_from, "en", { dow: false })}`
                    : `No rate here · tier default ${selTier ? `${baht(selTier.venue_price)} / ${baht(selTier.net_pay)}` : "—"}`}
                </span>
                <SetRateForm
                  key={`${selP}:${selV}`}
                  personId={selP}
                  venueId={selV}
                  defaultPrice={String(Math.round(Number(selRate?.venue_price ?? selTier?.venue_price ?? 0)) || "")}
                  defaultNet={String(Math.round(Number(selRate?.net_pay ?? selTier?.net_pay ?? 0)) || "")}
                  today={today}
                  lowPct={low}
                />
                {detail && detail.history.length > 0 && (
                  <div className="flex flex-col border-t border-line">
                    <span className="label pb-1 pt-2.5 text-[10px]">RATES AT {selVenue.name.toUpperCase()}</span>
                    {detail.history.map((h, i) => (
                      <div key={i} className="grid grid-cols-[70px_minmax(0,1fr)_70px_60px] gap-1.5 border-b border-hair py-[7px] text-[12px] last:border-b-0">
                        <span className="font-mono">{fmtNight(h.effective_from, "en", { dow: false }).toUpperCase()}</span>
                        <span className="truncate text-muted">{h.set_by ?? "—"}</span>
                        <span className="text-right font-mono">{baht(h.venue_price)}</span>
                        <span className="text-right font-mono text-muted">{baht(h.net_pay)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-col border-t border-line">
                  <span className="label pb-1 pt-2.5 text-[10px]">{selPerson.nickname.toUpperCase()} · LAST 5 SENDS</span>
                  {!detail?.sends.length && <span className="py-2 text-[12px] text-muted">Never sent anywhere yet.</span>}
                  {detail?.sends.map((s, i) => (
                    <div key={i} className="grid grid-cols-[70px_minmax(0,1fr)_70px_60px] gap-1.5 border-b border-hair py-[7px] text-[12px] last:border-b-0">
                      <span className="font-mono">{fmtNight(s.night, "en", { dow: false }).toUpperCase()}</span>
                      <span className="truncate">
                        {s.venue} · {s.pic ?? "—"}
                      </span>
                      <span className="text-right font-mono">{baht(s.venue_price)}</span>
                      <span className="text-right font-mono text-muted">{baht(s.net_pay)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between bg-brand-soft px-2.5 py-2 text-[13px]">
                  <span>90-day avg margin</span>
                  <span className="font-mono font-semibold">{selAvg ? `${baht(selAvg.m)} · ${selAvg.pct ?? "—"}% · ${selAvg.n} nights` : "—"}</span>
                </div>
              </>
            ) : (
              <span className="text-[13px] text-muted">Pick a cell to see its history and set a rate.</span>
            )}
            <span className="text-[12px] leading-normal text-muted">
              Sends under {low}% margin are flagged to founders. Tier defaults (below) are what the builder suggests when a KOL has no rate at a venue.
            </span>
          </div>

          <div className="border border-line bg-white">
            <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
              <span className="display text-[22px]">TIER DEFAULTS</span>
              <span className="font-mono text-[10px] text-muted">VENUE · NET</span>
            </div>
            {sortedTiers.map((t) => (
              <TierRow key={t.id} id={t.id} label={`${OFFER_FULL[t.offer]} · ${FEE[t.fee_tier]}`} venuePrice={t.venue_price} netPay={t.net_pay} />
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}
