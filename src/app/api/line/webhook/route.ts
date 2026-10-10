import { linkFromMessage, lineReply, verifyLineSignature } from "@/server/line";

type LineEvent = {
  type: string;
  replyToken?: string;
  source?: { userId?: string };
  message?: { type: string; text?: string };
};

/** LINE Messaging API webhook (set in the LINE Developers console). */
export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyLineSignature(body, req.headers.get("x-line-signature"))) return new Response("Bad signature", { status: 401 });
  const { events = [] } = JSON.parse(body) as { events?: LineEvent[] };
  for (const e of events) {
    const lineUserId = e.source?.userId;
    if (!lineUserId || !e.replyToken) continue;
    if (e.type === "follow") {
      await lineReply(e.replyToken, "Full House · ส่งรหัส FH-xxxxxx จากแอปเพื่อเชื่อมบัญชี\nSend the FH-xxxxxx code from the app to link your account.");
    } else if (e.type === "message" && e.message?.type === "text" && e.message.text) {
      const name = await linkFromMessage(e.message.text, lineUserId);
      if (name) await lineReply(e.replyToken, `✓ เชื่อมแล้ว · Linked — ${name}`);
      else if (/FH-?\d/i.test(e.message.text)) await lineReply(e.replyToken, "รหัสไม่ถูกต้องหรือหมดอายุ · Code expired or wrong");
    }
  }
  return new Response("ok");
}
