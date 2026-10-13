"use server";
import { headers } from "next/headers";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { accessLog, passwordResets } from "@/db/schema";
import { withSystem } from "@/db";
import { findUserByEmail } from "@/server/auth";
import { randomToken, sha256 } from "@/server/crypto";
import { notifyUsers } from "@/server/domain/notify";
import { sendEmail } from "@/server/mailer";
import { appUrl } from "@/server/actions/invites";

export type ForgotState = { sent?: boolean; error?: string } | undefined;

const RESET_MINUTES = 60;

/**
 * Forgot password. Always answers the same way (no user enumeration).
 * The link is emailed directly (src/server/mailer.ts; printed to the console in dev). At most 3 links per hour per user.
 */
export async function requestPasswordReset(_prev: ForgotState, form: FormData): Promise<ForgotState> {
  const parsed = z.string().trim().email().max(200).safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter your email" };
  const u = await findUserByEmail(parsed.data);
  // KOLs have no password (LINE only) — same answer, nothing sent
  if (u && u.status !== "disabled" && u.role !== "kol") {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    await withSystem({ userId: u.id }, async (tx) => {
      const [recent] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(passwordResets)
        .where(and(eq(passwordResets.userId, u.id), gt(passwordResets.createdAt, new Date(Date.now() - 3_600_000))));
      if ((recent?.n ?? 0) >= 3) return;
      // older unused links stop working
      await tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.userId, u.id), isNull(passwordResets.usedAt)));
      const token = randomToken();
      await tx.insert(passwordResets).values({ tokenHash: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) });
      const url = `${appUrl()}/reset/${token}`;
      // The link itself goes straight to the user's inbox — never into the notifications
      // table, which founders can read. The in-app notice carries no token.
      if (!u.email) return;
      await sendEmail(
        u.email,
        "Reset your Full House password · ตั้งรหัสผ่านใหม่",
        `This link works for 1 hour:\n${url}\n\nIf you didn't ask for this, ignore this email.`,
      );
      await notifyUsers(tx, [u.id], {
        kind: "password_reset",
        title: "Password reset requested · ขอตั้งรหัสผ่านใหม่",
        body: "We emailed you a link that works for 1 hour. Not you? Tell a Full House founder.",
      });
      await tx.insert(accessLog).values({ userId: u.id, kind: "password_reset_requested", ip });
    });
  }
  return { sent: true };
}
