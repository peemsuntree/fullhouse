"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { attempt, RuleError } from "@/server/domain/errors";
import { cancelBooking, markDoor, resolveDispute } from "@/server/domain/bookings";

function refresh(id: string) {
  revalidatePath(`/admin/bookings/${id}`);
  revalidatePath("/admin/bookings");
  revalidatePath("/admin/shortlists", "layout");
  revalidatePath("/admin", "layout");
}

export async function founderCancelBooking(id: string, reason: string) {
  const u = await requireUser({ roles: ["founder"] });
  const r = await attempt(async () => {
    await cancelBooking(u, id, reason);
    return { ok: true as const };
  });
  refresh(id);
  return r;
}

export async function founderResolveDispute(id: string, outcome: "attended" | "no_show", reason: string) {
  const u = await requireUser({ roles: ["founder"] });
  const r = await attempt(async () => {
    if (outcome !== "attended" && outcome !== "no_show") throw new RuleError("Pick Attended or No-show.");
    await resolveDispute(u, id, outcome, reason);
    return { ok: true as const };
  });
  refresh(id);
  return r;
}

/** Founder records the Full House side of the door (also fixes a locked night — reason required then). */
export async function founderMarkDoor(id: string, mark: "attended" | "no_show", reason: string) {
  const u = await requireUser({ roles: ["founder"] });
  const r = await attempt(async () => {
    if (mark !== "attended" && mark !== "no_show") throw new RuleError("Pick Attended or No-show.");
    return markDoor(u, id, mark, { reason: reason.trim() || null });
  });
  refresh(id);
  return r;
}
