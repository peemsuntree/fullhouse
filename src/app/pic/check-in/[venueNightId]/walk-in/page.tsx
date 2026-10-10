import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Display } from "@/components/ui";
import { WalkInPanel } from "@/components/pic/walk-in-panel";
import { getT } from "@/lib/i18n/server";
import { fmtNight } from "@/lib/time";
import { loadCheckIn } from "../../../_lib/checkin";

export const metadata = { title: "Walk-in" };

/** P4 · Add walk-in F&F (phone full screen; desktop shows it beside the list). */
export default async function WalkInPage(props: PageProps<"/pic/check-in/[venueNightId]/walk-in">) {
  const { venueNightId } = await props.params;
  const { t, lang } = await getT("th");
  const { night } = await loadCheckIn(venueNightId);
  return (
    <Page className="max-w-[560px]">
      <Link href={`/pic/check-in/${night.id}`} className="label">
        ✕ {t("ปิด", "CLOSE")} · {night.venueName} · {fmtNight(night.night, lang)}
      </Link>
      <Display as="h1" size={44}>
        ADD WALK-IN
      </Display>
      <WalkInPanel
        venueNightId={night.id}
        slotsLeft={night.openSlots === null ? null : night.openSlots - night.used}
        backHref={`/pic/check-in/${night.id}`}
        bare
      />
    </Page>
  );
}
