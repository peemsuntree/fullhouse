import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { bookings } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Empty } from "@/components/ui";
import { NightChips } from "@/components/venue/night-chips";
import { RateNight, type RateRow } from "@/components/venue/rate-night";
import { getT } from "@/lib/i18n/server";
import { addDays, businessNight, dowLabel, dow, fmtNight, fmtTime } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { B, cardPhotos, isISODate, personCards, requireVenueManager, str, type VBooking } from "../_lib/data";

export const metadata = { title: "Rate the night" };

/** V6 — Rate the night: last night's attended guests, 1–5 + optional comment. */
export default async function RatePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireVenueManager();
  const sp = await searchParams;
  const { t, lang } = await getT("en");
  const tonight = businessNight();
  const data = await withAuth(async (tx) => {
    const recent = (await tx
      .select(B)
      .from(bookings)
      .where(and(eq(bookings.venueId, u.venueId), eq(bookings.status, "attended"), lt(bookings.night, tonight), gte(bookings.night, addDays(tonight, -30))))
      .orderBy(desc(bookings.night), asc(bookings.arrivalAt))) as VBooking[];
    const cards = await personCards(
      tx,
      recent.map((b) => b.personId),
    );
    return { recent, cards };
  });
  const nights = [...new Set(data.recent.map((b) => b.night))];
  const want = str(sp.night);
  const sel = isISODate(want) && nights.includes(want) ? want : nights[0];
  const yesterday = addDays(tonight, -1);

  if (!sel) {
    return (
      <Page>
        <div className="display text-[44px] leading-none lg:text-[56px]">{t("ให้คะแนนคืนนี้", "RATE THE NIGHT")}</div>
        <Empty title={t("ยังไม่มีคืนให้คะแนน", "Nothing to rate yet")}>{t("แขกที่มาแล้วจะขึ้นที่นี่หลังจบคืน", "Guests who attended show up here after the night.")}</Empty>
      </Page>
    );
  }

  const rows: RateRow[] = data.recent
    .filter((b) => b.night === sel)
    .map((b) => {
      const c = data.cards.get(b.personId);
      const inT = `${t("เข้า", "In")} ${fmtTime(b.arrivalAt)}${b.late ? ` (${t("สาย", "late")})` : ""}`;
      const outT = b.exitAt ? ` · ${t("ออก", "out")} ${fmtTime(b.exitAt)}${b.leftEarly ? ` (${t("ก่อนเวลา", "early")})` : ""}` : "";
      return {
        id: b.id,
        nick: `${c?.nickname ?? "—"}${c?.kind === "F&F" ? " · F&F" : ""}`,
        sub: inT + outT + (b.pax > 1 ? ` · pax ${b.pax}` : ""),
        photo: cardPhotos(c, 1)[0],
        rating: b.venueRating,
        comment: b.venueComment ?? "",
      };
    });

  const kicker = `${sel === yesterday ? t("เมื่อคืน", "LAST NIGHT") : t("คืน", "NIGHT")} · ${fmtNight(sel, lang).toUpperCase()}`;
  const chips = nights.slice(0, 5).map((n) => ({ href: `/venue/rate?night=${n}`, label: `${dowLabel(dow(n), lang)} ${Number(n.slice(8))}`, active: n === sel }));
  return (
    <Page>
      <RateNight key={sel} rows={rows} kicker={kicker} chips={<NightChips chips={chips} tone="ink" />} />
    </Page>
  );
}
