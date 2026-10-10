import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { bookings, settings, users, venueNights, venues } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { nightTimes } from "@/server/domain/nights";
import { getT } from "@/lib/i18n/server";
import { businessNight, fmtNight } from "@/lib/time";
import { baht } from "@/lib/money";
import { OfferActions } from "@/components/kol/offer-actions";
import { BottomBar } from "@/components/kol/ui";
import { PageHeader } from "@/components/shell/page-header";
import { cn } from "@/lib/cn";

export const metadata = { title: "Night brief" };

/** K3 · Booking and night brief. */
export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser({ roles: ["kol"] });
  const { id } = await params;
  const { t, lang } = await getT("th");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await withAuth(async (tx) => {
    const [r] = await tx
      .select({
        id: bookings.id,
        night: bookings.night,
        status: bookings.status,
        statusReason: bookings.statusReason,
        netPay: bookings.netPay,
        pax: bookings.pax,
        picUserId: bookings.picUserId,
        late: bookings.late,
        venue: venues.name,
        address: venues.address,
        area: venues.area,
        mapsUrl: venues.mapsUrl,
        venueIg: venues.igHandle,
        defIn: venues.defaultCheckIn,
        defOut: venues.defaultCheckOut,
        checkIn: venueNights.checkIn,
        checkOut: venueNights.checkOut,
        dress: venueNights.dressCode,
        notes: venueNights.notes,
        tags: venueNights.tagHandles,
      })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
      .where(eq(bookings.id, id));
    if (!r) return null;
    const [pic] = r.picUserId ? await tx.select({ name: users.name, phone: users.phone }).from(users).where(eq(users.id, r.picUserId)) : [];
    const [s] = await tx.select({ phone: settings.supportPhone }).from(settings).where(eq(settings.id, 1));
    return { r, pic, support: s?.phone ?? null };
  });
  if (!d) notFound();
  const { r } = d;
  const tm = nightTimes(r, { defaultCheckIn: r.defIn, defaultCheckOut: r.defOut });
  const tonight = businessNight();
  const when = r.night === tonight ? t("คืนนี้", "TONIGHT") : r.night > tonight ? t("คืนที่จะถึง", "UPCOMING") : t("ผ่านไปแล้ว", "PAST");
  const statusLabel: Record<string, string> = {
    requested: t("รอคุณตอบรับ", "Waiting for you"),
    confirmed: t("ยืนยันแล้ว", "Confirmed"),
    attended: t("ไปแล้ว", "Attended"),
    no_show: t("ไม่ได้ไป", "No-show"),
    no_entry: t("ไม่ได้เข้าร้าน", "No entry"),
    declined: t("ไม่ว่าง", "Declined"),
    cancelled: t("ยกเลิกแล้ว", "Cancelled"),
    disputed: t("กำลังตรวจสอบ", "Under review"),
  };
  const phone = d.pic?.phone ?? d.support;
  const tel = phone ? phone.replace(/[^\d+]/g, "") : null;
  const tags = r.tags || [r.venueIg ? `@${r.venueIg.replace(/^@/, "")}` : null, "@fullhouse.agency"].filter(Boolean).join("  ");
  const brief = [
    { l: "DRESS CODE", v: r.dress || t("แต่งตัวไปเที่ยวกลางคืน · smart", "Smart night out") },
    { l: t("แท็กในโพสต์", "TAG IN YOUR POST"), v: tags },
    ...(r.pax > 1 ? [{ l: t("จำนวนคน", "PEOPLE"), v: t(`${r.pax} คน รวมคุณ`, `${r.pax} including you`) }] : []),
    ...(r.notes ? [{ l: t("หมายเหตุจากร้าน", "NOTE FROM THE VENUE"), v: r.notes }] : []),
    {
      l: t("ค่าตอบแทนคืนนี้", "YOUR PAY THIS NIGHT"),
      v: r.netPay ? t(`${baht(r.netPay)} ก่อนหัก 3% · โอนหลังล็อกคืน 04:00`, `${baht(r.netPay)} before 3% WHT · paid after the night locks at 04:00`) : "—",
    },
  ];
  const live = r.status === "requested" || r.status === "confirmed";
  return (
    <div className="pb-32">
      <div className="bg-brand px-4 pb-[18px] pt-4 text-white">
        <PageHeader
          kicker={
            <Link href="/kol" className="text-white">
              ← {when} · {fmtNight(r.night, lang)} · {statusLabel[r.status] ?? r.status}
            </Link>
          }
          title={<span className="break-words">{r.venue}</span>}
          sub={(r.address || r.area) && <span className="text-[14px] text-white">{r.address || r.area}</span>}
        />
      </div>
      {r.mapsUrl ? (
        <a href={r.mapsUrl} target="_blank" rel="noreferrer" className="stripes flex h-[150px] items-end justify-between px-4 py-2.5">
          <span className="font-mono text-[10px] font-medium text-faint">MAP · {r.area ?? ""}</span>
          <span className="font-mono text-[11px] font-semibold text-brand">{t("แตะเพื่อเปิดแผนที่ →", "TAP FOR MAP →")}</span>
        </a>
      ) : (
        <div className="stripes h-[150px]" />
      )}
      <div className="flex flex-col gap-3.5 p-4">
        {r.status === "requested" && (
          <div className="flex flex-col border-2 border-brand bg-white">
            <div className="px-3.5 py-3 text-[14px] font-semibold">{t("ร้านเลือกคุณ · รับงานนี้ไหม?", "The venue picked you · will you take it?")}</div>
            <OfferActions bookingId={r.id} />
          </div>
        )}
        {!live && (
          <div className={cn("px-3 py-2.5 text-[13px]", r.status === "attended" ? "bg-ok-soft text-ok-ink" : "bg-chip text-body2")}>
            {statusLabel[r.status] ?? r.status}
            {r.late ? t(" · สาย", " · late") : ""}
            {r.statusReason && r.status !== "declined" ? ` · ${r.statusReason}` : ""}
          </div>
        )}
        <div className="grid grid-cols-2 gap-px border border-line bg-line">
          <div className="flex flex-col gap-0.5 bg-white p-3">
            <span className="font-mono text-[10px] font-medium text-muted">{t("เช็คอินก่อน", "CHECK IN BY")}</span>
            <span className="display text-[36px] leading-none">{tm.checkIn}</span>
            <span className="text-[11px] text-warn-ink">{t("สายเกิน 15 นาที อาจถูกลดค่าตอบแทน", "More than 15 minutes late may reduce your pay")}</span>
          </div>
          <div className="flex flex-col gap-0.5 bg-white p-3">
            <span className="font-mono text-[10px] font-medium text-muted">{t("อยู่ถึง", "STAY UNTIL")}</span>
            <span className="display text-[36px] leading-none">{tm.checkOut}</span>
            <span className="text-[11px] text-muted">{t("หน้าร้านเช็คเอาท์ให้", "The door checks you out")}</span>
          </div>
        </div>
        {brief.map((b) => (
          <div key={b.l} className="flex flex-col gap-1 border border-line bg-white px-3.5 py-3">
            <span className="font-mono text-[10px] font-medium text-muted">{b.l}</span>
            <span className="text-[15px] font-semibold">{b.v}</span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 border border-line bg-white px-3.5 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-mono text-[10px] font-medium text-muted">{d.pic ? t("PIC คืนนี้", "PIC TONIGHT") : t("ติดต่อ FULL HOUSE", "CONTACT FULL HOUSE")}</span>
            <span className="truncate text-[15px] font-semibold">
              {d.pic?.name ?? "Full House"}
              {phone ? ` · ${phone}` : ""}
            </span>
          </div>
          {tel && (
            <div className="flex shrink-0 gap-1.5">
              <a href={`tel:${tel}`} className="flex h-10 items-center border border-edge px-3 text-[13px] font-semibold">
                {t("โทร", "Call")}
              </a>
              <a href={`https://line.me/R/ti/p/~${tel.replace(/^\+66/, "0")}`} target="_blank" rel="noreferrer" className="flex h-10 items-center border border-edge px-3 text-[13px] font-semibold">
                LINE
              </a>
            </div>
          )}
        </div>
      </div>
      <BottomBar>
        {r.mapsUrl ? (
          <a href={r.mapsUrl} target="_blank" rel="noreferrer" className="flex h-14 w-full items-center justify-center bg-brand text-[16px] font-bold text-white">
            {t("เปิดใน Maps", "Open in Maps")}
          </a>
        ) : (
          <Link href="/kol" className="flex h-14 w-full items-center justify-center bg-ink text-[16px] font-bold text-white">
            {t("กลับหน้าแรก", "Back home")}
          </Link>
        )}
      </BottomBar>
    </div>
  );
}
