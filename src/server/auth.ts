import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { accessLog, sessions, users } from "@/db/schema";
import { withContext, withSystem, type DbContext, type DbRole, type Tx } from "@/db";
import { randomToken, sha256 } from "./crypto";

/**
 * Sessions: random token in an httpOnly cookie, sha256 stored in `sessions`.
 * Sign-in: email + password for everyone; Google and LINE for venue, door and
 * KOL users (the staff sign-in is email + password only). Every sign-in is logged.
 */
export const SESSION_COOKIE = "fh_session";
const SESSION_DAYS = 30;

export type AppRole = "founder" | "pic" | "venue" | "kol" | "accountant";

export type AuthUser = {
  id: string;
  /** null for KOLs who signed up with LINE without sharing an email */
  email: string | null;
  name: string;
  role: AppRole;
  /** founder with alsoPic acting as 'pic' sees the PIC app */
  actingAs: AppRole;
  alsoPic: boolean;
  status: "invited" | "pending" | "active" | "disabled";
  venueId: string | null;
  venueRole: "owner" | "manager" | "front_of_house" | null;
  personId: string | null;
  locale: string | null;
  sessionId: string;
};

export const getAuth = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sid = sha256(token);
  const rows = await withSystem({ userId: null }, (tx) =>
    tx
      .select({ s: sessions, u: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, sid), gt(sessions.expiresAt, new Date()), isNull(users.deletedAt)))
      .limit(1),
  );
  const r = rows[0];
  if (!r || r.u.status === "disabled") return null;
  return {
    id: r.u.id,
    email: r.u.email,
    name: r.u.name,
    role: r.u.role,
    actingAs: (r.s.actingAs ?? r.u.role) as AppRole,
    alsoPic: r.u.alsoPic,
    status: r.u.status,
    venueId: r.u.venueId,
    venueRole: r.u.venueRole,
    personId: r.u.personId,
    locale: r.u.locale,
    sessionId: sid,
  };
});

export function dbRoleFor(u: Pick<AuthUser, "role" | "venueRole">): DbRole {
  switch (u.role) {
    case "founder":
      return "fh_founder";
    case "pic":
      return "fh_pic";
    case "venue":
      return u.venueRole === "front_of_house" ? "fh_door" : "fh_venue";
    case "kol":
      return "fh_kol";
    case "accountant":
      return "fh_accountant";
  }
}

export function contextFor(u: AuthUser, reason?: string | null): DbContext {
  return {
    dbRole: dbRoleFor(u),
    userId: u.id,
    venueId: u.venueId,
    venueRole: u.venueRole,
    personId: u.personId,
    reason: reason ?? null,
  };
}

/** Page/action guard. Redirects to sign-in when signed out, 403 when the role doesn't fit. */
export async function requireUser(opts: { roles?: AppRole[]; venueRoles?: AuthUser["venueRole"][]; active?: boolean } = {}) {
  const u = await getAuth();
  if (!u) redirect("/sign-in");
  if (opts.roles && !opts.roles.includes(u.role)) forbidden();
  if (opts.venueRoles && !opts.venueRoles.includes(u.venueRole)) forbidden();
  if ((opts.active ?? true) && u.status !== "active") {
    if (u.role === "kol") redirect("/kol/apply");
    forbidden();
  }
  return u;
}

/** Founder, or founder acting as PIC, or PIC. */
export async function requireStaff() {
  return requireUser({ roles: ["founder", "pic"] });
}

/** Run queries as the signed-in user under grants + RLS. */
export async function withAuth<T>(fn: (tx: Tx, u: AuthUser) => Promise<T>, opts: { reason?: string | null } = {}): Promise<T> {
  const u = await getAuth();
  if (!u) redirect("/sign-in");
  return withContext(contextFor(u, opts.reason), (tx) => fn(tx, u));
}

/* ───────────── sessions ───────────── */

async function clientMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}

