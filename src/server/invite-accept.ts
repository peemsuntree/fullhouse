import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { invites, users } from "@/db/schema";
import { withSystem } from "@/db";
import { RuleError } from "@/server/domain/errors";
import type { OpenInvite } from "@/server/actions/invites";

/** Invite token carried through "Continue with LINE / Google" to the OAuth callback. */
export const INVITE_COOKIE = "fh_invite";

/**
 * Create or activate the invited user from the invite row. Runs as fh_system
 * after the token check. Accounts that are already active are never taken over.
 */
export async function upsertInvitedUser(inv: OpenInvite, opts: { passwordHash?: string; accept: boolean }) {
  return withSystem({ userId: inv.invitedBy }, async (tx) => {
    if (opts.accept) {
      const done = await tx
        .update(invites)
        .set({ acceptedAt: new Date() })
        .where(and(eq(invites.id, inv.id), isNull(invites.acceptedAt), isNull(invites.revokedAt)))
        .returning({ id: invites.id });
      if (!done.length) throw new RuleError("This invite was already used.");
    }
    const email = inv.email.trim().toLowerCase();
    const [existing] = await tx
      .select({ id: users.id, status: users.status, role: users.role })
      .from(users)
      .where(and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt)))
      .limit(1);
    const pendingKol = existing?.status === "pending" && existing.role === "kol" && inv.role === "kol";
    if (existing && existing.status !== "invited" && !pendingKol)
      throw new RuleError("This email already has a Full House account — sign in instead.");

    // KOL invites from the roster carry the person → active; without one they still need approval.
    const status = !opts.accept ? "invited" : inv.role === "kol" && !inv.personId ? "pending" : "active";
    const values = {
      name: inv.name?.trim() || email.split("@")[0],
      role: inv.role,
      alsoPic: inv.alsoPic,
      venueId: inv.venueId,
      venueRole: inv.venueRole,
      personId: inv.personId,
      invitedBy: inv.invitedBy,
      status,
      ...(opts.passwordHash ? { passwordHash: opts.passwordHash } : {}),
    } as const;
    if (existing) {
      await tx.update(users).set(values).where(eq(users.id, existing.id));
      return { id: existing.id, ...values };
    }
    const [row] = await tx
      .insert(users)
      .values({ email, locale: inv.role === "kol" || inv.role === "pic" ? "th" : "en", ...values })
      .returning({ id: users.id });
    return { id: row.id, ...values };
  });
}

