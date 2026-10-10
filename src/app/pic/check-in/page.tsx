import { redirect } from "next/navigation";
import { Page } from "@/components/shell/app-shell";
import { Empty, PageTitle } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { businessNight, fmtNight, hm, nightTime } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { myVenues, scopeAll } from "../_lib/scope";
import { doorGuests, venueNightsBetween } from "../_lib/data";

export const metadata = { title: "Check-in" };

/** /pic/check-in → tonight's first venue night (the one whose door opened first). */
export default async function CheckInIndex() {
  const { t, lang } = await getT("th");
  const tonight = businessNight();
  const target = await withAuth(async (tx, u) => {
    const vs = await myVenues(tx, u, await scopeAll(u));
    const nights = await venueNightsBetween(tx, vs.map((v) => v.id), tonight, tonight);
    const guests = await doorGuests(tx, nights.map((n) => n.id));
    const withGuests = nights.filter((n) => guests.some((g) => g.venueNightId === n.id));
    const pick = (withGuests.length ? withGuests : nights)
      .map((n) => {
        const v = vs.find((x) => x.id === n.venueId)!;
        return { id: n.id, at: nightTime(n.night, hm(n.checkIn ?? v.defaultCheckIn)).getTime() };
      })
      .sort((a, b) => a.at - b.at)[0];
    return pick?.id ?? null;
  });
  if (target) redirect(`/pic/check-in/${target}`);
  return (
    <Page>
      <PageTitle kicker={fmtNight(tonight, lang)} title="CHECK-IN" size={52} />
      <Empty title={t("คืนนี้ไม่มีรายชื่อ", "No list tonight")}>
        {t("ร้านที่คุณดูแลไม่มีคนยืนยันคืนนี้", "None of your venues has confirmed guests tonight.")}
      </Empty>
    </Page>
  );
}
