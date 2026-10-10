"use server";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { invites, users } from "@/db/schema";
import { withSystem } from "@/db";
import { hashPassword, homeFor, passwordProblem, startSession } from "@/server/auth";
import { RuleError } from "@/server/domain/errors";
import { findOpenInvite, type OpenInvite } from "@/server/actions/invites";

export type AcceptState = { error?: string } | undefined;

/**
 * Create or activate the invited user from the invite row. Runs as fh_system
 * after the token check. Accounts that are already active are never taken over.
 */
async function upsertInvitedUser(inv: OpenInvite, opts: { passwordHash?: string; accept: boolean }) {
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

/** S2: create a password and join. */
export async function acceptInvite(token: string, _prev: AcceptState, form: FormData): Promise<AcceptState> {
  const pw = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const problem = passwordProblem(pw);
  if (problem) return { error: `Password needs ${problem}` };
  if (pw !== confirm) return { error: "The two passwords don't match" };
  const inv = await findOpenInvite(token);
  if (!inv) return { error: "This invite has expired or was already used. Ask for a new link." };
  let u: Awaited<ReturnType<typeof upsertInvitedUser>>;
  try {
    u = await upsertInvitedUser(inv, { passwordHash: await hashPassword(pw), accept: true });
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message };
    throw e;
  }
  await startSession(u.id, "invite");
  redirect(homeFor({ role: u.role, actingAs: u.role, venueRole: u.venueRole, status: u.status }));
}

/**
 * "Continue with Google / LINE" (venue + KOL invites only). Makes sure the
 * invited user row exists so the OAuth callback links it by email, then hands off.
 */
export async function continueWithProvider(token: string, provider: "google" | "line") {
  const inv = await findOpenInvite(token);
  if (!inv) redirect(`/invite/${encodeURIComponent(token)}`);
  if (inv.role !== "venue" && inv.role !== "kol") redirect(`/invite/${encodeURIComponent(token)}`);
  try {
    await upsertInvitedUser(inv, { accept: false });
  } catch (e) {
    if (e instanceof RuleError) redirect(`/sign-in?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/api/auth/${provider === "google" ? "google" : "line"}`);
}
