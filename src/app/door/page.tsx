import { AutoRefresh } from "@/components/door/auto-refresh";
import { GuestList } from "@/components/door/guest-list";
import { BeforeOpening, DoorChipHeader, NightClosed } from "@/components/door/states";
import { Empty } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { loadDoor, tally } from "./data";

export const metadata = { title: "Guest list" };

/**
 * H1 guest list · H3 before opening · H4 end of night.
 * - Before check-in opens (1h before the check-in time) and nobody marked yet → H3 read-only preview.
 * - After the check-out time, or once everyone is out → H4 night closed (?view=list shows the full list until lock).
 * - Dev only: ?preview=before|closed forces a state for testing.
 */
export default async function DoorPage({ searchParams }: { searchParams: Promise<{ view?: string; preview?: string }> }) {
  const sp = await searchParams;
  const { t, lang } = await getT("en");
  const d = await loadDoor();
  if (!d) {
    return (
      <div className="px-4 pt-6 lg:px-8">
        <Empty title={t("ไม่พบร้าน", "NO VENUE")}>{t("บัญชีนี้ยังไม่ได้ผูกกับร้าน · ติดต่อเจ้าของร้าน", "This account isn't linked to a venue yet. Ask your venue owner.")}</Empty>
      </div>
    );
  }
  const c = tally(d.guests);
  const dev = process.env.NODE_ENV === "development";
  const activity = d.guests.some((g) => g.state !== "waiting");
  let mode: "before" | "list" | "closed" = "list";
  if (d.clock.now < d.clock.opensAt && !activity) mode = "before";
  if (d.clock.now >= d.clock.checkOutAt || (c.total > 0 && c.waiting === 0 && c.inside === 0)) mode = "closed";
  if (!d.hasNight && c.total === 0) mode = "before";
  if (d.nightInfo.locked && c.total > 0) mode = "closed";
  if (sp.view === "list" && !d.nightInfo.locked) mode = "list";
  if (dev && (sp.preview === "before" || sp.preview === "closed")) mode = sp.preview;

  if (mode === "list") {
    return (
      <>
        <AutoRefresh />
        <GuestList guests={d.guests} night={d.nightInfo} userName={d.user.name} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3.5 px-4 pb-8 pt-2 lg:gap-5 lg:px-8 lg:pt-7">
      <AutoRefresh ms={mode === "before" ? 60_000 : 20_000} />
      <DoorChipHeader venueName={d.nightInfo.venueName} userName={d.user.name} />
      {mode === "before" ? (
        <BeforeOpening night={d.nightInfo} guests={d.guests} hasNight={d.hasNight} next={d.next} opensLabel={d.clock.opensLabel} t={t} lang={lang} />
      ) : (
        <NightClosed night={d.nightInfo} guests={d.guests} lockLabel={d.clock.lockLabel} t={t} lang={lang} />
      )}
    </div>
  );
}
