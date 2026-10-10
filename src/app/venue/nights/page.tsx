import { redirect } from "next/navigation";
import { addDays, businessNight } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { nightInfos, requireVenueManager } from "../_lib/data";

/** "Shortlists" opens the next shortlist waiting for picks (else the next open night). */
export default async function ShortlistsIndex() {
  const u = await requireVenueManager();
  const tonight = businessNight();
  const ni = await withAuth((tx) => nightInfos(tx, u.venueId, tonight, addDays(tonight, 31)));
  const list = [...ni.infos.values()];
  const pick =
    list.find((n) => n.shortlist?.status === "published") ??
    list.find((n) => n.night > tonight && (n.openSlots ?? 0) > 0 && !n.closed) ??
    list.find((n) => !!n.shortlist);
  redirect(`/venue/nights/${pick?.night ?? tonight}`);
}
