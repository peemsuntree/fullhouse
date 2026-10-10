"use server";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull } from "drizzle-orm";
import { accessLog, passwordResets, sessions, users } from "@/db/schema";
import { withSystem } from "@/db";
import { hashPassword, homeFor, passwordProblem, startSession } from "@/server/auth";
import { sha256 } from "@/server/crypto";

export type ResetState = { error?: string } | undefined;

/** Look up an unused, unexpired reset link. */
export async function findReset(token: string) {
  if (!token || token.length < 20 || token.length > 200) return null;
  const [r] = await withSystem({ userId: null }, (tx) =>
    tx
      .select({ userId: passwordResets.userId, email: users.email, status: users.status })
      .from(passwordResets)
      .innerJoin(users, eq(users.id, passwordResets.userId))
      .where(
        and(eq(passwordResets.tokenHash, sha256(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date()), isNull(users.deletedAt)),
      )
      .limit(1),
  );
  return r && r.status !== "disabled" ? r : null;
}

/** Set a new password, sign out every other session, sign in here. */
export async function resetPassword(token: string, _prev: ResetState, form: FormData): Promise<ResetState> {
  const pw = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const problem = passwordProblem(pw);
  if (problem) return { error: `Password needs ${problem}` };
  if (pw !== confirm) return { error: "The two passwords don't match" };
  const hash = await hashPassword(pw);
  const u = await withSystem({ userId: null }, async (tx) => {
    const [used] = await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResets.tokenHash, sha256(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
      .returning({ userId: passwordResets.userId });
    if (!used) return null;
    const [row] = await tx.select().from(users).where(and(eq(users.id, used.userId), isNull(users.deletedAt)));
    if (!row || row.status === "disabled") return null;
    // someone who never finished their invite becomes active (KOL without a roster person still needs approval)
    const status = row.status === "invited" ? (row.role === "kol" && !row.personId ? "pending" : "active") : row.status;
    await tx.update(users).set({ passwordHash: hash, status }).where(eq(users.id, row.id));
    await tx.delete(sessions).where(eq(sessions.userId, row.id));
    await tx.insert(accessLog).values({ userId: row.id, kind: "password_reset" });
    return { ...row, status };
  });
  if (!u) return { error: "This link has expired or was already used. Ask for a new one." };
  await startSession(u.id, "password_reset");
  redirect(homeFor({ role: u.role, actingAs: u.role, venueRole: u.venueRole, status: u.status }));
}
