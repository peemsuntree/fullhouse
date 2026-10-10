import "server-only";
import { and, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { bookings, incidents, people, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { addDays, businessNight, fmtNight, fmtTime, type Lang } from "@/lib/time";
import { myVenues, scopeAll } from "./scope";
import { photoUrls } from "./data";
import type { IncidentOption } from "@/components/pic/incident-form";

const STATUS: Record<string, [string, string]> = {
  confirmed: ["ยืนยันแล้ว", "confirmed"],
  attended: ["มาแล้ว", "arrived"],
  no_show: ["ไม่มา", "no-show"],
  no_entry: ["ไม่ให้เข้า", "no entry"],
  disputed: ["ข้อมูลไม่ตรง", "disputed"],
};

/** Bookings at my venues over the last two weeks (who an incident can be about) + recent incidents. */
export async function loadIncidents(lang: Lang) {
  const tonight = businessNight();
  return withAuth(async (tx, u) => {
    const vs = await myVenues(tx, u, await scopeAll(u));
    const vIds = vs.map((v) => v.id);
    if (!vIds.length) return { options: [] as IncidentOption[], recent: [] };
    const rows = await tx
      .select({
        id: bookings.id,
        night: bookings.night,
        status: bookings.status,
        arrivalAt: bookings.arrivalAt,
        personId: people.id,
        nickname: people.nickname,
        venue: venues.name,
      })
      .from(bookings)
      .innerJoin(people, eq(people.id, bookings.personId))
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(
        and(
          inArray(bookings.venueId, vIds),
          gte(bookings.night, addDays(tonight, -14)),
          inArray(bookings.status, ["confirmed", "attended", "no_show", "no_entry", "disputed"]),
        ),
      )
      .orderBy(desc(bookings.night), people.nickname)
      .limit(200);
    const photos = await photoUrls(tx, rows.map((r) => r.personId));
    const options: IncidentOption[] = rows.map((r) => ({
      bookingId: r.id,
      nickname: r.nickname,
      photo: photos.get(r.personId) ?? null,
      label: `${r.venue} · ${fmtNight(r.night, lang)}`,
      sub:
        r.status === "attended" && r.arrivalAt
          ? `${lang === "th" ? "มาแล้ว" : "arrived"} ${fmtTime(r.arrivalAt)}`
          : (STATUS[r.status]?.[lang === "th" ? 0 : 1] ?? r.status),
      tonight: r.night === tonight,
    }));
    const recent = await tx
      .select({
        id: incidents.id,
        kind: incidents.kind,
        note: incidents.note,
        night: incidents.night,
        createdAt: incidents.createdAt,
        nickname: people.nickname,
        venue: venues.name,
      })
      .from(incidents)
      .innerJoin(people, eq(people.id, incidents.personId))
      .leftJoin(venues, eq(venues.id, incidents.venueId))
      .where(and(isNull(incidents.deletedAt), or(inArray(incidents.venueId, vIds), eq(incidents.createdBy, u.id))))
      .orderBy(desc(incidents.createdAt))
      .limit(30);
    return { options, recent };
  });
}
