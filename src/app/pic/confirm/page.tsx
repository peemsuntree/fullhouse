import { and, asc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { bookings, people, users, venues } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Display, Empty, Label } from "@/components/ui";
import { ConfirmQueue, type QueueRow } from "@/components/pic/confirm-queue";
import { getT } from "@/lib/i18n/server";
import { businessNight, fmtNight, fmtTime } from "@/lib/time";
import { baht } from "@/lib/money";
import { withAuth } from "@/server/auth";
import { myVenues, scopeAll } from "../_lib/scope";
import { agoLabel, photoUrls } from "../_lib/data";

export const metadata = { title: "Confirm" };

/** P3 · Confirm queue — venue picks waiting for the PIC to confirm with the KOL. */
export default async function ConfirmPage() {
  const { t, lang } = await getT("th");
  const tonight = businessNight();
  const today = tonight;
  const rows = await withAuth(async (tx, u) => {
    const vs = await myVenues(tx, u, await scopeAll(u));
    const vIds = vs.map((v) => v.id);
    if (!vIds.length) return [];
    const recent = sql`now() - interval '3 hours'`;
    const list = await tx
      .select({
        id: bookings.id,
        night: bookings.night,
        status: bookings.status,
        pax: bookings.pax,
        venuePrice: bookings.venuePrice,
        netPay: bookings.netPay,
        requestedAt: bookings.requestedAt,
        confirmedAt: bookings.confirmedAt,
        kolAcceptedAt: bookings.kolAcceptedAt,
        statusReason: bookings.statusReason,
        venue: venues.name,
        personId: people.id,
        nickname: people.nickname,
        igHandle: people.igHandle,
        phone: people.phone,
      })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .innerJoin(people, eq(people.id, bookings.personId))
      .where(
        and(
          inArray(bookings.venueId, vIds),
          gte(bookings.night, tonight),
          or(
            eq(bookings.status, "requested"),
            and(
              eq(bookings.status, "confirmed"),
              or(and(eq(bookings.confirmedBy, u.id), gte(bookings.confirmedAt, recent)), gte(bookings.kolAcceptedAt, recent)),
            ),
            and(eq(bookings.status, "declined"), gte(bookings.updatedAt, recent)),
          ),
        ),
      )
      .orderBy(asc(bookings.night), asc(venues.name), asc(bookings.requestedAt));
    const ids = list.map((r) => r.personId);
    const lineUsers = ids.length
      ? await tx
          .select({ personId: users.personId })
          .from(users)
          .where(and(inArray(users.personId, ids), isNotNull(users.lineUserId), isNull(users.deletedAt)))
      : [];
    const onLine = new Set(lineUsers.map((x) => x.personId));
    const photos = await photoUrls(tx, ids);
    return list.map(
      (r): QueueRow => ({
        id: r.id,
        groupKey: `${r.night}|${r.venue}`,
        groupLabel: `${r.venue} · ${fmtNight(r.night, lang)}`,
        nickname: r.nickname,
        handle: r.igHandle,
        photo: photos.get(r.personId) ?? null,
        venueNight: `${r.venue} · ${fmtNight(r.night, lang, { dow: true }).replace(/ \S+$/, "")}`,
        price: baht(r.venuePrice),
        net: baht(r.netPay),
        pax: r.pax,
        ago: r.requestedAt ? `${t("เลือก", "Picked")} ${agoLabel(r.requestedAt, lang, today, fmtTime, (d) => fmtNight(d, lang, { dow: false }))}` : "—",
        phone: r.phone,
        line: onLine.has(r.personId),
        state: r.status === "requested" ? "pending" : r.status === "declined" ? "declined" : r.kolAcceptedAt ? "kol" : "confirmed",
      }),
    );
  });
  const left = rows.filter((r) => r.state === "pending").length;
  return (
    <Page>
      <div>
        <Label>{t("ร้านเลือกแล้ว · ติดต่อ KOL แล้วกดยืนยันหรือไม่ว่าง", "Venue picks · contact the KOL, then confirm or mark unavailable")}</Label>
        <Display as="h1" className="text-[52px] lg:text-[56px]">
          CONFIRM <span className="text-brand">{left}</span>
        </Display>
      </div>
      {rows.length === 0 ? (
        <Empty title={t("ไม่มีคิวรอยืนยัน", "Nothing to confirm")}>{t("ร้านยังไม่ได้เลือกใครเพิ่ม", "No venue picks are waiting.")}</Empty>
      ) : (
        <ConfirmQueue rows={rows} />
      )}
      <p className="text-[12px] leading-normal text-muted">
        {t(
          "ยืนยันแล้วร้านจะได้รับแจ้งทันที · ไม่ว่าง = ช่องว่างกลับไปให้ร้านเลือกใหม่จาก shortlist เดิม · KOL ที่กดรับในแอปเองจะยืนยันอัตโนมัติ",
          "Confirming tells the venue right away · Unavailable reopens the slot so the venue can pick again · KOLs who accept in the app are confirmed automatically",
        )}
      </p>
    </Page>
  );
}