export async function startSession(userId: string, method: string) {
  const token = randomToken();
  const meta = await clientMeta();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await withSystem({ userId }, async (tx) => {
    await tx.insert(sessions).values({ id: sha256(token), userId, expiresAt, ip: meta.ip, userAgent: meta.userAgent });
    await tx.update(users).set({ lastSignInAt: new Date() }).where(eq(users.id, userId));
    await tx.insert(accessLog).values({ userId, kind: "sign_in", detail: method, ip: meta.ip });
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const c = await cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  if (token) {
    const sid = sha256(token);
    await withSystem({ userId: null }, async (tx) => {
      const [s] = await tx.delete(sessions).where(eq(sessions.id, sid)).returning();
      if (s) await tx.insert(accessLog).values({ userId: s.userId, kind: "sign_out" });
    });
  }
  c.delete(SESSION_COOKIE);
}

/** Founders who also run nights switch between the founder and PIC apps. */
export async function setActingAs(role: "founder" | "pic") {
  const u = await getAuth();
  if (!u || u.role !== "founder" || (role === "pic" && !u.alsoPic)) forbidden();
  await withSystem({ userId: u.id }, (tx) => tx.update(sessions).set({ actingAs: role }).where(eq(sessions.id, u.sessionId)));
}

/* ───────────── passwords ───────────── */

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "8+ characters";
  if (!/\d/.test(pw)) return "one number";
  return null;
}

export async function findUserByEmail(email: string) {
  const [u] = await withSystem({ userId: null }, (tx) =>
    tx.select().from(users).where(and(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`, isNull(users.deletedAt))).limit(1),
  );
  return u ?? null;
}

/**
 * Brute-force guard: 8 failed sign-ins for an email, or 30 from one IP, in the
 * last 15 minutes blocks further attempts until the window passes.
 */
export async function signInBlocked(email: string): Promise<boolean> {
  const { ip } = await clientMeta();
  const [r] = await withSystem({ userId: null }, (tx) =>
    tx.execute<{ by_email: number; by_ip: number }>(sql`select
      count(*) filter (where lower(detail) = ${email.trim().toLowerCase().slice(0, 120)})::int as by_email,
      count(*) filter (where ip is not distinct from ${ip})::int as by_ip
      from access_log where kind = 'sign_in_failed' and at > now() - interval '15 minutes'`),
  );
  return (r?.by_email ?? 0) >= 8 || (!!ip && (r?.by_ip ?? 0) >= 30);
}

/** Returns the user on success. Logs failures. */
export async function verifyPassword(email: string, password: string) {
  const u = await findUserByEmail(email);
  const ok = !!u?.passwordHash && (await bcrypt.compare(password, u.passwordHash));
  if (!ok || !u || u.status === "disabled") {
    const meta = await clientMeta();
    await withSystem({ userId: null }, (tx) =>
      tx.insert(accessLog).values({ userId: u?.id ?? null, kind: "sign_in_failed", detail: email.slice(0, 120), ip: meta.ip }),
    );
    return null;
  }
  return u;
}

/** Where each role lands after sign-in. */
export function homeFor(u: Pick<AuthUser, "role" | "actingAs" | "venueRole" | "status">): string {
  if (u.role === "kol") return u.status === "active" ? "/kol" : "/kol/apply";
  if (u.role === "venue") return u.venueRole === "front_of_house" ? "/door" : "/venue";
  if (u.role === "accountant") return "/admin/money/exports";
  if (u.role === "founder" && u.actingAs === "pic") return "/pic";
  if (u.role === "pic") return "/pic";
  return "/admin";
}

/** Log a view of ID / bank details (founders and the KOL themselves). */
export async function logSensitiveView(tx: Tx, userId: string, personId: string, kind: "view_payee" | "view_id_copy" | "view_bank_book") {
  await tx.insert(accessLog).values({ userId, personId, kind });
}
