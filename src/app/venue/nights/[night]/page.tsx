import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { bookings, venueNights } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Empty, buttonClass } from "@/components/ui";
import { ShortlistBoard } from "@/components/venue/shortlist-board";
import type { CardItem } from "@/components/venue/kol-detail";
import { NightChips, type Chip } from "@/components/venue/night-chips";
import { bookingBadge, type BookingStatus } from "@/components/venue/helpers";
import { getT } from "@/lib/i18n/server";
import { baht, followersShort, num } from "@/lib/money";
import { addDays, businessNight, dowLabel, dow, fmtNight, monthLabel } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { weekBudget } from "@/server/domain/shortlists";
import {
  B,
  cardPhotos,
  guestPhotosForShortlist,
  isISODate,
  itemsFor,
  nightInfos,
  personCards,
  requireVenueManager,
  shortlistsFor,
  slotStats,
  venueInfo,
  type VBooking,
} from "../../_lib/data";

export async function generateMetadata({ params }: { params: Promise<{ night: string }> }) {
  const { night } = await params;
  return { title: isISODate(night) ? `Shortlist ${fmtNight(night)}` : "Shortlist" };
}

/** V2 — Shortlist for a night: pick / pass, picks tray, send picks. V3 opens over it. */
export default async function ShortlistPage({ params }: { params: Promise<{ night: string }> }) {
  const u = await requireVenueManager();
  const { night } = await params;
  if (!isISODate(night)) notFound();
  const { t, lang } = await getT("en");
  const tonight = businessNight();

  const data = await withAuth(async (tx) => {
    const venue = await venueInfo(tx, u.venueId);
    const [row] = await tx.select().from(venueNights).where(and(eq(venueNights.venueId, u.venueId), eq(venueNights.night, night)));
    const [sl] = row ? await shortlistsFor(tx, [row.id]) : [];
    const items = sl ? await itemsFor(tx, [sl.id]) : [];
    const bks = await tx
      .select(B)
      .from(bookings)
      .where(and(eq(bookings.venueId, u.venueId), eq(bookings.night, night)));
    const cards = await personCards(tx, [...items.map((i) => i.personId), ...bks.map((b) => b.personId)]);
    const hist = items.length
      ? await tx
          .select({ personId: bookings.personId, night: bookings.night, rating: bookings.venueRating, comment: bookings.venueComment })
          .from(bookings)
          .where(
            and(
              eq(bookings.venueId, u.venueId),
              eq(bookings.status, "attended"),
              inArray(
                bookings.personId,
                items.map((i) => i.personId),
              ),
            ),
          )
          .orderBy(desc(bookings.night))
      : [];
    const budget = await weekBudget(tx, u.venueId, night);
    // chips: tonight and the nights around it
    const from = night < tonight ? night : tonight;
    const ni = await nightInfos(tx, u.venueId, from, addDays(tonight, 21));
    return { venue, row, sl, items, bks, cards, hist, budget, ni };
  });

  const { venue, row, sl, items, bks, cards } = data;
  const guests = sl ? await guestPhotosForShortlist(u, sl.id) : new Map<string, (string | null)[]>();
  const stats = slotStats(bks as VBooking[]);

  const chipFor = (n: string): Chip | null => {
    const info = data.ni.infos.get(n);
    if (!info) return null;
    const lbl = `${dowLabel(dow(n), lang)} ${Number(n.slice(8))}`;
    const open = info.openSlots ?? 0;
    if (info.shortlist?.status === "published") return { href: `/venue/nights/${n}`, label: `${lbl} · ${t("ชอร์ตลิสต์", "shortlist")}`, active: n === night };
    if (info.used > 0 || info.shortlist?.status === "confirmed") return { href: `/venue/nights/${n}`, label: `${lbl} · ${info.used}/${open}`, active: n === night };
    if (open > 0 && !info.closed && n >= tonight) return { href: `/venue/nights/${n}`, label: `${lbl} · ${t("กำลังคัด", "curating")}`, active: n === night };
    return n === night ? { href: `/venue/nights/${n}`, label: lbl, active: true } : null;
  };
  const chipNights = [...data.ni.infos.keys()].filter((n) => n >= tonight || n === night);
  const chips: Chip[] = [];
  for (const n of chipNights) {
    const c = chipFor(n);
    if (c) chips.push(c);
    if (chips.length >= 5 && n > night) break;
  }

  const titleDow = `${dowLabel(dow(night), "en").toUpperCase()} ${Number(night.slice(8))}`;
  const titleRest = monthLabel(Number(night.slice(5, 7)), "en").toUpperCase();
  const nightLabel = `${fmtNight(night, lang).toUpperCase()} · ${t("ชอร์ตลิสต์", "SHORTLIST")}`;

  if (!sl) {
    const notSet = !row || row.openSlots === null || row.closed || row.openSlots === 0;
    return (
      <Page>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Link href="/venue" className="font-mono text-[12px] font-medium text-muted lg:hidden">
              ← {t("หน้าหลัก", "HOME")}
            </Link>
            <div className="label mt-3 lg:mt-0">{t("ชอร์ตลิสต์ · คัดโดย FULL HOUSE", "SHORTLIST · CURATED BY FULL HOUSE")}</div>
            <div className="display mt-1 text-[52px] leading-[1.05] lg:text-[64px]">
              {titleDow} <span className="text-brand">{titleRest}</span>
            </div>
          </div>
          <NightChips chips={chips} />
        </div>
        {row?.closed ? (
          <Empty title={t("ปิดคืนนี้", "Closed this night")}>{t("คุณปิดคืนนี้ไว้ เปิดได้ในหน้าที่ว่าง", "You closed this night. Reopen it on Open slots.")}</Empty>
        ) : notSet ? (
          <Empty title={t("ยังไม่ได้ตั้งที่ว่าง", "Slots not set")}>
            {t("ตั้งจำนวนที่ว่างก่อน แล้ว Full House จะส่งชอร์ตลิสต์ให้", "Set open slots for this night and Full House will send a shortlist.")}{" "}
            <Link href={`/venue/slots?m=${night.slice(0, 7)}&d=${night}`} className="font-semibold text-brand">
              {t("ตั้งที่ว่าง →", "Set slots →")}
            </Link>
          </Empty>
        ) : (
          <Empty title={t("กำลังคัดรายชื่อ", "Being curated")}>
            {t(`Full House กำลังทำลิสต์ให้คุณ · เปิดรับ ${row?.openSlots} ที่`, `Full House is building your list · ${row?.openSlots} open slots`)}
          </Empty>
        )}
      </Page>
    );
  }

  const histBy = new Map<string, { night: string; rating: number | null; comment: string | null }[]>();
  for (const h of data.hist) {
    const l = histBy.get(h.personId) ?? [];
    l.push(h);
    histBy.set(h.personId, l);
  }
  const bookingByItem = new Map(bks.filter((b) => b.shortlistItemId).map((b) => [b.shortlistItemId!, b]));
  const cardItems: CardItem[] = items.map((i) => {
    const c = cards.get(i.personId);
    const b = bookingByItem.get(i.id);
    const h = histBy.get(i.personId) ?? [];
    const free = !i.venuePrice || num(i.venuePrice) === 0;
    return {
      id: i.id,
      personId: i.personId,
      nick: c?.nickname ?? "—",
      kind: c?.kind ?? "KOL",
      typeLine: c?.kind === "F&F" ? t("แขกเพื่อนและครอบครัว", "Friends & family guest") : [c?.type, c?.subtype].filter(Boolean).join(" · "),
      followers: followersShort(c?.followers),
      nightsHere: c?.nights_here ?? 0,
      lastHere: h[0] ? fmtNight(h[0].night, lang, { dow: false }) : null,
      rating: c?.rating_here ? Number(c.rating_here).toFixed(1) : null,
      price: free ? t("ไม่มีค่าใช้จ่าย", "No charge") : baht(i.venuePrice),
      amount: free ? "0" : (i.venuePrice ?? "0"),
      pax: i.pax,
      decision: i.decision,
      passReason: i.passReason,
      photos: cardPhotos(c),
      guests: guests.get(i.id) ?? [],
      bookingStatus: b?.status ?? null,
      bookingBadge: b ? bookingBadge(b.status as BookingStatus, t) : null,
      igHandle: c?.ig_handle ?? null,
      history: h.slice(0, 6).map((x) => ({ night: fmtNight(x.night, lang, { dow: false, year: true }).toUpperCase(), stars: x.rating, note: x.comment })),
    };
  });

  return (
    <Page>
      {sl.status === "confirmed" && (
        <div className="flex items-center justify-between gap-3 bg-ink px-3.5 py-2.5 text-[13px] text-white">
          <span>{t("ส่งตัวเลือกครบแล้วสำหรับคืนนี้ — ที่ว่างเต็ม", "Picks are sent for this night — all slots are taken.")}</span>
          <Link href={`/venue/requests?night=${night}`} className={buttonClass("white", { size: "sm" })}>
            {t("ดูคำขอ →", "Requests →")}
          </Link>
        </div>
      )}
      <ShortlistBoard
        night={night}
        venueNightId={row!.id}
        venueName={venue?.name ?? ""}
        titleDow={titleDow}
        titleRest={titleRest}
        nightLabel={nightLabel}
        open={row?.openSlots ?? 0}
        booked={stats.used}
        budget={{ budget: data.budget.budget, booked: data.budget.booked, left: data.budget.left }}
        items={cardItems}
        chips={<NightChips chips={chips} />}
        confirmed={sl.status === "confirmed"}
      />
    </Page>
  );
}
