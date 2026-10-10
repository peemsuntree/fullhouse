import { and, gte, lte } from "drizzle-orm";
import { holidays } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { SlotsCalendar, type CalDay, type PatternDay } from "@/components/venue/slots-calendar";
import { addDays, businessNight, dow, hm, monthOf } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { nightInfos, requireVenueManager, str, venueInfo } from "../_lib/data";

export const metadata = { title: "Open slots" };

/** V10 — Open slots: month calendar, weekly pattern, tap a night to change it. */
export default async function SlotsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireVenueManager();
  const sp = await searchParams;
  const today = businessNight();
  const maxNight = addDays(today, 62);
  const m = str(sp.m);
  const thisMonth = today.slice(0, 7);
  const lastMonth = maxNight.slice(0, 7);
  const firstMonth = monthOf(addDays(monthOf(today).start, -1)).start.slice(0, 7);
  const month = m && /^\d{4}-\d{2}$/.test(m) && m >= firstMonth && m <= lastMonth ? m : thisMonth;
  const { start, end } = monthOf(month + "-01");

  const data = await withAuth(async (tx) => {
    const venue = await venueInfo(tx, u.venueId);
    const ni = await nightInfos(tx, u.venueId, start, end);
    const hol = await tx
      .select()
      .from(holidays)
      .where(and(gte(holidays.date, start), lte(holidays.date, end)));
    return { venue, ni, hol };
  });
  const { venue, ni } = data;
  const holBy = new Map(data.hol.map((h) => [h.date, h.name]));
  const vIn = hm(venue?.defaultCheckIn);
  const vOut = hm(venue?.defaultCheckOut);

  const days: CalDay[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const info = ni.infos.get(d)!;
    const row = ni.rowBy.get(d);
    const pat = ni.patBy.get(dow(d));
    const bk = ni.bookings.filter((b) => b.night === d);
    days.push({
      night: d,
      d: Number(d.slice(8)),
      dow: dow(d),
      hasRow: info.hasRow,
      openSlots: info.openSlots,
      closed: info.closed,
      manual: info.manual,
      checkIn: row?.checkIn ? hm(row.checkIn) : pat?.checkIn ? hm(pat.checkIn) : vIn,
      checkOut: row?.checkOut ? hm(row.checkOut) : pat?.checkOut ? hm(pat.checkOut) : vOut,
      dressCode: row?.dressCode ?? "",
      used: info.used,
      confirmed: info.confirmed,
      attended: bk.filter((b) => b.status === "attended").reduce((s, b) => s + b.pax, 0),
      patternSlots: pat?.slots ?? 0,
      holiday: holBy.get(d) ?? null,
      shortlist: info.shortlist && info.shortlist.status !== "draft" ? info.shortlist.status : null,
    });
  }
  const pattern: PatternDay[] = [0, 1, 2, 3, 4, 5, 6].map((d) => {
    const p = ni.patBy.get(d);
    return { dow: d, slots: p?.slots ?? 0, checkIn: p?.checkIn ? hm(p.checkIn) : vIn, checkOut: p?.checkOut ? hm(p.checkOut) : vOut };
  });

  const want = str(sp.d);
  const initial =
    want && want >= start && want <= end
      ? want
      : (days.find((c) => c.night > today && c.patternSlots > 0 && (!c.hasRow || c.openSlots === null))?.night ??
        (today >= start && today <= end ? today : (days.find((c) => c.night >= today && (c.openSlots ?? 0) > 0)?.night ?? start)));

  const prev = monthOf(addDays(start, -1)).start.slice(0, 7);
  const next = addDays(end, 1).slice(0, 7);
  return (
    <Page>
      <SlotsCalendar
        key={month}
        month={month}
        prevMonth={prev >= firstMonth ? prev : null}
        nextMonth={next <= lastMonth ? next : null}
        today={today}
        maxNight={maxNight}
        days={days}
        pattern={pattern}
        initial={initial}
      />
    </Page>
  );
}
