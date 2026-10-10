import Link from "next/link";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { bookings, payments, payoutLines, payouts, venues } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { getT } from "@/lib/i18n/server";
import { addDays, bkkToday, businessNight, fmtNight, monthLabel, monthOf } from "@/lib/time";
import { add, baht, num } from "@/lib/money";
import { kolWht } from "@/lib/tax";
import { Pill, SectionTitle } from "@/components/kol/ui";
import { blockReasonText, missingText } from "../../_lib/data";

export const metadata = { title: "Earnings" };

type Tone = "ok" | "warn" | "brand" | "muted";

/** K5 · Earnings — paid after each night: gross / WHT 3% / net per payout. */
export default async function EarningsPage() {
  const u = await requireUser({ roles: ["kol"] });
  const { t, lang } = await getT("th");
  const today = bkkToday();
  const month = monthOf(businessNight());
  const pid = u.personId;
  const d = await withAuth(async (tx) => {
    if (!pid) return null;
    const pays = await tx
      .select({
        id: payouts.id,
        night: payouts.night,
        kind: payouts.kind,
        gross: payouts.gross,
        wht: payouts.wht,
        net: payouts.net,
        payBy: payouts.payBy,
        status: payouts.status,
        blockReason: payouts.blockReason,
      })
      .from(payouts)
      .where(eq(payouts.personId, pid))
      .orderBy(desc(payouts.night), desc(payouts.createdAt))
      .limit(60);
    const ids = pays.map((p) => p.id);
    const lines = ids.length
      ? await tx
          .select({ payoutId: payoutLines.payoutId, bookingId: payoutLines.bookingId, venue: venues.name })
          .from(payoutLines)
          .innerJoin(bookings, eq(bookings.id, payoutLines.bookingId))
          .innerJoin(venues, eq(venues.id, bookings.venueId))
          .where(inArray(payoutLines.payoutId, ids))
      : [];
    const paid = ids.length
      ? await tx
          .select({ payoutId: payments.payoutId, paidAt: payments.paidAt, amount: payments.amount })
          .from(payments)
          .where(inArray(payments.payoutId, ids))
      : [];
    const recent = await tx
      .select({ id: bookings.id, night: bookings.night, status: bookings.status, netPay: bookings.netPay, venue: venues.name })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(and(eq(bookings.personId, pid), inArray(bookings.status, ["attended", "disputed", "confirmed"]), gte(bookings.night, addDays(today, -60))))
      .orderBy(desc(bookings.night));
    const ready = (await tx.execute(sql`select missing from payee_readiness where person_id = ${pid}`)) as unknown as { missing: string[] | null }[];
    return { pays, lines, paid, recent, missing: ready[0]?.missing ?? [] };
  });
  if (!d) return <div className="p-4 text-[14px]">{t("บัญชีนี้ยังไม่ได้เชื่อมกับโปรไฟล์", "This account isn't linked to a profile yet")}</div>;

  // This month: attended nights' pay, after 3% WHT.
  const monthRows = d.recent.filter((b) => b.status === "attended" && b.night >= month.start && b.night <= month.end && b.netPay);
  const monthGross = add(...monthRows.map((b) => b.netPay));
  const monthTax = kolWht(monthGross);
  const nightsThisMonth = new Set(monthRows.map((b) => b.night)).size;

  const inPayout = new Set(d.lines.map((l) => l.bookingId));
  const waiting = d.recent.filter((b) => !inPayout.has(b.id) && b.netPay && (b.status === "attended" || b.status === "disputed" || (b.status === "confirmed" && b.night <= businessNight())));
  const [, m] = month.start.split("-").map(Number);
  const y = Number(month.start.slice(0, 4));

  const status = (p: (typeof d.pays)[number]): { l: string; tone: Tone; note?: string | null } => {
    if (num(p.net) < 0 && p.status !== "paid")
      return {
        l: t("หักรอบถัดไป", "Off next payout"),
        tone: "muted",
        note: t("ปรับยอดหลังแก้สถานะคืนนั้น · หักจากการโอนครั้งถัดไป", "Adjusted after a status change · comes off your next payout"),
      };
    const paidAt = d.paid.filter((x) => x.payoutId === p.id).map((x) => x.paidAt).sort().pop();
    switch (p.status) {
      case "paid":
        return { l: t("โอนแล้ว", "Paid"), tone: "ok", note: paidAt ? t(`โอน ${fmtNight(paidAt, "th", { dow: false })}`, `Paid ${fmtNight(paidAt, "en", { dow: false })}`) : null };
      case "part_paid":
        return { l: t("โอนบางส่วน", "Part paid"), tone: "warn" };
      case "due":
        return {
          l: p.payBy <= today ? t("รอโอนวันนี้", "Due today") : t(`ครบกำหนด ${fmtNight(p.payBy, "th", { dow: false })}`, `Due ${fmtNight(p.payBy, "en", { dow: false })}`),
          tone: "warn",
          note: t(`ล็อกคืนแล้ว · ครบกำหนดโอน ${fmtNight(p.payBy, "th")}`, `Night locked · due ${fmtNight(p.payBy, "en")}`),
        };
      case "blocked": {
        const th = blockReasonText(p.blockReason, "th") ?? (d.missing.length ? missingText(d.missing, "th") : null);
        const en = blockReasonText(p.blockReason, "en") ?? (d.missing.length ? missingText(d.missing, "en") : null);
        return {
          l: t("ติดอยู่", "Blocked"),
          tone: "brand",
          note: th ? t(`โอนไม่ได้ · ขาด ${th}`, `Can't pay yet · missing ${en}`) : t(`โอนไม่ได้ · ${p.blockReason ?? ""}`, `Can't pay yet · ${p.blockReason ?? ""}`),
        };
      }
      case "on_hold":
        return { l: t("พักไว้", "On hold"), tone: "muted", note: t("Full House พักการโอนไว้ · ติดต่อ PIC ของคุณ", "Full House has put this on hold · contact your PIC") };
      default:
        return { l: t("รอล็อกคืน", "Night not locked"), tone: "warn", note: t("ล็อกคืน 04:00 · แล้วจึงครบกำหนดโอน", "Locks at 04:00 · then it's due") };
    }
  };

  return (
    <div className="flex flex-col gap-3.5 px-4 pt-4">
      <div className="flex items-end justify-between">
        <div className="display text-[48px] leading-none">{t("รายได้", "EARNINGS")}</div>
        <Link href="/kol/certificates" className="pb-1 font-mono text-[11px] font-semibold text-brand">
          50 ทวิ →
        </Link>
      </div>
      <div className="flex flex-col gap-1.5 bg-brand p-4 text-white">
        <span className="font-mono text-[10px] font-medium">
          {monthLabel(m, lang)} {y} · {t("รับสุทธิ", "NET")}
        </span>
        <span className="display text-[56px] leading-[0.95]">{baht(monthTax.net)}</span>
        <span className="text-[12px]">
          {t(`จาก ${nightsThisMonth} คืน · หัก ณ ที่จ่าย 3% แล้ว ${baht(monthTax.wht, { decimals: true })}`, `From ${nightsThisMonth} night${nightsThisMonth === 1 ? "" : "s"} · 3% WHT ${baht(monthTax.wht, { decimals: true })} deducted`)}
        </span>
      </div>

      {d.missing.length > 0 && (
        <Link href="/kol/profile" className="flex items-center justify-between gap-3 bg-brand-soft px-3.5 py-3 text-brand">
          <span className="text-[13px] font-semibold">
            {t(`ยังโอนเงินให้ไม่ได้ · ขาด ${missingText(d.missing, "th")}`, `We can't pay you yet · missing ${missingText(d.missing, "en")}`)}
          </span>
          <span className="shrink-0 font-mono text-[12px] font-semibold">{t("แก้ →", "FIX →")}</span>
        </Link>
      )}

      {waiting.length > 0 && (
        <>
          <SectionTitle size={20}>{t("งานที่รอเข้ารอบโอน", "NIGHTS NOT PAID OUT YET")}</SectionTitle>
          <div className="border border-line bg-white">
            {waiting.map((b) => (
              <Link key={b.id} href={`/kol/bookings/${b.id}`} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold">{b.venue}</span>
                  <span className="font-mono text-[11px] font-medium text-muted">
                    {fmtNight(b.night, lang)} · {b.status === "disputed" ? t("กำลังตรวจสอบ", "under review") : t("รอล็อกคืน", "waiting for lock")}
                  </span>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-[13px] font-semibold">{baht(b.netPay)}</div>
                  <div className="text-[10px] text-muted">{t("ก่อนหัก 3%", "before 3%")}</div>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      <SectionTitle size={20}>{t("การโอนแต่ละคืน", "PAYOUTS BY NIGHT")}</SectionTitle>
      {d.pays.length === 0 && (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">
          {t("ยังไม่มีรายการโอน · จ่ายหลังจบแต่ละคืน เมื่อคืนล็อกแล้ว", "No payouts yet · you're paid after each night once it locks")}
        </div>
      )}
      {d.pays.map((p) => {
        const s = status(p);
        const venuesHere = [...new Set(d.lines.filter((l) => l.payoutId === p.id).map((l) => l.venue))];
        const n = d.lines.filter((l) => l.payoutId === p.id).length;
        return (
          <div key={p.id} className="flex flex-col gap-2 border border-line bg-white p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-[15px] font-semibold">
                  {venuesHere.join(", ") || "Full House"}
                  {p.kind === "adjustment" ? t(" · ปรับยอด", " · adjustment") : ""}
                </span>
                <span className="font-mono text-[11px] font-medium text-muted">
                  {fmtNight(p.night, lang)} · {t(`${n || 1} งาน`, `${n || 1} job${n > 1 ? "s" : ""}`)}
                </span>
              </div>
              <Pill tone={s.tone}>{s.l}</Pill>
            </div>
            <div className="grid grid-cols-3 border-t border-hair pt-2 font-mono text-[12px] font-medium">
              <span className="flex flex-col gap-0.5">
                <span className="text-[10px] text-muted">{t("ก่อนหัก", "GROSS")}</span>
                {baht(p.gross)}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-[10px] text-muted">{t("หัก 3%", "WHT 3%")}</span>
                {baht(p.wht, { decimals: true })}
              </span>
              <span className="flex flex-col gap-0.5 font-semibold">
                <span className="text-[10px] font-medium text-muted">{t("รับจริง", "NET")}</span>
                {baht(p.net, { decimals: true })}
              </span>
            </div>
            {s.note && <span className={s.tone === "brand" ? "text-[12px] text-brand" : s.tone === "ok" ? "text-[12px] text-ok-ink" : "text-[12px] text-warn-ink"}>{s.note}</span>}
          </div>
        );
      })}
    </div>
  );
}
