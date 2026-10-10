import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { lineLinkCodes, users } from "@/db/schema";
import { withSystem } from "@/db";
import { safeEqual } from "./crypto";

/**
 * LINE Official Account linking. A signed-in user gets a code ("FH-482913"),
 * adds Full House on LINE and sends the code; the Messaging API webhook links
 * their LINE user id, which the jobs outbox uses for push messages.
 */
const CODE_MINUTES = 30;

export function lineConfig() {
  return {
    secret: process.env.LINE_MESSAGING_CHANNEL_SECRET ?? "",
    token: process.env.LINE_MESSAGING_ACCESS_TOKEN ?? "",
    addFriendUrl: process.env.LINE_OA_ADD_FRIEND_URL ?? "",
  };
}

/** Current unused code for the user, or a new one. */
export async function linkCodeFor(userId: string) {
  return withSystem({ userId }, async (tx) => {
    const [open] = await tx
      .select()
      .from(lineLinkCodes)
      .where(and(eq(lineLinkCodes.userId, userId), isNull(lineLinkCodes.usedAt), gt(lineLinkCodes.expiresAt, new Date(Date.now() + 5 * 60_000))))
      .limit(1);
    if (open) return open;
    for (let i = 0; i < 5; i++) {
      const code = `FH-${String(randomInt(0, 1_000_000)).padStart(6, "0")}`;
      const [row] = await tx
        .insert(lineLinkCodes)
        .values({ code, userId, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) })
        .onConflictDoNothing()
        .returning();
      if (row) return row;
    }
    throw new Error("Couldn't create a code");
  });
}

/** Link the LINE user who sent `text` if it contains a valid code. Returns the linked user's name. */
export async function linkFromMessage(text: string, lineUserId: string): Promise<string | null> {
  const m = text.toUpperCase().replace(/\s+/g, "").match(/FH-?(\d{6})/);
  if (!m) return null;
  const code = `FH-${m[1]}`;
  return withSystem({ userId: null, reason: "LINE linked" }, async (tx) => {
    const [c] = await tx
      .select()
      .from(lineLinkCodes)
      .where(and(eq(lineLinkCodes.code, code), isNull(lineLinkCodes.usedAt), gt(lineLinkCodes.expiresAt, new Date())));
    if (!c) return null;
    await tx.update(lineLinkCodes).set({ usedAt: new Date() }).where(eq(lineLinkCodes.code, code));
    // one LINE account per app user
    await tx.update(users).set({ lineUserId: null }).where(eq(users.lineUserId, lineUserId));
    const [u] = await tx.update(users).set({ lineUserId }).where(eq(users.id, c.userId)).returning({ name: users.name });
    return u?.name ?? null;
  });
}

export async function unlinkLine(userId: string) {
  await withSystem({ userId, reason: "LINE unlinked" }, (tx) => tx.update(users).set({ lineUserId: null }).where(eq(users.id, userId)));
}

export function verifyLineSignature(body: string, signature: string | null): boolean {
  const { secret } = lineConfig();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(body).digest("base64");
  return safeEqual(expected, signature);
}

export async function lineReply(replyToken: string, text: string) {
  const { token } = lineConfig();
  if (!token) return;
  await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
  });
}
