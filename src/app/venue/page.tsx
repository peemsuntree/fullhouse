import Link from "next/link";
import { Logo, buttonClass } from "@/components/ui";
import { Page } from "@/components/shell/app-shell";
import { SlotStepper } from "@/components/venue/slot-stepper";
import { describeNight, rangeLabel, toneText } from "@/components/venue/helpers";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import { baht, num, sub } from "@/lib/money";
import { addDays, businessNight, dowLabel, dow, fmtNight, hm } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { weekBudget } from "@/server/domain/shortlists";
import { ACTIVE, UNSPENT, nightInfos, personCards, requireVenueManager, venueInfo } from "./_lib/data";

export const metadata = { title: "Home" };

/** V1 — Venue home: tonight, budget, shortlist ready, open slots for the next 7 nights. */
export default async function VenueHome() {
  const u = await requireVenueManager();
  const { t, lang } = await getT("en");
  const tonight = businessNight();
  const end = addDays(tonight, 7);

  const data = await withAuth(async (tx) => {
    const venue = await venueInfo(tx, u.venueId);
    const ni = await nightInfos(tx, u.venueId, tonight, end);
    const budget = await weekBudget(tx, u.venueId, tonight);
    const tonightBk = ni.bookings.filter((b) => b.night === tonight && (ACTIVE as readonly string[]).includes(b.status));
    const cards = await personCards(
      tx,
      tonightBk.map((b) => b.personId),
    );
    let kol = 0,
      ff = 0;
    for (const b of tonightBk) {
      if (cards.get(b.personId)?.kind === "F&F") ff += b.pax;
      else kol += b.pax;
    }
    return { venue, ni, budget, kol, ff };
  });

  const { venue, ni, budget } = data;
  const tn = ni.infos.get(tonight)!;
  const tnRow = ni.rowBy.get(tonight);
  const tnView = describeNight(tn, tonight, t);
  const tnOpen = tn.openSlots ?? 0;
  const checkIn = hm(tnRow?.checkIn ?? venue?.defaultCheckIn);
  const checkOut = hm(tnRow?.checkOut ?? venue?.defaultCheckOut);

  // next shortlist waiting for picks
  const ready = [...ni.infos.values()].find((n) => n.shortlist?.status === "published");

  const nights = [...ni.infos.values()].filter((n) => n.night > tonight);

  const pct = budget.budget ? Math.min(100, (num(budget.booked) / num(budget.budget)) * 100) : 0;
  const over = budget.left !== null && num(budget.left) < 0;

  const tonightCard = (
    <div className="flex flex-col gap-3 bg-brand p-4 text-white lg:gap-3.5 lg:p-5">
      <span className="font-mono text-[11px] font-medium tracking-[.08em]">
        {t("คืนนี้", "TONIGHT")} · {fmtNight(tonight, lang).toUpperCase()}
      </span>
      {tnView.kind === "closed" ? (
        <div className="flex items-end justify-between gap-3">
          <span className="display text-[64px] leading-[0.9] lg:text-[88px]">{t("ปิด", "CLOSED")}</span>
          <span className="text-right text-[13px] lg:text-[14px]">{t("ไม่มีแขกคืนนี้", "No Full House guests tonight")}</span>
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <span className="display text-[64px] leading-[0.9] lg:text-[88px]">
              {tn.used}/{tnOpen}
            </span>
            <span className="text-right text-[13px] leading-snug lg:text-[14px]">
              {t("จองแล้ว", "booked")} · {data.kol} KOL, {data.ff} F&amp;F
              <br />
              {t("เช็กอินภายใน", "check-in by")} {checkIn} · {t("ถึง", "until")} {checkOut}
            </span>
          </div>
          {tnOpen > 0 && (
            <div className="flex gap-[3px] lg:gap-1">
              {Array.from({ length: Math.max(tnOpen, tn.used) }, (_, i) => (
                <div key={i} className={cn("h-1.5 flex-1 lg:h-2", i < tn.used ? "bg-white" : "bg-white/30")} />
              ))}
            </div>
          )}
        </>
      )}
      <Link href="/venue/check-in" className="display flex h-12 items-center justify-center bg-white text-[18px] tracking-[.04em] text-brand lg:h-[52px] lg:text-[20px]">
        {t("เปิดรายชื่อแขกคืนนี้ →", "OPEN TONIGHT'S GUEST LIST →")}
      </Link>
    </div>
  );

  const budgetCard = (
    <div className="flex flex-col gap-2 border border-line bg-white p-3.5 lg:gap-2.5 lg:p-[18px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="label">
          {t("งบ · สัปดาห์", "BUDGET · WEEK")} {rangeLabel(budget.week.start, budget.week.end, lang).toUpperCase()}
        </span>
        <span className="font-mono text-[12px] font-semibold lg:text-[13px]">
          {budget.budget ? `${baht(budget.booked)} / ${baht(budget.budget)}` : baht(budget.booked)}
        </span>
      </div>
      {budget.budget ? (
        <>
          <div className="h-2 bg-hair lg:h-2.5">
            <div className={cn("h-full", over ? "bg-brand" : "bg-ink")} style={{ width: `${pct}%` }} />
          </div>
          <span className={cn("text-[12px] lg:text-[13px]", over ? "font-semibold text-warn-ink" : "text-muted")}>
            {over
              ? `${t("เกินงบสัปดาห์นี้", "Over this week's budget by")} ${baht(sub(budget.booked, budget.budget))}`
              : `${baht(budget.left)} ${t("เหลือ", "left")}`}{" "}
            · {t(...(UNSPENT[venue?.unspentPolicy ?? "refund"] ?? UNSPENT.refund))}
          </span>
        </>
      ) : (
        <span className="text-[12px] text-muted lg:text-[13px]">{t("ไม่ได้ตั้งงบรายสัปดาห์ — ยอดที่จองสัปดาห์นี้", "No weekly budget set — booked this week")}</span>
      )}
    </div>
  );

  const readyCard = ready ? (
    <Link href={`/venue/nights/${ready.night}`} className="flex items-center justify-between gap-3 border border-line bg-white p-3.5 lg:p-[18px]">
      <div className="flex flex-col gap-0.5">
        <span className="label">{t("ชอร์ตลิสต์พร้อมแล้ว", "SHORTLIST READY")}</span>
        <span className="display text-[24px] lg:text-[26px]">
          {dowLabel(dow(ready.night), lang)} {Number(ready.night.slice(8))} · {ready.shortlist?.people} {t("คน", "PEOPLE")}
        </span>
      </div>
      <span className={buttonClass("ink", { size: "sm" })}>{t("เปิด →", "Open →")}</span>
    </Link>
  ) : null;

  const views = nights.map((n) => ({ n, v: describeNight(n, tonight, t) }));

  return (
    <Page>
      <div className="flex items-center justify-between lg:hidden">
        <Logo width={92} />
        <span className="border border-edge bg-white px-2.5 py-[7px] font-mono text-[11px] font-medium uppercase">{venue?.name}</span>
      </div>
      <div className="grid gap-3.5 lg:grid-cols-[420px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-3.5 lg:gap-4">
          {tonightCard}
          {budgetCard}
          {readyCard}
        </div>

        {/* phone: open slots list */}
        <div className="flex flex-col gap-3.5 lg:hidden">
          <div className="flex items-baseline justify-between">
            <span className="display text-[24px]">{t("ที่ว่าง", "OPEN SLOTS")}</span>
            <span className="text-[12px] text-muted">{t("ตั้งภายใน 20:00 ทุกวัน", "Set by 20:00 each day")}</span>
          </div>
          <div className="flex flex-col border border-line bg-white">
            {views.map(({ n, v }) => (
              <div key={n.night} className="flex items-center gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
                <NightLink n={n.night} has={!!n.shortlist} className="flex w-[52px] flex-none flex-col">
                  <span className="font-mono text-[10px] font-medium text-muted">{dowLabel(dow(n.night), lang).toUpperCase()}</span>
                  <span className="display text-[24px]">{Number(n.night.slice(8))}</span>
                </NightLink>
                <NightLink n={n.night} has={!!n.shortlist} className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cn("text-[14px] font-semibold", toneText[v.tone])}>{v.state}</span>
                  {v.sub && <span className="text-[12px] text-muted">{v.sub}</span>}
                </NightLink>
                {v.kind === "closed" ? (
                  <span className="font-mono text-[11px] font-medium text-faint">{t("ปิด", "CLOSED")}</span>
                ) : (
                  <SlotStepper night={n.night} value={n.openSlots ?? 0} min={n.confirmed} disabled={n.shortlist?.venueConfirmed} />
                )}
              </div>
            ))}
          </div>
          <Link href="/venue/slots" className="font-mono text-[11px] font-semibold text-brand">
            {t("ปฏิทินทั้งเดือน →", "WHOLE MONTH · WEEKLY PATTERN →")}
          </Link>
        </div>

        {/* desktop: next 7 nights table */}
        <div className="hidden border border-line bg-white lg:block">
          <div className="flex items-baseline justify-between border-b border-line px-[18px] py-4">
            <span className="display text-[28px]">{t("ที่ว่าง · 7 คืนถัดไป", "OPEN SLOTS · NEXT 7 NIGHTS")}</span>
            <span className="text-[13px] text-muted">{t("ตั้งภายใน 20:00 ทุกวัน · นับทั้ง KOL และ F&F", "Set by 20:00 each day · KOLs and F&F both count")}</span>
          </div>
          <div className="grid grid-cols-[120px_minmax(0,1fr)_minmax(0,1.4fr)_170px] gap-4 border-b border-line px-[18px] py-2.5 font-mono text-[10.5px] font-medium text-muted">
            <span>{t("คืน", "NIGHT")}</span>
            <span>{t("สถานะ", "STATUS")}</span>
            <span>{t("รายละเอียด", "DETAIL")}</span>
            <span className="text-right">{t("ที่ว่าง", "OPEN SLOTS")}</span>
          </div>
          {views.map(({ n, v }) => (
            <div key={n.night} className="grid grid-cols-[120px_minmax(0,1fr)_minmax(0,1.4fr)_170px] items-center gap-4 border-b border-hair px-[18px] py-3 last:border-b-0">
              <NightLink n={n.night} has={!!n.shortlist} className="flex items-baseline gap-2">
                <span className="font-mono text-[11px] font-medium text-muted">{dowLabel(dow(n.night), lang).toUpperCase()}</span>
                <span className="display text-[28px]">{fmtNight(n.night, lang, { dow: false })}</span>
              </NightLink>
              <span className={cn("text-[14px] font-semibold", toneText[v.tone])}>{v.state}</span>
              <span className="text-[13px] text-muted">
                {v.sub}
                {n.shortlist?.status === "published" && (
                  <Link href={`/venue/nights/${n.night}`} className="ml-2 font-mono text-[11px] font-semibold text-brand">
                    {t("เปิด →", "OPEN →")}
                  </Link>
                )}
              </span>
              <div className="flex justify-end">
                {v.kind === "closed" ? (
                  <span className="font-mono text-[11px] font-medium text-faint">{t("ปิด", "CLOSED")}</span>
                ) : (
                  <SlotStepper night={n.night} value={n.openSlots ?? 0} min={n.confirmed} disabled={n.shortlist?.venueConfirmed} size="lg" />
                )}
              </div>
            </div>
          ))}
          <div className="px-[18px] py-3">
            <Link href="/venue/slots" className="font-mono text-[11px] font-semibold text-brand">
              {t("ปฏิทินทั้งเดือน · รูปแบบรายสัปดาห์ →", "WHOLE MONTH · WEEKLY PATTERN →")}
            </Link>
          </div>
        </div>
      </div>
    </Page>
  );
}

function NightLink({ n, has, className, children }: { n: string; has: boolean; className?: string; children: React.ReactNode }) {
  return has ? (
    <Link href={`/venue/nights/${n}`} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}
