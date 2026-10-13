"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { hashPassword, homeFor, passwordProblem, startSession } from "@/server/auth";
import { RuleError } from "@/server/domain/errors";
import { findOpenInvite } from "@/server/actions/invites";
import { INVITE_COOKIE, upsertInvitedUser } from "@/server/invite-accept";

export type AcceptState = { error?: string } | undefined;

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
 * "Continue with LINE / Google". The invite token rides along in a short-lived
 * cookie and the OAuth callback accepts it for whichever account signs in —
 * a KOL's LINE account rarely has the same email as the invite.
 */
export async function continueWithProvider(token: string, provider: "google" | "line") {
  const inv = await findOpenInvite(token);
  if (!inv) redirect(`/invite/${encodeURIComponent(token)}`);
  if (inv.role !== "venue" && inv.role !== "kol") redirect(`/invite/${encodeURIComponent(token)}`);
  if (inv.role === "kol" && provider !== "line") redirect(`/invite/${encodeURIComponent(token)}`);
  (await cookies()).set(INVITE_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  redirect(`/api/auth/${provider === "google" ? "google" : "line"}`);
}
