import Link from "next/link";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { bookings, nightApplications, venueNights } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Display, Label, Logo, Segments, SEG, Empty } from "@/components/ui";
import { LangToggle } from "@/components/ui/client";
import { RoleSwitch } from "@/components/admin/role-switch";
import { getT } from "@/lib/i18n/server";
import { addDays, businessNight, fmtNight, hm, nightTime } from "@/lib/time";
import { baht, sub, add } from "@/lib/money";
import { withAuth } from "@/server/auth";
import { cn } from "@/lib/cn";
import { myVenues, scopeAll } from "./_lib/scope";
import { doorGuests, kindOf, shortlistStates, slotsUsedMap, venueNightsBetween } from "./_lib/data";

export const metadata = { title: "Tonight" };

const nowMs = () => Date.now();

/** P1 · PIC tonight — assigned venue nights with arrived / total, plus what's coming up. */
export default async function PicTonight() {
  const { t, lang } = await getT("th");
  const tonight = businessNight();
  const data = await withAuth(async (tx, u) => {
    const all = await scopeAll(u);
    const vs = await myVenues(tx, u, all);
    const vIds = vs.map((v) => v.id);
    const nights = await venueNightsBetween(tx, vIds, tonight, addDays(tonight, 7));
    const tonightNights = nights.filter((n) => n.night === tonight);
    const guests = await doorGuests(tx, tonightNights.map((n) => n.id));
    const used = await slotsUsedMap(tx, nights.map((n) => n.id));
    const upcoming = nights.filter((n) => n.night > tonight);
    const sl = await shortlistStates(tx, upcoming.map((n) => n.id));
    const [q] = vIds.length
      ? await tx
          .select({ c: sql<number>`count(*)::int` })
          .from(bookings)
          .where(and(eq(bookings.status, "requested"), gte(bookings.night, tonight), inArray(bookings.venueId, vIds)))
      : [{ c: 0 }];
    const [apps] = vIds.length
      ? await tx
          .select({ c: sql<number>`count(*)::int` })
          .from(nightApplications)
          .innerJoin(venueNights, eq(venueNights.id, nightApplications.venueNightId))
          .where(and(eq(nightApplications.status, "pending"), gte(venueNights.night, tonight), inArray(venueNights.venueId, vIds)))
      : [{ c: 0 }];
    return { u, all, vs, tonightNights, guests, used, upcoming, sl, confirmCount: q?.c ?? 0, appCount: apps?.c ?? 0 };
  });
  const { u, vs, guests, used, sl } = data;
  const vBy = new Map(vs.map((v) => [v.id, v]));
  const now = nowMs();

  const cards = data.tonightNights
    .map((n) => {
      const v = vBy.get(n.venueId)!;
      const g = guests.filter((x) => x.venueNightId === n.id);
      const checkIn = hm(n.checkIn ?? v.defaultCheckIn);
      const checkOut = hm(n.checkOut ?? v.defaultCheckOut);
      const started = now >= nightTime(n.night, checkIn).getTime() - 60 * 60_000;
      const arrived = g.filter((x) => x.status === "attended").length;
      const ff = g.filter((x) => kindOf(x.lists) === "F&F").length;
      const margin = g
        .filter((x) => ["confirmed", "attended", "disputed"].includes(x.status))
        .reduce((s, x) => add(s, sub(x.venuePrice ?? 0, x.netPay ?? 0)), "0");
      const segs = g.map((x) =>
        x.status === "attended" ? SEG.ok : x.status === "disputed" ? SEG.warn : x.status === "no_show" || x.status === "no_entry" ? SEG.brand : SEG.empty,
      );
      return { n, v, g, checkIn, checkOut, started, arrived, ff, margin, segs, slots: n.openSlots, usedPax: used.get(n.id)?.used ?? 0 };
    })
    .filter((c) => c.g.length > 0 || (c.slots ?? 0) > 0);
  const firstActive = cards.find((c) => c.started) ?? cards[0];
  const confirmedTotal = cards.reduce((s, c) => s + c.g.length, 0);

  const shortlistLine = (id: string, slots: number | null) => {
    const s = sl.get(id);
    if (slots === null) return { txt: t("ร้านยังไม่ตั้งช่องว่าง", "Venue hasn't set slots"), cls: "text-warn-ink" };
    if (!s || (s.status === "draft" && s.items === 0)) return { txt: t(`ยังไม่เริ่ม · ${slots} ช่อง`, `Not started · ${slots} slots`), cls: "" };
    if (s.status === "draft") return { txt: t(`ร่าง · ${s.items} คน`, `Draft · ${s.items}`), cls: "text-brand" };
    if (s.status === "published") return { txt: t(`เผยแพร่แล้ว · ร้านเลือก ${s.picked}/${s.items}`, `Published · picked ${s.picked}/${s.items}`), cls: "" };
    return { txt: t(`ร้านยืนยันแล้ว · ${s.picked} คน`, `Venue confirmed · ${s.picked}`), cls: "text-ok-ink" };
  };

  return (
    <Page>
      {/* phone header */}
      <div className="flex items-center justify-between lg:hidden">
        <Logo width={72} />
        <div className="flex items-center gap-1.5">
          {u.role === "founder" && u.alsoPic && (
            <div className="w-[150px]">
              <RoleSwitch current="pic" compact />
            </div>
          )}
          <LangToggle />
        </div>
      </div>

      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div>
          <Label>
            <span className="lg:hidden">{t(`สวัสดี ${u.name} · `, `Hi ${u.name} · `)}</span>
            {fmtNight(tonight, lang)}
            <span className="hidden lg:inline">
              {" · "}
              {t(`${cards.length} ร้าน · ${confirmedTotal} คนยืนยันแล้ว · ล็อก 04:00`, `${cards.length} venues · ${confirmedTotal} confirmed · locks 04:00`)}
            </span>
          </Label>
          <Display as="h1" className="text-[52px] lg:text-[64px]">
            TONIGHT
          </Display>
          <div className="text-[13px] text-muted lg:hidden">
            {t(`${cards.length} ร้านคืนนี้ · ${confirmedTotal} คนยืนยันแล้ว`, `${cards.length} venues tonight · ${confirmedTotal} confirmed`)}
          </div>
        </div>
        {data.confirmCount > 0 && (
          <Link href="/pic/confirm" className="flex items-center justify-between gap-6 bg-brand p-3.5 text-white lg:px-[18px]">
            <div className="flex flex-col gap-0.5">
              <span className="display text-[22px] lg:text-[24px]">{t(`${data.confirmCount} PICKS รอคุณยืนยัน`, `${data.confirmCount} PICKS TO CONFIRM`)}</span>
              <span className="text-[12px]">{t("ติดต่อ KOL แล้วกดยืนยันหรือไม่ว่าง", "Contact the KOL, then confirm or mark unavailable")}</span>
            </div>
            <span className="display text-[28px]">→</span>
          </Link>
        )}
      </div>

      {data.appCount > 0 && (
        <Link href="/pic/applications" className="flex items-center justify-between border-[1.5px] border-ink bg-white px-3.5 py-2.5">
          <span className="text-[14px] font-semibold">
            {t(`KOL สมัครคืนที่ร้านเปิด ${data.appCount} คน · รออนุมัติ`, `${data.appCount} KOL applications waiting`)}
          </span>
          <span className="font-mono text-[12px] font-semibold text-brand">{t("เปิด →", "OPEN →")}</span>
        </Link>
      )}

      {cards.length === 0 ? (
        <Empty title={t("คืนนี้ไม่มีร้านของคุณ", "No venue nights tonight")}>
          {t("ร้านที่คุณดูแลยังไม่เปิดช่องคืนนี้ หรือยังไม่มีคนยืนยัน", "None of your venues has slots or confirmed guests tonight.")}
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3 lg:gap-4">
          {cards.map((c) => {
            const hot = c === firstActive;
            return (
              <div key={c.n.id} className="flex flex-col border border-line bg-white">
                <div className="flex flex-col gap-2.5 p-3.5 lg:gap-3 lg:p-[18px]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="display truncate text-[30px] lg:text-[36px]">{c.v.name}</span>
                      <span className="text-[12px] text-muted lg:text-[13px]">
                        {[c.v.area, `${c.checkIn} – ${c.checkOut}`].filter(Boolean).join(" · ")}
                        {!c.started && t(" · ยังไม่เริ่ม", " · not started")}
                      </span>
                    </div>
                    <div className="text-right">
                      <Label size={10}>{t("มาแล้ว", "ARRIVED")}</Label>
                      <div className="display text-[30px] lg:text-[40px]">
                        {c.arrived}/{c.g.length}
                      </div>
                    </div>
                  </div>
                  <Segments colors={c.segs.length ? c.segs : [SEG.empty]} height={8} gap={4} />
                  <div className="flex justify-between gap-2 font-mono text-[11px] font-medium text-muted lg:text-[12px]">
                    <span>
                      {c.slots ?? "—"} SLOTS · {c.g.length} CONFIRMED{c.ff ? ` (${c.ff} F&F)` : ""}
                    </span>
                    <span>MARGIN {baht(c.margin)}</span>
                  </div>
                </div>
                <Link
                  href={`/pic/check-in/${c.n.id}`}
                  className={cn(
                    "display mt-auto flex h-[50px] items-center justify-center border-t border-line text-[18px] lg:h-[54px] lg:text-[20px]",
                    hot ? "bg-brand text-white" : "bg-white text-ink hover:bg-paper",
                  )}
                >
                  OPEN CHECK-IN →
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* coming up: shortlists of my venues */}
      <div className="border border-line bg-white">
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-3.5 py-3 lg:px-[18px] lg:py-3.5">
          <span className="display text-[20px] lg:text-[24px]">{t("SHORTLISTS ของคุณ", "YOUR SHORTLISTS")}</span>
          <Link href="/pic/shortlists" className="font-mono text-[11px] font-semibold text-brand lg:text-[12px]">
            {t("เปิดตัวสร้าง SHORTLIST →", "OPEN SHORTLIST BUILDER →")}
          </Link>
        </div>
        {data.upcoming.length === 0 ? (
          <div className="px-3.5 py-3 text-[13px] text-muted lg:px-[18px]">{t("ยังไม่มีคืนที่ร้านเปิดใน 7 วันข้างหน้า", "No open nights in the next 7 days")}</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-4">
            {data.upcoming.slice(0, 8).map((n) => {
              const s = shortlistLine(n.id, n.openSlots);
              return (
                <Link
                  key={n.id}
                  href={`/pic/shortlists/${n.id}`}
                  className="border-b border-hair px-3.5 py-3 hover:bg-paper lg:border-r lg:px-[18px] lg:py-3.5 lg:[&:nth-child(4n)]:border-r-0"
                >
                  <Label size={10}>
                    {fmtNight(n.night, lang, { dow: true }).replace(/ \S+$/, "")} · {vBy.get(n.venueId)?.name}
                  </Label>
                  <div className={cn("text-[15px] font-semibold", s.cls)}>{s.txt}</div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* phone shortcuts to the screens that aren't in the tab bar */}
      <div className="grid grid-cols-3 gap-px border border-line bg-line lg:hidden">
        {[
          { href: "/pic/applications", en: "APPLY", th: t("ใบสมัคร", "applications"), n: data.appCount },
          { href: "/pic/shortlists", en: "SHORTLISTS", th: t("สร้างลิสต์", "builder") },
          { href: "/pic/incidents", en: "INCIDENTS", th: t("เหตุการณ์", "notes") },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex flex-col items-center gap-0.5 bg-white py-3">
            <span className="display text-[16px]">
              {l.en}
              {l.n ? <span className="text-brand"> {l.n}</span> : null}
            </span>
            <span className="text-[11px] text-muted">{l.th}</span>
          </Link>
        ))}
      </div>
    </Page>
  );
}
