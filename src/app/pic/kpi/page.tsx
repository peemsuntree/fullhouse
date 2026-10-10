import Link from "next/link";
import { sql } from "drizzle-orm";
import { Page } from "@/components/shell/app-shell";
import { Display, Label } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { addDays, businessNight, dowLabel, dow, monthLabel, monthOf, weekOf, type ISODate } from "@/lib/time";
import { baht, num } from "@/lib/money";
import { cn } from "@/lib/cn";
import { withAuth } from "@/server/auth";
import { myVenues, scopeAll } from "../_lib/scope";

export const metadata = { title: "My KPI" };

type Agg = { margin: string | null; nights: number; att: number; ns: number };

/** P6 · My KPI — margin (attended only), nights run, attendance / no-show, venue ratings. Week / month. */
export default async function KpiPage(props: PageProps<"/pic/kpi">) {
  const sp = await props.searchParams;
  const period: "week" | "month" = sp.period === "month" ? "month" : "week";
  const { t, lang } = await getT("th");
  const today = businessNight();
  const range = period === "week" ? weekOf(today) : monthOf(today);
  const prev =
    period === "week" ? { start: addDays(range.start, -7), end: addDays(range.end, -7) } : monthOf(addDays(range.start, -1));

  const data = await withAuth(async (tx, u) => {
    const vs = await myVenues(tx, u, await scopeAll(u));
    const vIds = vs.map((v) => v.id);
    if (!vIds.length) return null;
    const ids = sql.join(
      vIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const agg = async (from: ISODate, to: ISODate) => {
      const [r] = await tx.execute<Agg>(sql`
        select sum(venue_price - net_pay) filter (where status = 'attended') as margin,
               count(distinct venue_night_id) filter (where status in ('attended','no_show','no_entry','disputed'))::int as nights,
               count(*) filter (where status = 'attended')::int as att,
               count(*) filter (where status = 'no_show')::int as ns
        from bookings where venue_id in (${ids}) and night between ${from} and ${to}`);
      return r;
    };
    const cur = await agg(range.start, range.end);
    const before = await agg(prev.start, prev.end);
    const daily = await tx.execute<{ night: string; margin: string | null }>(sql`
      select night::text as night, sum(venue_price - net_pay) as margin
      from bookings where venue_id in (${ids}) and status = 'attended' and night between ${range.start} and ${range.end}
      group by night`);
    const venues = await tx.execute<{ id: string; nights: number; ratings: number; avg: string | null }>(sql`
      select venue_id as id,
             count(distinct venue_night_id) filter (where status in ('attended','no_show','no_entry','disputed'))::int as nights,
             count(venue_rating)::int as ratings,
             round(avg(venue_rating)::numeric, 1)::text as avg
      from bookings where venue_id in (${ids}) and night between ${range.start} and ${range.end}
      group by venue_id`);
    return { vs, cur, before, daily, venues };
  });

  const m = (v: string | null | undefined) => num(v ?? 0);
  const rate = (a: number, b: number) => (a + b ? `${Math.round((a / (a + b)) * 100)}%` : "—");
  const cur = data?.cur ?? { margin: "0", nights: 0, att: 0, ns: 0 };
  const before = data?.before ?? { margin: "0", nights: 0, att: 0, ns: 0 };
  const delta = m(before.margin) ? Math.round(((m(cur.margin) - m(before.margin)) / m(before.margin)) * 100) : null;
  const marginSub =
    period === "week"
      ? delta === null
        ? t(`สัปดาห์ก่อน ${baht(before.margin ?? 0)}`, `Last week ${baht(before.margin ?? 0)}`)
        : t(`${delta >= 0 ? "+" : ""}${delta}% จากสัปดาห์ก่อน`, `${delta >= 0 ? "+" : ""}${delta}% vs last week`)
      : t(
          `${monthLabel(Number(prev.start.slice(5, 7)), "th", true)}ทั้งเดือน ${baht(before.margin ?? 0)}`,
          `All of ${monthLabel(Number(prev.start.slice(5, 7)), "en")} ${baht(before.margin ?? 0)}`,
        );

  // bars: per day (week) or per week of the month
  const byNight = new Map((data?.daily ?? []).map((d) => [d.night, m(d.margin)]));
  const bars: { l: string; v: number }[] = [];
  if (period === "week") {
    for (let d = range.start; d <= range.end; d = addDays(d, 1)) bars.push({ l: dowLabel(dow(d), lang), v: byNight.get(d) ?? 0 });
  } else {
    let i = 1;
    for (let s = range.start; s <= range.end; s = addDays(s, 7), i++) {
      let v = 0;
      for (let d = s; d < addDays(s, 7) && d <= range.end; d = addDays(d, 1)) v += byNight.get(d) ?? 0;
      bars.push({ l: t(`ส.${i}`, `W${i}`), v });
    }
  }
  const max = Math.max(...bars.map((b) => b.v), 1);

  const [, sm, sd] = range.start.split("-").map(Number);
  const [ey, em, ed] = range.end.split("-").map(Number);
  const rangeLabel =
    period === "week"
      ? `${sd}${sm !== em ? " " + monthLabel(sm, lang) : ""} – ${ed} ${monthLabel(em, lang)} ${lang === "th" ? ey + 543 : ey}`
      : t(`${monthLabel(em, "th")} ${ey + 543} · ถึงวันนี้`, `${monthLabel(em, "en")} ${ey} · to date`);
  const venueCount = data?.vs.length ?? 0;

  const ratingRows = (data?.vs ?? [])
    .map((v) => {
      const r = data?.venues.find((x) => x.id === v.id);
      return { name: v.name, nights: r?.nights ?? 0, ratings: r?.ratings ?? 0, avg: r?.avg ?? null };
    })
    .sort((a, b) => b.nights - a.nights || a.name.localeCompare(b.name))
    .filter((v, i, all) => v.nights > 0 || v.ratings > 0 || all.every((x) => !x.nights && !x.ratings));

  const periods = [
    { k: "week", label: t("สัปดาห์", "Week") },
    { k: "month", label: t("เดือน", "Month") },
  ];
  const toggle = (big: boolean) => (
    <div className={cn("grid grid-cols-2 bg-white", big ? "border-[1.5px] border-ink" : "border border-edge")}>
      {periods.map((p) => (
        <Link
          key={p.k}
          href={`/pic/kpi?period=${p.k}`}
          className={cn(
            "flex items-center justify-center font-semibold",
            big ? "h-11 px-[22px] text-[14px]" : "h-10 px-3.5 text-[13px]",
            period === p.k ? "bg-ink text-white" : "text-ink",
          )}
        >
          {p.label}
        </Link>
      ))}
    </div>
  );

  return (
    <Page>
      <div className="flex items-end justify-between gap-4">
        <div>
          <Label className="hidden lg:block">
            {rangeLabel} · {t(`${venueCount} ร้าน`, `${venueCount} venues`)}
          </Label>
          <Display as="h1" className="text-[52px] lg:text-[56px]">
            MY KPI
          </Display>
        </div>
        <div className="lg:hidden">{toggle(false)}</div>
        <div className="hidden lg:block">{toggle(true)}</div>
      </div>
      <Label className="lg:hidden">
        {rangeLabel} · {t(`${venueCount} ร้าน`, `${venueCount} venues`)}
      </Label>

      <div className="grid grid-cols-3 gap-px border border-line bg-line lg:grid-cols-[1.4fr_repeat(3,minmax(0,1fr))]">
        <div className="col-span-3 flex flex-col gap-1.5 bg-brand p-4 text-white lg:col-span-1 lg:p-[18px]">
          <span className="font-mono text-[10px] font-medium">{t("MARGIN ที่ทำได้", "MARGIN EARNED")}</span>
          <span className="display text-[60px] leading-[0.95] lg:text-[64px]">{baht(cur.margin ?? 0)}</span>
          <span className="text-[12px]">{marginSub}</span>
        </div>
        {[
          { l: t("คืนที่ดูแล", "NIGHTS RUN"), v: String(cur.nights), cls: "" },
          { l: t("มาตามนัด", "ATTENDED"), v: rate(cur.att, cur.ns), cls: "text-ok-ink" },
          { l: t("ไม่มา", "NO-SHOW"), v: rate(cur.ns, cur.att), cls: "text-brand" },
        ].map((s) => (
          <div key={s.l} className="flex flex-col gap-0.5 bg-white p-3 lg:p-[18px]">
            <span className="label" style={{ fontSize: 10 }}>
              {s.l}
            </span>
            <span className={cn("display text-[28px] lg:text-[48px]", s.cls)}>{s.v}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="flex flex-col gap-2.5 border border-line bg-white p-3.5 lg:gap-3 lg:p-[18px]">
          <span className="label" style={{ fontSize: 10 }}>
            {t(`MARGIN ต่อ${period === "week" ? "คืน" : "สัปดาห์"}`, `MARGIN PER ${period === "week" ? "NIGHT" : "WEEK"}`)}
          </span>
          <div className="flex h-[110px] items-end gap-1.5 lg:h-[220px] lg:gap-2.5">
            {bars.map((b, i) => {
              const h = Math.max(3, Math.round((b.v / max) * 100));
              return (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1 lg:gap-1.5" title={baht(b.v)}>
                  <div className="w-full" style={{ height: `${h}%`, background: !b.v ? "#E2DCD7" : b.v === max ? "#D6121F" : "#141111" }} />
                  <span className="font-mono text-[9px] font-medium text-muted lg:text-[11px]">{b.l}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="display text-[20px] lg:hidden">VENUE RATINGS</span>
          <div className="border border-line bg-white">
            <div className="display hidden border-b border-line px-[18px] py-3.5 text-[24px] lg:block">VENUE RATINGS</div>
            {ratingRows.map((v) => (
              <div key={v.name} className="flex items-center justify-between border-b border-hair px-3.5 py-3 lg:px-[18px] lg:py-3.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-semibold lg:text-[15px]">{v.name}</span>
                  <span className="font-mono text-[11px] font-medium text-muted">
                    {t(`${v.nights} คืน · ${v.ratings} คะแนน`, `${v.nights} nights · ${v.ratings} ratings`)}
                  </span>
                </div>
                <span className="display text-[24px] lg:text-[28px]">★ {v.avg ?? "—"}</span>
              </div>
            ))}
            <div className="hidden px-[18px] py-3.5 text-[12px] leading-normal text-muted lg:block">
              {t("Margin นับเฉพาะคืนที่ KOL มาจริง และดูคู่กับอัตรามาตามนัดและคะแนนจากร้าน", "Margin counts attended nights only — read it next to attendance and venue ratings.")}
            </div>
          </div>
          <p className="text-[12px] leading-normal text-muted lg:hidden">
            {t("Margin นับเฉพาะคืนที่ KOL มาจริง และดูคู่กับอัตรามาตามนัดและคะแนนจากร้าน", "Margin counts attended nights only — read it next to attendance and venue ratings.")}
          </p>
        </div>
      </div>
    </Page>
  );
}
