import { CheckInBoard } from "@/components/pic/check-in-board";
import { getT } from "@/lib/i18n/server";
import { loadCheckIn } from "../../_lib/checkin";

export const metadata = { title: "Check-in" };

/** P2 · Check-in list (+ P4 walk-in panel on desktop). PIC checks in / marks no-show; front of house checks out. */
export default async function CheckInPage(props: PageProps<"/pic/check-in/[venueNightId]">) {
  const { venueNightId } = await props.params;
  const { lang } = await getT("th");
  const data = await loadCheckIn(venueNightId);
  return <CheckInBoard data={data} lang={lang} />;
}
