import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Empty, Photo } from "@/components/ui";
import { ActionButton } from "@/components/ui/client";
import { NightChips, type Chip } from "@/components/venue/night-chips";
import { bookingBadge, type BookingStatus } from "@/components/venue/helpers";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import { baht, num } from "@/lib/money";
import { addDays, businessNight, dowLabel, dow, fmtNight } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { cancelRequest } from "@/server/actions/venue";
import { bookingsBetween, cardPhotos, isISODate, nightsBetween, personCards, requireVenueManager, shortlistsFor, slotStats, str } from "../_lib/data";

export const metadata = { title: "Requests" };

const ORDER: Record<string, number> = { confirmed: 0, attended: 1, requested: 2, disputed: 3, no_show: 4, no_entry: 5, declined: 6, cancelled: 7 };

/** V4 — Requests and bookings: each pick and its status; cancel a request that's still waiting. */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireVenueManager();
  const sp = await searchParams;
  const { t, lang } = await getT("en");
  const tonight = businessNight();
  const want = str(sp.night);
  const from = isISODate(want) && want < tonight ? want : tonight;
  const to = addDays(tonight, 45);

  const data = await withAuth(async (tx) => {
    const bks = await bookingsBetween(tx, u.venueId, from, to);
    const rows = await nightsBetween(tx, u.venueId, from, to);
    const sls = await shortlistsFor(
      tx,
      rows.map((r) => r.id),
    );
    const cards = await personCards(
      tx,
      bks.map((b) => b.personId),
    );
    return { bks, rows, sls, cards };
  });
  const nights = [...new Set(data.bks.map((b) => b.night))].sort();
  const sel =
    isISODate(want) && (nights.includes(want) || want >= tonight)
      ? want
      : (nights.find((n) => data.bks.some((b) => b.night === n && b.status === "requested")) ?? nights[0] ?? tonight);
  const rowBy = new Map(data.rows.map((r) => [r.night, r]));
  const slOpen = new Set(data.sls.filter((s) => s.status !== "draft").map((s) => data.rows.find((r) => r.id === s.venueNightId)?.night));

  const chips: Chip[] = (nights.includes(sel) ? nights : [...nights, sel].sort()).map((n) => {
    const st = slotStats(data.bks.filter((b) => b.night === n));
    const open = rowBy.get(n)?.openSlots ?? 0;
    return {
      href: `/venue/requests?night=${n}`,
      label: `${dowLabel(dow(n), lang)} ${Number(n.slice(8))}${st.used || open ? ` · ${st.used}/${open}` : ""}`,
      active: n === sel,
    };
  });

  const list = data.bks.filter((b) => b.night === sel).sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));
  const st = slotStats(list);
  const open = rowBy.get(sel)?.openSlots ?? 0;
  const canPickAgain = slOpen.has(sel) && sel >= tonight;

  const rows = list.map((b) => {
    const c = data.cards.get(b.personId);
    const badge = bookingBadge(b.status as BookingStatus, t);
    const typeLine = c?.kind === "F&F" ? "F&F" : [c?.type, c?.subtype].filter(Boolean).join(" · ");
    const price = b.venuePrice && num(b.venuePrice) > 0 ? baht(b.venuePrice) : t("ไม่มีค่าใช้จ่าย", "No charge");
    const sub =
      b.status === "declined"
        ? `${t("ไม่ว่างคืนนี้", "Not available this night")}${canPickAgain ? ` · ${t("ที่ว่างเปิดอีกครั้ง", "slot reopened")}` : ""}`
        : b.status === "cancelled"
          ? (b.statusReason ?? t("ยกเลิก", "Cancelled"))
          : [typeLine, price, b.pax > 1 ? `pax ${b.pax}` : null].filter(Boolean).join(" · ");
    const action =
      b.status === "requested" ? (
        <ActionButton
          action={cancelRequest.bind(null, b.id)}
          variant="outline"
          block
          className="h-10 text-[13px] lg:h-10"
          confirm={t(`ยกเลิกคำขอ ${c?.nickname ?? ""}?`, `Cancel the request for ${c?.nickname ?? "this KOL"}?`)}
        >
          {t("ยกเลิกคำขอ", "Cancel request")}
        </ActionButton>
      ) : b.status === "declined" && canPickAgain ? (
        <Link href={`/venue/nights/${sel}`} className="flex h-10 w-full items-center justify-center border-[1.5px] border-brand bg-white text-[13px] font-semibold text-brand">
          {t("เลือกใหม่จากชอร์ตลิสต์ →", "Pick again from shortlist →")}
        </Link>
      ) : null;
    return { b, c, badge, sub, action };
  });

  const confirmedN = list.filter((b) => ["confirmed", "attended", "disputed"].includes(b.status)).length;
  const waitingN = list.filter((b) => b.status === "requested").length;

  return (
    <Page>
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
        <div className="display text-[44px] leading-none lg:text-[56px]">{t("คำขอ", "REQUESTS")}</div>
        <NightChips chips={chips} tone="ink" />
      </div>

      <div className="flex items-center justify-between border border-line bg-white px-3.5 py-3 lg:px-[18px]">
        <div className="flex flex-col gap-0.5">
          <span className="font-mono text-[10px] font-medium text-muted">{fmtNight(sel, lang).toUpperCase()}</span>
          <span className="display text-[24px]">
            {confirmedN} {t("ยืนยัน", "CONFIRMED")} · {waitingN} {t("รอ", "WAITING")}
          </span>
        </div>
        <span className="font-mono text-[13px] font-semibold">
          {st.used}/{open}
        </span>
      </div>

      {rows.length === 0 ? (
        <Empty title={t("ยังไม่มีคำขอ", "No requests yet")}>
          {t("เลือก KOL จากชอร์ตลิสต์แล้วกดส่งตัวเลือก", "Pick KOLs on your shortlist and send picks.")}{" "}
          {slOpen.has(sel) && (
            <Link href={`/venue/nights/${sel}`} className="font-semibold text-brand">
              {t("เปิดชอร์ตลิสต์ →", "Open the shortlist →")}
            </Link>
          )}
        </Empty>
      ) : (
        <>
          {/* phone */}
          <div className="flex flex-col gap-2 lg:hidden">
            {rows.map(({ b, c, badge, sub, action }) => (
              <div key={b.id} className="flex flex-col gap-2.5 border border-line bg-white px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <Photo src={cardPhotos(c, 1)[0]} className="h-12 w-12 flex-none" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="display text-[22px] leading-none">{c?.nickname ?? "—"}</span>
                    <span className="text-[12px] text-muted">{sub}</span>
                    {c?.ig_handle && <span className="font-mono text-[11px] font-medium text-muted">@{c.ig_handle}</span>}
                  </div>
                  <span className={cn("flex-none px-2 py-1 font-mono text-[11px] font-semibold", badge.cls)}>{badge.label}</span>
                </div>
                {action && <div className="flex flex-col gap-1">{action}</div>}
              </div>
            ))}
          </div>
          {/* desktop */}
          <div className="hidden border border-line bg-white lg:block">
            <div className="grid grid-cols-[60px_minmax(0,1fr)_minmax(0,1.6fr)_160px_240px] gap-4 border-b border-line px-[18px] py-2.5 font-mono text-[10.5px] font-medium text-muted">
              <span />
              <span>KOL</span>
              <span>{t("รายละเอียด", "DETAIL")}</span>
              <span>{t("สถานะ", "STATUS")}</span>
              <span />
            </div>
            {rows.map(({ b, c, badge, sub, action }) => (
              <div key={b.id} className="grid grid-cols-[60px_minmax(0,1fr)_minmax(0,1.6fr)_160px_240px] items-center gap-4 border-b border-hair px-[18px] py-3 last:border-b-0">
                <Photo src={cardPhotos(c, 1)[0]} className="h-12 w-12" />
                <div className="flex min-w-0 flex-col">
                  <span className="display text-[24px]">{c?.nickname ?? "—"}</span>
                  {c?.ig_handle && <span className="font-mono text-[11px] font-medium text-muted">@{c.ig_handle}</span>}
                </div>
                <span className="text-[14px] text-muted">{sub}</span>
                <span className={cn("justify-self-start px-[9px] py-[5px] font-mono text-[11px] font-semibold", badge.cls)}>{badge.label}</span>
                <div className="flex flex-col gap-1">{action}</div>
              </div>
            ))}
          </div>
        </>
      )}
      <span className="text-[13px] text-muted">
        {t(
          "ตัวเลือกที่ส่งไปจะรอ PIC ยืนยันกับ KOL ถ้า KOL ปฏิเสธ ที่ว่างจะเปิดอีกครั้ง — เลือกใหม่จากชอร์ตลิสต์เดิมได้",
          "Requested picks wait for your PIC to confirm with the KOL. A declined pick reopens the slot — pick again from the same shortlist.",
        )}
      </span>
    </Page>
  );
}
