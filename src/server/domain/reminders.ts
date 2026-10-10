import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { bookings, people, venueNights, venues } from "@/db/schema";
import { withSystem } from "@/db";
import { businessNight, bkkParts, hm } from "@/lib/time";
import { notifyUsers, personUserIds, venueUserIds } from "./notify";

/**
 * Booking reminders, run from the jobs tick:
 *  - from 15:00 Bangkok, each KOL with a confirmed booking tonight gets one reminder
 *    (venue, check-in time, dress code), once per booking;
 *  - at 18:00, venues whose tonight's slots aren't set yet get a nudge (by 20:00).
 */
export async function queueReminders(now = new Date()) {
  const night = businessNight(now);
  const { hh } = bkkParts(now);
  let kol = 0;
  let venuesNudged = 0;
  await withSystem({ userId: null }, async (tx) => {
    if (hh >= 15) {
      const rows = await tx
        .select({ b: bookings, v: venues, n: venueNights, p: people })
        .from(bookings)
        .innerJoin(venues, eq(venues.id, bookings.venueId))
        .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
        .innerJoin(people, eq(people.id, bookings.personId))
        .where(and(eq(bookings.night, night), inArray(bookings.status, ["confirmed"])));
      for (const r of rows) {
        const link = `/kol/bookings/${r.b.id}`;
        const [{ sent }] = await tx.execute<{ sent: number }>(
          sql`select count(*)::int as sent from notifications where kind = 'booking_reminder' and link = ${link}`,
        );
        if (sent) continue;
        await notifyUsers(tx, await personUserIds(tx, r.p.id), {
          kind: "booking_reminder",
          title: `คืนนี้ · ${r.v.name} · เข้า ${hm(r.n.checkIn ?? r.v.defaultCheckIn)}`,
          body: r.n.dressCode ? `Dress code: ${r.n.dressCode}` : undefined,
          link,
        });
        kol++;
      }
    }
    if (hh >= 18 && hh < 21) {
      const missing = await tx.execute<{ id: string; name: string }>(sql`
        select v.id, v.name from venues v
        where v.stage in ('active','trial') and v.deleted_at is null
          and extract(dow from ${night}::date)::int = any(v.open_nights)
          and not exists (select 1 from venue_nights n where n.venue_id = v.id and n.night = ${night} and (n.open_slots is not null or n.closed))`);
      for (const v of missing) {
        const link = `/venue/slots?night=${night}`;
        const [{ sent }] = await tx.execute<{ sent: number }>(
          sql`select count(*)::int as sent from notifications where kind = 'slots_nudge' and link = ${link} and created_at > now() - interval '12 hours'`,
        );
        if (sent) continue;
        await notifyUsers(tx, await venueUserIds(tx, v.id), {
          kind: "slots_nudge",
          title: "Set tonight's open slots by 20:00",
          body: "No slots set means no shortlist for tonight.",
          link,
        });
        venuesNudged++;
      }
    }
  });
  return { kol, venuesNudged };
}
