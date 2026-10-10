import { and, asc, eq, gt, gte, inArray, isNull, lte } from "drizzle-orm";
import { bookings, nightApplications, people, venueBlocks, venueNights, venues } from "@/db/schema";
import { withSystem } from "@/db";
import { requireUser, withAuth } from "@/server/auth";
import { nightTimes, slotsUsed } from "@/server/domain/nights";
import { priceFor } from "@/server/domain/pricing";
import { getT } from "@/lib/i18n/server";
import { addDays, bkkToday, dow, dowLabel, weekOf } from "@/lib/time";
import { JobsTabs } from "@/components/kol/jobs-tabs";
import { OpenNights, type OpenNight } from "@/components/kol/open-nights";
import { Kicker } from "@/components/kol/ui";

export const metadata = { title: "Open nights" };

/** K8 · Open nights — venue nights in the next 7 days with open slots; apply with pax + guest photos. */
export default async function NightsPage() {
  const u = await requireUser({ roles: ["kol"] });
  const { t, lang } = await getT("th");
  const today = bkkToday();
  const until = addDays(today, 6);
  const pid = u.personId;

  const d = await withAuth(async (tx) => {
    const nights = await tx
      .select({
        id: venueNights.id,
        night: venueNights.night,
        openSlots: venueNights.openSlots,
        checkIn: venueNights.checkIn,
        checkOut: venueNights.checkOut,
        dress: venueNights.dressCode,
        venueId: venues.id,
        venue: venues.name,
        area: venues.area,
        defIn: venues.defaultCheckIn,
        defOut: venues.defaultCheckOut,
      })
      .from(venueNights)
      .innerJoin(venues, eq(venues.id, venueNights.venueId))
      .where(and(gte(venueNights.night, today), lte(venueNights.night, until), eq(venueNights.closed, false), gt(venueNights.openSlots, 0)))
      .orderBy(asc(venueNights.night), asc(venues.name));
    if (!pid) return { nights, apps: [], mine: [], onboarding: "not_started" as const };
    const ids = nights.map((n) => n.id);
    const apps = ids.length
      ? await tx
          .select({ id: nightApplications.id, vn: nightApplications.venueNightId, status: nightApplications.status, pax: nightApplications.pax, netPay: nightApplications.netPay, reason: nightApplications.declineReason })
          .from(nightApplications)
          .where(and(eq(nightApplications.personId, pid), inArray(nightApplications.venueNightId, ids)))
      : [];
    const mine = await tx
      .select({ id: bookings.id, night: bookings.night, vn: bookings.venueNightId, status: bookings.status })
      .from(bookings)
      .where(and(eq(bookings.personId, pid), gte(bookings.night, today), lte(bookings.night, until), inArray(bookings.status, ["requested", "confirmed", "attended", "disputed"])));
    const [p] = await tx.select({ onboarding: people.onboardingStatus }).from(people).where(eq(people.id, pid));
    return { nights, apps, mine, onboarding: p?.onboarding ?? "not_started" };
  });

  // Pay hint + remaining slots + venue blocks: KOLs can't read rates, tiers or other people's
  // bookings under RLS, so compute them read-only as the system and expose only the result.
  const extra = pid
    ? await withSystem({ userId: u.id }, async (tx) => {
        const blocks = await tx
          .select({ venueId: venueBlocks.venueId })
          .from(venueBlocks)
          .where(and(eq(venueBlocks.personId, pid), isNull(venueBlocks.liftedAt)));
        const out = new Map<string, { pay: string | null; left: number }>();
        for (const n of d.nights) {
          const price = await priceFor(tx, pid, n.venueId, n.night);
          const used = await slotsUsed(tx, n.id);
          out.set(n.id, { pay: price.netPay, left: Math.max(0, (n.openSlots ?? 0) - used.used) });
        }
        return { blocked: new Set(blocks.map((b) => b.venueId)), out };
      })
    : { blocked: new Set<string>(), out: new Map<string, { pay: string | null; left: number }>() };

  const week = weekOf(today);
  const list: OpenNight[] = d.nights
    .filter((n) => !extra.blocked.has(n.venueId))
    .map((n) => {
      const tm = nightTimes(n, { defaultCheckIn: n.defIn, defaultCheckOut: n.defOut });
      const app = d.apps.find((a) => a.vn === n.id);
      const bookingHere = d.mine.find((b) => b.vn === n.id);
      const bookingElsewhere = d.mine.find((b) => b.night === n.night && b.vn !== n.id);
      const x = extra.out.get(n.id);
      return {
        id: n.id,
        night: n.night,
        dow: n.night === today ? t("คืนนี้", "TONIGHT") : dowLabel(dow(n.night), lang),
        tonight: n.night === today,
        day: Number(n.night.slice(8)),
        venue: n.venue,
        area: n.area ?? "",
        sub: [n.area, `${tm.checkIn} – ${tm.checkOut}`, n.dress].filter(Boolean).join(" · "),
        pay: app?.status === "approved" && app.netPay ? app.netPay : (x?.pay ?? null),
        left: x?.left ?? 0,
        thisWeek: n.night >= week.start && n.night <= week.end,
        app: app && app.status !== "withdrawn" ? { id: app.id, status: app.status, pax: app.pax, reason: app.reason } : null,
        bookingId: bookingHere?.id ?? null,
        busyElsewhere: !!bookingElsewhere,
      };
    });
  const areas = [...new Set(list.map((n) => n.area).filter(Boolean))].sort();

  return (
    <div className="flex flex-col gap-3 px-4 pt-4">
      <JobsTabs active="nights" />
      <div>
        <Kicker>{t("ร้านที่เปิดรับ · 7 วันข้างหน้า", "VENUES TAKING APPLICATIONS · NEXT 7 DAYS")}</Kicker>
        <div className="display text-[48px] leading-[1.1]">OPEN NIGHTS</div>
      </div>
      <div className="text-[13px] leading-normal text-muted">
        {t(
          "เลือกคืนที่อยากไป → PIC ตรวจก่อน → ร้านเห็นคุณใน shortlist · สมัครได้หลายร้านต่อคืน แต่ได้ไปร้านเดียว",
          "Pick the nights you'd like → your PIC checks first → the venue sees you on its shortlist · apply to several venues a night, you'll go to one",
        )}
      </div>
      <OpenNights nights={list} areas={areas} canApply={d.onboarding === "complete"} />
    </div>
  );
}
