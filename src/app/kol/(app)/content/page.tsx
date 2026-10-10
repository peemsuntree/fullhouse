import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { bookings, contentPosts, venueNights, venues } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { getT } from "@/lib/i18n/server";
import { addDays, businessNight, fmtNight } from "@/lib/time";
import { JobsTabs } from "@/components/kol/jobs-tabs";
import { ContentCard } from "@/components/kol/content-card";
import { Kicker, SectionTitle } from "@/components/kol/ui";

export const metadata = { title: "Content" };

/** K4 · Submit content — post links for nights you attended. */
export default async function ContentPage() {
  const u = await requireUser({ roles: ["kol"] });
  const { t, lang } = await getT("th");
  const since = addDays(businessNight(), -45);
  const d = await withAuth(async (tx) => {
    if (!u.personId) return { rows: [], posts: [] };
    const rows = await tx
      .select({ id: bookings.id, night: bookings.night, venue: venues.name, venueIg: venues.igHandle, tags: venueNights.tagHandles })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
      .where(and(eq(bookings.personId, u.personId), inArray(bookings.status, ["attended", "disputed"]), gte(bookings.night, since)))
      .orderBy(desc(bookings.night));
    const posts = await tx
      .select({ id: contentPosts.id, bookingId: contentPosts.bookingId, url: contentPosts.url, platform: contentPosts.platform, at: contentPosts.createdAt })
      .from(contentPosts)
      .where(and(eq(contentPosts.personId, u.personId), isNull(contentPosts.deletedAt)))
      .orderBy(desc(contentPosts.createdAt))
      .limit(30);
    const allBookings = posts.length
      ? await tx
          .select({ id: bookings.id, night: bookings.night, venue: venues.name })
          .from(bookings)
          .innerJoin(venues, eq(venues.id, bookings.venueId))
          .where(inArray(bookings.id, [...new Set(posts.map((p) => p.bookingId))]))
      : [];
    return { rows, posts: posts.map((p) => ({ ...p, b: allBookings.find((b) => b.id === p.bookingId) })) };
  });
  const done = new Set(d.posts.map((p) => p.bookingId));
  const missing = d.rows.filter((r) => !done.has(r.id));
  const tagLine = (r: (typeof d.rows)[number]) => r.tags || (r.venueIg ? `@${r.venueIg.replace(/^@/, "")} @fullhouse.agency` : "@fullhouse.agency");

  return (
    <div className="flex flex-col gap-3.5 px-4 pt-4">
      <JobsTabs active="content" badge={missing.length} />
      <div>
        <Kicker>{t("ส่งลิงก์โพสต์ให้ร้าน", "SEND YOUR POST LINKS TO THE VENUE")}</Kicker>
        <div className="display text-[48px] leading-none">CONTENT</div>
      </div>
      {missing.length === 0 ? (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">{t("ส่งครบแล้ว · ขอบคุณ!", "All sent · thank you!")}</div>
      ) : (
        missing.map((r, i) => (
          <ContentCard key={r.id} bookingId={r.id} venue={r.venue} hot={i === 0} sub={`${fmtNight(r.night, lang)} · ${t("แท็ก", "tag")} ${tagLine(r)}`} />
        ))
      )}
      {d.posts.length > 0 && (
        <>
          <SectionTitle size={20} className="mt-1">
            {t("ส่งแล้ว", "SENT")}
          </SectionTitle>
          <div className="border border-line bg-white">
            {d.posts.map((p) => (
              <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="flex justify-between gap-2.5 border-b border-hair px-3.5 py-3 last:border-b-0">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[14px] font-semibold">
                    {p.b?.venue ?? "—"} · <span className="font-normal text-muted">{p.b ? fmtNight(p.b.night, lang) : ""}</span>
                  </span>
                  <span className="truncate font-mono text-[11px] font-medium text-muted">{p.url.replace(/^https?:\/\/(www\.)?/, "")}</span>
                </div>
                <span className="font-bold text-ok-ink">✓</span>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
