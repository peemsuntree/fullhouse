import "server-only";
import { Google, Line, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { withSystem } from "@/db";
import { findUserByEmail, homeFor, startSession } from "./auth";

/**
 * Google and LINE sign-in for venue, door and KOL users. Staff (PIC, founder)
 * use email + password only. A new LINE/Google user with no invite becomes a
 * pending KOL applicant (K0) — no app access until a founder approves.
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

/** Returns the path to redirect to. */
export async function finishOAuth(p: Provider, code: string | null, state: string | null): Promise<string> {
  const c = await cookies();
  const saved = c.get(`oauth_${p}_state`)?.value;
  const verifier = c.get(`oauth_${p}_verifier`)?.value;
  c.delete(`oauth_${p}_state`);
  c.delete(`oauth_${p}_verifier`);
  if (!code || !state || !saved || !verifier || state !== saved) return "/sign-in?error=Sign-in+expired%2C+try+again";

  const tokens = await client(p).validateAuthorizationCode(code, verifier);
  const claims = decodeIdToken(tokens.idToken()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
  const sub = claims.sub;
  const email = claims.email?.toLowerCase() ?? null;
  const col = p === "google" ? users.googleSub : users.lineSub;

  let [u] = await withSystem({ userId: null }, (tx) => tx.select().from(users).where(eq(col, sub)).limit(1));
  if (!u && email && (p === "line" || claims.email_verified !== false)) {
    const byEmail = await findUserByEmail(email);
    if (byEmail) {
      if (byEmail.role === "founder" || byEmail.role === "pic" || byEmail.role === "accountant")
        return "/staff/sign-in?error=Staff+sign+in+with+email+and+password";
      await withSystem({ userId: byEmail.id }, (tx) =>
        tx.update(users).set(p === "google" ? { googleSub: sub } : { lineSub: sub }).where(eq(users.id, byEmail.id)),
      );
      u = byEmail;
    }
  }
  if (u && (u.role === "founder" || u.role === "pic" || u.role === "accountant")) return "/staff/sign-in?error=Staff+sign+in+with+email+and+password";
  if (u && u.status === "disabled") return "/sign-in?error=This+account+is+disabled";
  if (!u) {
    if (!email) return "/sign-in?error=We+need+your+email+to+create+an+account";
    // New self sign-up → pending KOL applicant
    [u] = await withSystem({ userId: null }, (tx) =>
      tx
        .insert(users)
        .values({ email, name: claims.name ?? email.split("@")[0], role: "kol", status: "pending", locale: "th", ...(p === "google" ? { googleSub: sub } : { lineSub: sub }) })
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
