import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { bookings, contentPosts } from "@/db/schema";
import type { Tx } from "@/db";
import { addDays, businessNight, weekOf } from "@/lib/time";
import { B, isISODate, personCards, type VBooking } from "../_lib/data";

/** Monday of the week to show: ?w=yyyy-mm-dd, default last full week. */
export function pickWeek(w: string | undefined) {
  const current = weekOf(businessNight()).start;
  const start = isISODate(w) ? weekOf(w).start : addDays(current, -7);
  const s = start > current ? current : start;
  return { start: s, end: addDays(s, 6), current };
}

/** V8 — what the venue got from a Mon–Sun week: attended guests, reach, content. */
export async function weeklyReport(tx: Tx, venueId: string, start: string, end: string) {
  const att = (await tx
    .select(B)
    .from(bookings)
    .where(and(eq(bookings.venueId, venueId), eq(bookings.status, "attended"), gte(bookings.night, start), lte(bookings.night, end)))
    .orderBy(asc(bookings.night), asc(bookings.arrivalAt))) as VBooking[];
  const cards = await personCards(
    tx,
    att.map((b) => b.personId),
  );
  const posts = att.length
    ? await tx
        .select({ id: contentPosts.id, bookingId: contentPosts.bookingId, personId: contentPosts.personId, url: contentPosts.url, platform: contentPosts.platform, postedAt: contentPosts.postedAt })
        .from(contentPosts)
        .where(
          and(
            inArray(
              contentPosts.bookingId,
              att.map((b) => b.id),
            ),
            isNull(contentPosts.deletedAt),
          ),
        )
    : [];
  const kol = att.filter((b) => cards.get(b.personId)?.kind !== "F&F");
  const ff = att.filter((b) => cards.get(b.personId)?.kind === "F&F");
  const reachedIds = new Set(kol.map((b) => b.personId));
  const followers = [...reachedIds].reduce((s, id) => s + (cards.get(id)?.followers ?? 0), 0);
  const postedBookings = new Set(posts.map((p) => p.bookingId));
  return {
    att,
    cards,
    posts,
    followers,
    kolCount: kol.length,
    ffCount: ff.reduce((s, b) => s + b.pax, 0),
    nights: new Set(att.map((b) => b.night)).size,
    postsIn: kol.filter((b) => postedBookings.has(b.id)).length,
  };
}
