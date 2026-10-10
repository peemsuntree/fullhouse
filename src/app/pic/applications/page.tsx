import Link from "next/link";
import { and, asc, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { bookings, groupGuests, nightApplications, people, settings, shortlistItems, shortlists, venueNights, venues } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Display, Empty, Label } from "@/components/ui";
import { ApplicationsBoard, type AppGroup } from "@/components/pic/applications-board";
import { getT } from "@/lib/i18n/server";
import { businessNight, diffDays, fmtNight, fmtTime, hm } from "@/lib/time";
import { baht, followersShort, num } from "@/lib/money";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { priceFor } from "@/server/domain/pricing";
import { weekBudget } from "@/server/domain/shortlists";
import { myVenues, scopeAll } from "../_lib/scope";
import { agoLabel, photoUrls } from "../_lib/data";

export const metadata = { title: "Applications" };

/**
 * P9 · KOLs apply to open venue nights (K8). The PIC sets this send's venue
 * price + net pay and approves → shortlist item; the venue never sees
 * unapproved applicants.
 */
export default async function ApplicationsPage() {
  const { t, lang } = await getT("th");
  const tonight = businessNight();
  const data = await withAuth(async (tx, u) => {
    const vs = await myVenues(tx, u, await scopeAll(u));
    const vIds = vs.map((v) => v.id);
    if (!vIds.length) return { groups: [] as AppGroup[], left: 0, lowPct: 25 };
    const [st] = await tx.select({ low: settings.lowMarginPct }).from(settings).where(eq(settings.id, 1));
    const apps = await tx
      .select({
        id: nightApplications.id,
        status: nightApplications.status,
        pax: nightApplications.pax,
        venuePrice: nightApplications.venuePrice,
        netPay: nightApplications.netPay,
        decidedBy: nightApplications.decidedBy,
        declineReason: nightApplications.declineReason,
        createdAt: nightApplications.createdAt,
        venueNightId: venueNights.id,
        night: venueNights.night,
        openSlots: venueNights.openSlots,
        checkIn: venueNights.checkIn,
        checkOut: venueNights.checkOut,
        venueId: venues.id,
        venue: venues.name,
        defIn: venues.defaultCheckIn,
        defOut: venues.defaultCheckOut,
        personId: people.id,
        nickname: people.nickname,
        type: people.type,
        subtype: people.subtype,
        followers: people.followers,
      })
      .from(nightApplications)
      .innerJoin(venueNights, eq(venueNights.id, nightApplications.venueNightId))
      .innerJoin(venues, eq(venues.id, venueNights.venueId))
      .innerJoin(people, eq(people.id, nightApplications.personId))
      .where(and(inArray(venues.id, vIds), gte(venueNights.night, tonight), ne(nightApplications.status, "withdrawn")))
      .orderBy(asc(venueNights.night), asc(venues.name), asc(nightApplications.createdAt));
    if (!apps.length) return { groups: [] as AppGroup[], left: 0, lowPct: num(st?.low ?? 25) };

    const appIds = apps.map((a) => a.id);
    const personIds = [...new Set(apps.map((a) => a.personId))];
    const nightIds = [...new Set(apps.map((a) => a.venueNightId))];
    const guests = await tx
      .select({ appId: groupGuests.nightApplicationId, photo: groupGuests.photoFileId, nickname: groupGuests.nickname })
      .from(groupGuests)
      .where(inArray(groupGuests.nightApplicationId, appIds))
      .orderBy(asc(groupGuests.position));
    const photos = await photoUrls(tx, personIds);
    const stats = await tx
      .select({
        personId: bookings.personId,
        last: sql<string | null>`max(${bookings.night}) filter (where ${bookings.status} = 'attended')`,
        rating: sql<string | null>`round(avg(${bookings.venueRating})::numeric, 1)::text`,
      })
      .from(bookings)
      .where(inArray(bookings.personId, personIds))
      .groupBy(bookings.personId);
    const filled = await tx
      .select({ venueNightId: shortlists.venueNightId, pax: sql<number>`coalesce(sum(${shortlistItems.pax}), 0)::int` })
      .from(shortlistItems)
      .innerJoin(shortlists, eq(shortlists.id, shortlistItems.shortlistId))
      .where(
        and(
          inArray(shortlists.venueNightId, nightIds),
          isNull(shortlistItems.removedAt),
          sql`${shortlistItems.decision} is distinct from 'passed'`,
        ),
      )
      .groupBy(shortlists.venueNightId);

    const groups: AppGroup[] = [];
    let left = 0;
    for (const a of apps) {
      let g = groups.find((x) => x.venueNightId === a.venueNightId);
      if (!g) {
        const b = await weekBudget(tx, a.venueId, a.night);
        g = {
          venueNightId: a.venueNightId,
          venue: a.venue,
          night: `${fmtNight(a.night, lang)} · ${hm(a.checkIn ?? a.defIn)} – ${hm(a.checkOut ?? a.defOut)}`,
          nightShort: fmtNight(a.night, lang).replace(/ \S+$/, ""),
          slots: a.openSlots,
          filled: filled.find((f) => f.venueNightId === a.venueNightId)?.pax ?? 0,
          budget: b.left === null ? "—" : baht(b.left),
          rows: [],
        };
        groups.push(g);
      }
      const [last] = await tx
        .select({ venuePrice: bookings.venuePrice, netPay: bookings.netPay })
        .from(bookings)
        .where(
          and(
            eq(bookings.personId, a.personId),
            eq(bookings.venueId, a.venueId),
            inArray(bookings.status, ["attended", "confirmed", "no_show", "disputed"]),
            sql`${bookings.venuePrice} is not null`,
          ),
        )
        .orderBy(desc(bookings.night))
        .limit(1);
      const card = a.status === "pending" && !last ? await priceFor(tx, a.personId, a.venueId, a.night) : null;
      const s = stats.find((x) => x.personId === a.personId);
      const rest = s?.last ? diffDays(a.night, s.last) : null;
      if (a.status === "pending") left++;
      const vp = a.status === "approved" ? a.venuePrice : (last?.venuePrice ?? card?.venuePrice ?? null);
      const np = a.status === "approved" ? a.netPay : (last?.netPay ?? card?.netPay ?? null);
      g.rows.push({
        id: a.id,
        nickname: a.nickname,
        photo: photos.get(a.personId) ?? null,
        type: [a.type, a.subtype].filter(Boolean).join(" · ") || "—",
        followers: followersShort(a.followers),
        rest: rest === null ? t("ใหม่", "new") : `${rest}d`,
        rating: s?.rating ?? "new",
        pax: a.pax,
        guests: guests.filter((x) => x.appId === a.id).map((x) => ({ photo: fileUrl(x.photo), nickname: x.nickname })),
        price: vp ? String(Math.round(num(vp))) : "",
        net: np ? String(Math.round(num(np))) : "",
        hint: last
          ? t(`ครั้งก่อน ${baht(last.venuePrice)}`, `Last time ${baht(last.venuePrice)}`)
          : card && card.source !== "none"
            ? t(`ไม่มีราคาครั้งก่อน · ${card.source === "rate" ? "rate card" : "tier"}`, `No last price · ${card.source === "rate" ? "rate card" : "tier"}`)
            : t("ไม่มีราคาครั้งก่อน", "No last price"),
        at: agoLabel(a.createdAt, lang, tonight, fmtTime, (d) => fmtNight(d, lang, { dow: false })),
        state:
          a.status === "pending" ? "pending" : a.status === "approved" ? "approved" : a.decidedBy ? "declined" : "auto",
      });
    }
    return { groups, left, lowPct: num(st?.low ?? 25) };
  });

  return (
    <Page>
      <div className="flex items-end justify-between gap-4">
        <div>
          <Label>
            {t("KOL สมัครคืนที่ร้านเปิด", "KOLs applying to open nights")}
            <span className="hidden lg:inline">{t(" · อนุมัติแล้วจะเข้า shortlist ของคืนนั้น", " · approved → that night's shortlist")}</span>
          </Label>
          <Display as="h1" className="text-[48px] lg:text-[56px]">
            <span className="lg:hidden">APPLY</span>
            <span className="hidden lg:inline">APPLICATIONS</span> <span className="text-brand">{data.left}</span>
          </Display>
        </div>
        <Link href="/pic/shortlists" className="hidden font-mono text-[12px] font-semibold text-brand lg:block">
          {t("เปิด SHORTLIST BUILDER →", "OPEN SHORTLIST BUILDER →")}
        </Link>
      </div>
      {data.groups.length === 0 ? (
        <Empty title={t("ยังไม่มีใบสมัคร", "No applications")}>{t("เมื่อ KOL สมัครคืนที่ร้านของคุณเปิด จะขึ้นที่นี่", "When KOLs apply to your venues' open nights they show up here.")}</Empty>
      ) : (
        <ApplicationsBoard groups={data.groups} lowPct={data.lowPct} />
      )}
      <p className="text-[12px] leading-normal text-muted">
        {t(
          "คนที่ถูกระงับหรือ Inactive สมัครไม่ได้ · คนที่ร้านเคยให้ “Not a fit” จะไม่ผ่านอัตโนมัติ · PIC ตั้งราคาสำหรับครั้งนี้เอง ราคาครั้งก่อนเป็นแค่คำแนะนำ · อนุมัติแล้วราคานี้จะอยู่บน shortlist — ถ้า shortlist เผยแพร่แล้ว ร้านจะเห็นการ์ดใหม่ทันที",
          "Blacklisted and Inactive people can't apply. Anyone the venue passed as “Not a fit” is declined automatically. The PIC sets the price for this send — last time's price is only a hint. Approving puts that price on the shortlist item; if the shortlist is already published, the venue sees the new card right away.",
        )}
      </p>
      <Link href="/pic/shortlists" className="font-mono text-[12px] font-semibold text-brand lg:hidden">
        {t("เปิด SHORTLIST BUILDER →", "OPEN SHORTLIST BUILDER →")}
      </Link>
    </Page>
  );
}
