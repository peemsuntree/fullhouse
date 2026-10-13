"use server";
/**
 * Shortlist builder (F5) actions — shared by founders (/admin/shortlists) and
 * PICs (/pic/shortlists). Authorization lives in the domain functions
 * (founder, or the PIC assigned to the venue).
 */
import { revalidatePath } from "next/cache";
import { requireStaff, requireUser } from "@/server/auth";
import { attempt, RuleError } from "@/server/domain/errors";
import {
  addToShortlist,
  moveShortlistItem,
  publishShortlist,
  removeFromShortlist,
  setItemPrice,
} from "@/server/domain/shortlists";
import { ensureVenueNight, setNight } from "@/server/domain/nights";
import { withSystem } from "@/db";
import { assertFounder } from "@/server/domain/access";

function refresh() {
  revalidatePath("/admin/shortlists", "layout");
  revalidatePath("/pic/shortlists", "layout");
  revalidatePath("/pic", "layout");
}

/** "4,500" / "฿4500" / "" → "4500.00" | null */
function money(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[^\d.]/g, "");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new RuleError("Enter an amount in baht.");
  return n.toFixed(2);
}

/** + Add from the suggestions. `prices` = what the PIC typed on the row (else the default price). */
export async function builderAdd(venueNightId: string, personId: string, prices?: { venuePrice: string | null; netPay: string | null }) {
  const u = await requireStaff();
  const r = await attempt(async () => {
    if (prices) {
      const vp = money(prices.venuePrice);
      const np = money(prices.netPay);
      if (vp !== null && np !== null && Number(np) > Number(vp)) throw new RuleError("Net pay is higher than the venue price.");
      await addToShortlist(u, venueNightId, personId, { venuePrice: vp, netPay: np });
    } else await addToShortlist(u, venueNightId, personId);
    return { ok: true as const };
  });
  refresh();
  return r;
}

export async function builderRemove(itemId: string) {
  const u = await requireStaff();
  const r = await attempt(async () => {
    await removeFromShortlist(u, itemId, "Removed in the builder");
    return { ok: true as const };
  });
  refresh();
  return r;
}

export async function builderMove(itemId: string, dir: "up" | "down") {
  const u = await requireStaff();
  const r = await attempt(async () => {
    await moveShortlistItem(u, itemId, dir === "up" ? "up" : "down");
    return { ok: true as const };
  });
  refresh();
  return r;
}

export async function builderSetPrice(itemId: string, venuePrice: string | null, netPay: string | null) {
  const u = await requireStaff();
  const r = await attempt(async () => {
    const vp = money(venuePrice);
    const np = money(netPay);
    if (vp !== null && np !== null && Number(np) > Number(vp)) throw new RuleError("Net pay is higher than the venue price.");
    await setItemPrice(u, itemId, vp, np);
    return { ok: true as const };
  });
  refresh();
  return r;
}

export async function builderPublish(venueNightId: string) {
  const u = await requireStaff();
  const r = await attempt(() => publishShortlist(u, venueNightId));
  refresh();
  return r;
}

/**
 * Founders enter a night's slots on the venue's behalf (creates the venue
 * night if it doesn't exist yet). Returns the venue night id.
 */
export async function founderSetNight(venueId: string, night: string, openSlots: number | null, closed = false) {
  const u = await requireUser({ roles: ["founder"] });
  const r = await attempt(async () => {
    assertFounder(u);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) throw new RuleError("Pick a date.");
    if (openSlots !== null && (!Number.isInteger(openSlots) || openSlots < 0)) throw new RuleError("Slots must be a whole number.");
    if (openSlots === null && !closed) {
      // just make sure the night exists (no slots yet)
      const vn = await withSystem({ userId: u.id }, (tx) => ensureVenueNight(tx, venueId, night));
      return { venueNightId: vn.id };
    }
    const row = await setNight(u, venueId, night, closed ? { closed: true } : { openSlots, closed: false });
    return { venueNightId: row.id };
  });
  refresh();
  revalidatePath("/admin/bookings", "layout");
  revalidatePath("/admin/venues", "layout");
  return r;
}
