import { and, eq, inArray } from "drizzle-orm";
import { bookings, venueNights } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { DoorList, type DoorRow } from "@/components/venue/door-list";
import { getT } from "@/lib/i18n/server";
import { businessNight, fmtNight, fmtTime, hm } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { B, ON_LIST, cardPhotos, personCards, requireVenueManager, venueInfo, type VBooking } from "../_lib/data";

export const metadata = { title: "Check-in" };

/**
 * V5 — Check-in for owners/managers (front of house has its own app at /door).
 * Records the venue's side of the door; disagreement with the PIC → Full House reviews.
 */
export default async function CheckInPage() {
  const u = await requireVenueManager();
  const { t, lang } = await getT("en");
  const night = businessNight();
  const data = await withAuth(async (tx) => {
    const venue = await venueInfo(tx, u.venueId);
    const [row] = await tx.select().from(venueNights).where(and(eq(venueNights.venueId, u.venueId), eq(venueNights.night, night)));
    const bks = (await tx
      .select(B)
      .from(bookings)
      .where(and(eq(bookings.venueId, u.venueId), eq(bookings.night, night), inArray(bookings.status, [...ON_LIST])))) as VBooking[];
    const cards = await personCards(
      tx,
      bks.map((b) => b.personId),
    );
    return { venue, row, bks, cards };
  });

  const order = { wait: 0, in: 1, out: 2, noshow: 3, noentry: 4 } as const;
  const rows: DoorRow[] = data.bks
    .map((b): DoorRow => {
      const c = data.cards.get(b.personId);
      const noShow = b.status === "no_show" || (b.status === "disputed" && b.venueMark === "no_show");
      const noEntry = b.status === "no_entry" || (b.status === "disputed" && b.venueMark === "no_entry");
      const isIn = !noShow && !noEntry && !!b.arrivalAt && (b.status === "attended" || b.status === "disputed");
      const state: DoorRow["state"] = noEntry ? "noentry" : noShow ? "noshow" : isIn ? (b.exitAt ? "out" : "in") : "wait";
      const badge =
        state === "wait"
          ? { l: t("รอ", "WAITING"), c: "bg-chip text-muted" }
          : state === "in"
            ? b.late
              ? { l: `IN ${fmtTime(b.arrivalAt)} · ${t("สาย", "LATE")}`, c: "bg-warn-soft text-warn-ink" }
              : { l: `IN ${fmtTime(b.arrivalAt)}`, c: "bg-ok-soft text-ok-ink" }
            : state === "out"
              ? { l: `OUT ${fmtTime(b.exitAt)}${b.leftEarly ? ` · ${t("ก่อนเวลา", "EARLY")}` : ""}`, c: "bg-ink text-white" }
              : state === "noshow"
                ? { l: t("ไม่มา", "NO-SHOW"), c: "bg-brand-soft text-brand" }
                : { l: t("ไม่ให้เข้า", "NO ENTRY"), c: "bg-brand-soft text-brand" };
      return {
        id: b.id,
        nick: c?.nickname ?? "—",
        handle: c?.ig_handle ?? null,
        kind: c?.kind ?? "KOL",
        pax: b.pax,
        photo: cardPhotos(c, 1)[0],
        state,
        badge: badge.l,
        badgeCls: badge.c,
        review: b.status === "disputed",
        canUndo: !!b.venueMark && !b.exitAt,
      };
    })
    .sort((a, b) => order[a.state] - order[b.state] || a.nick.localeCompare(b.nick));

  const checkIn = hm(data.row?.checkIn ?? data.venue?.defaultCheckIn);
  const checkOut = hm(data.row?.checkOut ?? data.venue?.defaultCheckOut);
  return (
    <Page>
      <DoorList
        rows={rows}
        total={rows.length}
        title={`${t("รายชื่อแขก", "GUEST LIST")} · ${fmtNight(night, lang).toUpperCase()}`}
        sub={`${t("เข้าภายใน", "in by")} ${checkIn} · ${t("อยู่ถึง", "stay until")} ${checkOut}`}
      />
    </Page>
  );
}
