"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { rates, tiers } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { attempt, RuleError } from "@/server/domain/errors";
import { addDays, bkkToday } from "@/lib/time";

function money(v: string | null | undefined, what: string): string {
  const s = String(v ?? "").replace(/[^\d.]/g, "");
  if (!s) throw new RuleError(`Enter the ${what}.`);
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new RuleError(`Enter the ${what} in baht.`);
  return n.toFixed(2);
}

/**
 * Set a KOL's rate at a venue. Always inserts a new row (history kept) —
 * the current rate is the latest effective_from ≤ night.
 */
export async function setRate(personId: string, venueId: string, venuePrice: string, netPay: string, effectiveFrom?: string | null) {
  await requireUser({ roles: ["founder"] });
  const r = await attempt(async () => {
    const vp = money(venuePrice, "venue price");
    const np = money(netPay, "net pay");
    if (Number(np) > Number(vp)) throw new RuleError("Net pay is higher than the venue price.");
    const from = effectiveFrom && /^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ? effectiveFrom : bkkToday();
    if (from < addDays(bkkToday(), -365)) throw new RuleError("Pick a date within the last year.");
    await withAuth(
      (tx, u) => tx.insert(rates).values({ personId, venueId, venuePrice: vp, netPay: np, effectiveFrom: from, setBy: u.id }),
      { reason: "Rate card" },
    );
    return { ok: true as const };
  });
  revalidatePath("/admin/people", "layout");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/shortlists", "layout");
  return r;
}

/** Tier defaults (offer × fee tier) — what the builder suggests when no rate is set. */
export async function setTier(id: string, venuePrice: string, netPay: string) {
  await requireUser({ roles: ["founder"] });
  const r = await attempt(async () => {
    const vp = money(venuePrice, "venue price");
    const np = money(netPay, "net pay");
    if (Number(np) > Number(vp)) throw new RuleError("Net pay is higher than the venue price.");
    await withAuth((tx) => tx.update(tiers).set({ venuePrice: vp, netPay: np, updatedAt: new Date() }).where(eq(tiers.id, id)), {
      reason: "Tier defaults",
    });
    return { ok: true as const };
  });
  revalidatePath("/admin/people", "layout");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/shortlists", "layout");
  return r;
}
