import Link from "next/link";
import { and, asc, desc, eq, gte, inArray, isNull, notExists, sql } from "drizzle-orm";
import { bookings, contentPosts, nightApplications, notifications, people, venueNights, venues } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { nightTimes } from "@/server/domain/nights";
import { getT } from "@/lib/i18n/server";
import { addDays, businessNight, dow, dowLabel, fmtNight, fmtTime } from "@/lib/time";
import { baht } from "@/lib/money";
import { LangToggle } from "@/components/ui/client";
import { DateBlock, Kicker, KolTop, SectionTitle } from "@/components/kol/ui";
import { PageHeader } from "@/components/shell/page-header";
import { KolActionLink, OfferActions } from "@/components/kol/offer-actions";
import { NoticeAccept } from "@/components/kol/notice";
import { noticeState, timesLine } from "../_lib/data";
import { cn } from "@/lib/cn";

export const metadata = { title: "Home" };

/** K2 · KOL home — new offers to accept or decline, upcoming nights, links to send, notifications. */
export default async function KolHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const u = await requireUser({ roles: ["kol"] });
  const { t, lang } = await getT("th");
  const { welcome } = await searchParams;
  const tonight = businessNight();
  const pid = u.personId;
  const d = await withAuth(async (tx) => {
    if (!pid) return null;
    const [p] = await tx.select({ nickname: people.nickname, onboarding: people.onboardingStatus }).from(people).where(eq(people.id, pid));
    const rows = await tx
      .select({
        id: bookings.id,
        night: bookings.night,
        status: bookings.status,
        statusReason: bookings.statusReason,
        kolAcceptedAt: bookings.kolAcceptedAt,
        updatedAt: bookings.updatedAt,
        netPay: bookings.netPay,
        pax: bookings.pax,
        venue: venues.name,
        area: venues.area,
        defIn: venues.defaultCheckIn,
        defOut: venues.defaultCheckOut,
        checkIn: venueNights.checkIn,
        checkOut: venueNights.checkOut,
        dress: venueNights.dressCode,
      })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
      .where(and(eq(bookings.personId, pid), inArray(bookings.status, ["requested", "confirmed", "declined"]), gte(bookings.night, tonight)))
      .orderBy(asc(bookings.night));
    const [missing] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(bookings)
      .where(
        and(
          eq(bookings.personId, pid),
          eq(bookings.status, "attended"),
          gte(bookings.night, addDays(tonight, -30)),
          notExists(tx.select({ x: contentPosts.id }).from(contentPosts).where(and(eq(contentPosts.bookingId, bookings.id), isNull(contentPosts.deletedAt)))),
        ),
      );
    const [apps] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(nightApplications)
      .innerJoin(venueNights, eq(venueNights.id, nightApplications.venueNightId))
      .where(and(eq(nightApplications.personId, pid), eq(nightApplications.status, "pending"), gte(venueNights.night, tonight)));
    const notes = await tx
      .select({ id: notifications.id, title: notifications.title, body: notifications.body, link: notifications.link, readAt: notifications.readAt, at: notifications.createdAt })
      .from(notifications)
      .where(eq(notifications.userId, u.id))
      .orderBy(desc(notifications.createdAt))
      .limit(5);
    const notice = await noticeState(tx, pid);
    return { p, rows, missing: missing?.n ?? 0, apps: apps?.n ?? 0, notes, notice };
  });

  if (!d?.p)
    return (
      <div className="flex flex-col gap-3.5 px-4 pt-4">
        <KolTop right={<LangToggle />} />
        <div className="border border-line bg-white p-4 text-[14px]">{t("บัญชีนี้ยังไม่ได้เชื่อมกับโปรไฟล์ — ติดต่อ Full House", "This account isn't linked to a profile yet — contact Full House")}</div>
      </div>
    );

  // answered in the last 15 minutes → stays on the card with UNDO
  // eslint-disable-next-line react-hooks/purity -- request-time render
  const now = Date.now();
  const recent = (at: Date | null) => !!at && now - new Date(at).getTime() < 15 * 60_000;
  const answered = (r: (typeof d.rows)[number]): "yes" | "no" | undefined =>
    r.status === "confirmed" && recent(r.kolAcceptedAt)
      ? "yes"
      : r.status === "declined" && r.statusReason === "KOL not available" && recent(r.updatedAt)
        ? "no"
        : undefined;
  const offers = d.rows.filter((r) => r.status === "requested" || answered(r));
  const upcoming = d.rows.filter((r) => r.status === "confirmed" && !answered(r));
  const unread = d.notes.filter((n) => !n.readAt).length;
  const onboardingDone = d.p.onboarding === "complete";

  return (
    <div className="flex flex-col gap-3.5 px-4 pt-4">
      <div className="lg:hidden">
        <KolTop right={<LangToggle />} />
      </div>
      <PageHeader
        kicker={t("สวัสดี", "HELLO")}
        title={d.p.nickname}
        right={
          <div className="hidden lg:block">
            <LangToggle />
          </div>
        }
      />

      {welcome && onboardingDone && (
        <div className="bg-ok-soft px-3.5 py-3 text-[13px] text-ok-ink">
          <b>{t("✓ Onboarding เสร็จแล้ว", "✓ Onboarding done")}</b>
        </div>
      )}
      {!onboardingDone && (
        <Link href="/kol/onboarding" className="flex items-center justify-between gap-3 bg-brand px-3.5 py-3 text-white">
          <div className="flex flex-col">
            <span className="text-[14px] font-bold">{t("ทำ onboarding ให้เสร็จ", "Finish onboarding")}</span>
          </div>
          <span className="shrink-0 font-mono text-[12px] font-semibold">→</span>
        </Link>
      )}
      {onboardingDone && !d.notice.accepted && (
        <div className="flex items-center justify-between gap-3 bg-warn-soft px-3.5 py-3 text-warn-ink">
          <div className="flex flex-col">
            <span className="text-[14px] font-bold">{t("KOL Notice ฉบับใหม่", "New KOL Notice")} · v{d.notice.version}</span>
          </div>
          <NoticeAccept version={d.notice.version} label={t("อ่าน →", "Read →")} className="shrink-0 bg-warn-ink px-3 py-2 text-[13px] font-bold text-white" />
        </div>
      )}

      <SectionTitle>
        {t("งานเสนอใหม่", "NEW OFFERS")} <span className="text-brand">{offers.length}</span>
      </SectionTitle>
      {offers.length === 0 && (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">
          {t("ยังไม่มีงานเสนอ", "No offers yet")}{" "}
          <Link href="/kol/nights" className="font-semibold text-brand">
            {t("คืนที่เปิด →", "Open nights →")}
          </Link>
        </div>
      )}
      {offers.map((o) => {
        const tm = nightTimes(o, { defaultCheckIn: o.defIn, defaultCheckOut: o.defOut });
        return (
          <div key={o.id} className="flex flex-col border-2 border-brand bg-white">
            <Link href={`/kol/bookings/${o.id}`} className="flex items-start justify-between gap-3 p-3.5">
              <div className="flex min-w-0 flex-col gap-0.5">
                <Kicker>{fmtNight(o.night, lang)}</Kicker>
                <span className="display truncate text-[32px] leading-none">{o.venue}</span>
                <span className="text-[13px] text-muted">{timesLine(o.area, tm.checkIn, tm.checkOut, o.pax > 1 ? t(`${o.pax} คน`, `${o.pax} people`) : null)}</span>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-mono text-[10px] font-medium text-muted">{t("คุณได้รับ", "YOU GET")}</div>
                <div className="display text-[30px] leading-none">{o.netPay ? baht(o.netPay) : "—"}</div>
                <div className="text-[10px] text-muted">{t("ก่อนหัก 3%", "before 3% WHT")}</div>
              </div>
            </Link>
            <OfferActions bookingId={o.id} answered={answered(o)} />
          </div>
        );
      })}

      <SectionTitle className="mt-1">{t("คืนที่จะถึง", "UPCOMING")}</SectionTitle>
      {upcoming.length === 0 ? (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">{t("ยังไม่มีคืนที่ยืนยัน", "No confirmed nights yet")}</div>
      ) : (
        <div className="border border-line bg-white">
          {upcoming.map((b) => {
            const tm = nightTimes(b, { defaultCheckIn: b.defIn, defaultCheckOut: b.defOut });
            const isTonight = b.night === tonight;
            return (
              <Link key={b.id} href={`/kol/bookings/${b.id}`} className="flex items-center gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
                <DateBlock top={isTonight ? t("คืนนี้", "TONIGHT") : dowLabel(dow(b.night), lang)} day={Number(b.night.slice(8))} hot={isTonight} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold">{b.venue}</span>
                  <span className="text-[12px] text-muted">
                    {t("เช็คอินก่อน", "In by")} {tm.checkIn}
                    {b.dress ? ` · ${b.dress}` : ""}
                  </span>
                </div>
                <span className={cn("font-mono text-[11px] font-semibold", isTonight ? "text-brand" : "text-muted")}>BRIEF →</span>
              </Link>
            );
          })}
        </div>
      )}

      {d.apps > 0 && (
        <Link href="/kol/nights" className="flex items-center justify-between border border-line bg-white px-3.5 py-3">
          <span className="text-[14px] font-semibold">{t(`สมัครคืนไว้ ${d.apps} คืน · รอ PIC ตรวจ`, `${d.apps} night application${d.apps > 1 ? "s" : ""} waiting for your PIC`)}</span>
          <span className="font-mono text-[11px] font-semibold text-brand">→</span>
        </Link>
      )}

      {d.missing > 0 && (
        <Link href="/kol/content" className="flex items-center justify-between bg-ink p-3.5 text-white">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-[10px] font-medium text-[#C9C0BC]">{t("ค้างส่งลิงก์โพสต์", "POST LINKS TO SEND")}</span>
            <span className="display text-[22px]">{t(`${d.missing} งาน`, `${d.missing} night${d.missing > 1 ? "s" : ""}`)}</span>
          </div>
          <span className="font-mono text-[12px] font-semibold">{t("ส่งลิงก์ →", "SEND →")}</span>
        </Link>
      )}

      {d.notes.length > 0 && (
        <>
          <div className="mt-1 flex items-end justify-between">
            <SectionTitle size={20}>
              {t("แจ้งเตือน", "NOTIFICATIONS")} {unread > 0 && <span className="text-brand">{unread}</span>}
            </SectionTitle>
            {unread > 0 && (
              <KolActionLink kind="read" className="font-mono text-[11px] font-semibold text-muted">
                {t("อ่านทั้งหมด", "MARK ALL READ")}
              </KolActionLink>
            )}
          </div>
          <div className="border border-line bg-white">
            {d.notes.map((n) => {
              const inner = (
                <>
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0", n.readAt ? "bg-transparent" : "bg-brand")} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-[14px]", n.readAt ? "text-body2" : "font-semibold")}>{n.title}</span>
                    {n.body && <span className="text-[12px] text-muted">{n.body}</span>}
                    <span className="font-mono text-[10px] font-medium text-faint">
                      {fmtNight(businessNight(n.at, 0), lang, { dow: false })} · {fmtTime(n.at)}
                    </span>
                  </div>
                </>
              );
              const link = n.link?.startsWith("/kol") ? n.link : null;
              return link ? (
                <Link key={n.id} href={link} className="flex gap-2.5 border-b border-hair px-3.5 py-2.5 last:border-b-0">
                  {inner}
                </Link>
              ) : (
                <div key={n.id} className="flex gap-2.5 border-b border-hair px-3.5 py-2.5 last:border-b-0">
                  {inner}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
