import "server-only";
import { Google, Line, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { withSystem } from "@/db";
import { findUserByEmail, homeFor, startSession } from "./auth";
import { RuleError } from "./domain/errors";
import { INVITE_COOKIE, upsertInvitedUser } from "./invite-accept";
import { findOpenInvite } from "./actions/invites";

/**
 * LINE and Google sign-in. KOLs use LINE only (sign up, sign in, invites);
 * venue and door teams may use Google or LINE after an invite. Staff (PIC,
 * founder, accountant) use email + password only. A new LINE user with no
 * invite becomes a pending KOL applicant (K0) until a founder approves.
 */
export type Provider = "google" | "line";

const base = () => process.env.APP_URL ?? "http://localhost:3000";

export function oauthEnabled() {
  return {
    google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    line: !!(process.env.LINE_LOGIN_CHANNEL_ID && process.env.LINE_LOGIN_CHANNEL_SECRET),
  };
}

function client(p: Provider) {
  if (p === "google") return new Google(process.env.GOOGLE_CLIENT_ID!, process.env.GOOGLE_CLIENT_SECRET!, `${base()}/api/auth/google/callback`);
  return new Line(process.env.LINE_LOGIN_CHANNEL_ID!, process.env.LINE_LOGIN_CHANNEL_SECRET!, `${base()}/api/auth/line/callback`);
}

export async function beginOAuth(p: Provider): Promise<string> {
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = client(p).createAuthorizationURL(state, verifier, ["openid", p === "google" ? "email" : "email", "profile"]);
  const c = await cookies();
  const opts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 };
  c.set(`oauth_${p}_state`, state, opts);
  c.set(`oauth_${p}_verifier`, verifier, opts);
  return url.toString();
}

const KOL_LINE_ONLY = "/sign-in?error=KOLs+sign+in+with+LINE";
const err = (m: string) => `/sign-in?error=${encodeURIComponent(m)}`;

/** Returns the path to redirect to. */
export async function finishOAuth(p: Provider, code: string | null, state: string | null): Promise<string> {
  const c = await cookies();
  const saved = c.get(`oauth_${p}_state`)?.value;
  const verifier = c.get(`oauth_${p}_verifier`)?.value;
  const inviteToken = c.get(INVITE_COOKIE)?.value;
  c.delete(`oauth_${p}_state`);
  c.delete(`oauth_${p}_verifier`);
  c.delete(INVITE_COOKIE);
  if (!code || !state || !saved || !verifier || state !== saved) return "/sign-in?error=Sign-in+expired%2C+try+again";

  const tokens = await client(p).validateAuthorizationCode(code, verifier);
  const claims = decodeIdToken(tokens.idToken()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
  const sub = claims.sub;
  const email = claims.email?.toLowerCase() ?? null;
  const col = p === "google" ? users.googleSub : users.lineSub;
  const subSet = p === "google" ? { googleSub: sub } : { lineSub: sub };

  let [u] = await withSystem({ userId: null }, (tx) => tx.select().from(users).where(eq(col, sub)).limit(1));

  // Accepting an invite: link whichever account signed in to the invited user, whatever its email.
  if (inviteToken) {
    const inv = await findOpenInvite(inviteToken);
    if (!inv) return err("This invite has expired or was already used. Ask for a new link.");
    if (inv.role === "kol" && p !== "line") return KOL_LINE_ONLY;
    if (u && (u.status !== "pending" || u.role !== "kol" || inv.role !== "kol" || u.email?.toLowerCase() !== inv.email.toLowerCase()))
      return err(`This ${p === "line" ? "LINE" : "Google"} account already has a Full House account — sign in with it instead.`);
    let invited: Awaited<ReturnType<typeof upsertInvitedUser>>;
    try {
      invited = await upsertInvitedUser(inv, { accept: true });
    } catch (e) {
      if (e instanceof RuleError) return err(e.message);
      throw e;
    }
    await withSystem({ userId: invited.id }, (tx) => tx.update(users).set(subSet).where(eq(users.id, invited.id)));
    await startSession(invited.id, p);
    return homeFor({ role: invited.role, actingAs: invited.role, venueRole: invited.venueRole, status: invited.status });
  }

  if (!u && email && (p === "line" || claims.email_verified !== false)) {
    const byEmail = await findUserByEmail(email);
    if (byEmail) {
      if (byEmail.role === "founder" || byEmail.role === "pic" || byEmail.role === "accountant")
        return "/staff/sign-in?error=Staff+sign+in+with+email+and+password";
      if (p === "google" && byEmail.role === "kol") return KOL_LINE_ONLY;
      await withSystem({ userId: byEmail.id }, (tx) => tx.update(users).set(subSet).where(eq(users.id, byEmail.id)));
      u = byEmail;
    }
  }
  if (u && (u.role === "founder" || u.role === "pic" || u.role === "accountant")) return "/staff/sign-in?error=Staff+sign+in+with+email+and+password";
  if (u && p === "google" && u.role === "kol") return KOL_LINE_ONLY;
  if (u && u.status === "disabled") return "/sign-in?error=This+account+is+disabled";
  if (!u) {
    // Google is for invited venue teams only; a new account is a KOL applicant, and KOLs join with LINE.
    if (p === "google") return err("Google sign-in is for venue teams with an invite. KOLs sign up with LINE.");
    // New LINE sign-up → pending KOL applicant (K0). LINE may not share an email; that's fine.
    [u] = await withSystem({ userId: null }, (tx) =>
      tx
        .insert(users)
        .values({ email, name: claims.name?.trim() || (email ? email.split("@")[0] : "LINE"), role: "kol", status: "pending", locale: "th", lineSub: sub })
        .returning(),
    );
  }
  if (u.status === "invited") {
    await withSystem({ userId: u.id }, (tx) => tx.update(users).set({ status: u!.role === "kol" && !u!.personId ? "pending" : "active" }).where(eq(users.id, u!.id)));
    u = { ...u, status: u.role === "kol" && !u.personId ? "pending" : "active" };
  }
  await startSession(u.id, p);
  return homeFor({ role: u.role, actingAs: u.role, venueRole: u.venueRole, status: u.status });
}
