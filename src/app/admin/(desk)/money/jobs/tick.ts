import "server-only";
import net from "node:net";
import tls from "node:tls";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { notifications, users } from "@/db/schema";
import { withSystem } from "@/db";
import { lockDueNights } from "@/server/domain/payouts";
import { overdueInvoices } from "@/server/domain/billing";
import { queueReminders } from "@/server/domain/reminders";

/**
 * One jobs tick (run every few minutes by `pnpm jobs:tick`, or by a founder
 * from the pay run via POST /admin/money/jobs):
 *  1. lock venue nights past their lock time + build payouts (idempotent)
 *  2. overdue invoices (derived — counted for the log)
 *  3. booking reminders / slot nudges (reminders.ts)
 *  4. send the notification outbox: email via SMTP_URL, LINE push via
 *     LINE_MESSAGING_ACCESS_TOKEN, else console.log; stamps email_sent_at / line_sent_at
 */
export async function runTick(opts: { now?: Date; actorId?: string | null } = {}) {
  const now = opts.now ?? new Date();
  const lock = await lockDueNights(now, opts.actorId ?? null);
  const overdue = (await withSystem({ userId: null }, (tx) => overdueInvoices(tx))).length;
  let reminders: unknown = null;
  try {
    reminders = await queueReminders(now);
  } catch (e) {
    reminders = { error: e instanceof Error ? e.message : String(e) };
  }
  const outbox = await sendOutbox();
  return { at: now.toISOString(), lock, overdue, reminders, outbox };
}

/* ───────────── outbox ───────────── */

export async function sendOutbox(limit = 200) {
  const since = new Date(Date.now() - 7 * 86_400_000);
  const rows = await withSystem({ userId: null }, (tx) =>
    tx
      .select({ n: notifications, email: users.email, lineUserId: users.lineUserId, name: users.name })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.userId))
      .where(and(gt(notifications.createdAt, since), or(isNull(notifications.emailSentAt), isNull(notifications.lineSentAt))))
      .limit(limit),
  );
  const smtp = process.env.SMTP_URL;
  const lineToken = process.env.LINE_MESSAGING_ACCESS_TOKEN;
  const from = process.env.EMAIL_FROM || "Full House <no-reply@fullhouse.agency>";
  const base = (process.env.APP_URL || "http://localhost:3456").replace(/\/$/, "");
  let email = 0;
  let line = 0;
  let logged = 0;
  for (const r of rows) {
    const link = r.n.link ? (r.n.link.startsWith("http") ? r.n.link : base + r.n.link) : null;
    const text = [r.n.title, r.n.body, link].filter(Boolean).join("\n");
    const set: { emailSentAt?: Date; lineSentAt?: Date } = {};
    if (!r.n.emailSentAt) {
      try {
        if (smtp && r.email) {
          await smtpSend(smtp, from, r.email, r.n.title, text);
          email++;
        } else {
          console.log(`[outbox] email → ${r.email}: ${r.n.title}`);
          logged++;
        }
        set.emailSentAt = new Date();
      } catch (e) {
        console.error(`[outbox] email to ${r.email} failed:`, e instanceof Error ? e.message : e);
      }
    }
    if (!r.n.lineSentAt) {
      try {
        if (lineToken && r.lineUserId) {
          await linePush(lineToken, r.lineUserId, text);
          line++;
        } else if (!lineToken) {
          console.log(`[outbox] LINE → ${r.name}: ${r.n.title}`);
        }
        // no LINE account linked → nothing to send; stamp so it isn't retried
        set.lineSentAt = new Date();
      } catch (e) {
        console.error(`[outbox] LINE to ${r.name} failed:`, e instanceof Error ? e.message : e);
      }
    }
    if (set.emailSentAt || set.lineSentAt)
      await withSystem({ userId: null }, (tx) => tx.update(notifications).set(set).where(eq(notifications.id, r.n.id)));
  }
  return { pending: rows.length, email, line, logged };
}

async function linePush(token: string, to: string, text: string) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages: [{ type: "text", text: text.slice(0, 4900) }] }),
  });
  if (!res.ok) throw new Error(`LINE ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/**
 * Minimal SMTP client (no dependency): smtp://user:pass@host:587 (STARTTLS when
 * offered) or smtps://user:pass@host:465. Plain text, UTF-8, base64 body.
 */
export async function smtpSend(url: string, from: string, to: string, subject: string, text: string) {
  const u = new URL(url);
  const secure = u.protocol === "smtps:";
  const host = u.hostname;
  const port = Number(u.port || (secure ? 465 : 587));
  let sock: net.Socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
  let buf = "";
  let waiting: ((s: string) => void) | null = null;
  const onData = (d: Buffer) => {
    buf += d.toString("utf8");
    const lines = buf.split("\r\n");
    // a full reply ends with a line "NNN text" (space after the code)
    const idx = lines.findIndex((l) => /^\d{3} /.test(l));
    if (idx >= 0 && waiting) {
      const reply = lines.slice(0, idx + 1).join("\n");
      buf = lines.slice(idx + 1).join("\r\n");
      const w = waiting;
      waiting = null;
      w(reply);
    }
  };
  const attach = (s: net.Socket) => s.on("data", onData);
  attach(sock);
  const read = () =>
    new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("SMTP timeout")), 15_000);
      waiting = (s) => {
        clearTimeout(t);
        resolve(s);
      };
      onData(Buffer.alloc(0));
    });
  const cmd = async (line: string | null, expect: number) => {
    if (line !== null) sock.write(line + "\r\n");
    const r = await read();
    if (!r.startsWith(String(expect))) throw new Error(`SMTP: ${line?.split(" ")[0] ?? "greeting"} → ${r}`);
    return r;
  };
  try {
    await new Promise<void>((resolve, reject) => {
      sock.once(secure ? "secureConnect" : "connect", () => resolve());
      sock.once("error", reject);
    });
    await cmd(null, 220);
    let ehlo = await cmd("EHLO fullhouse.local", 250);
    if (!secure && /STARTTLS/i.test(ehlo)) {
      await cmd("STARTTLS", 220);
      sock.removeListener("data", onData);
      const raw = sock;
      sock = tls.connect({ socket: raw, servername: host });
      await new Promise<void>((resolve, reject) => {
        sock.once("secureConnect", () => resolve());
        sock.once("error", reject);
      });
      attach(sock);
      ehlo = await cmd("EHLO fullhouse.local", 250);
    }
    if (u.username) {
      const auth = Buffer.from(`\u0000${decodeURIComponent(u.username)}\u0000${decodeURIComponent(u.password)}`).toString("base64");
      await cmd(`AUTH PLAIN ${auth}`, 235);
    }
    const addr = (s: string) => s.match(/<([^>]+)>/)?.[1] ?? s;
    await cmd(`MAIL FROM:<${addr(from)}>`, 250);
    await cmd(`RCPT TO:<${addr(to)}>`, 250);
    await cmd("DATA", 354);
    const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
    const msg = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: =?UTF-8?B?${b64(subject)}?=`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      (b64(text).match(/.{1,76}/g) ?? []).join("\r\n"),
      ".",
    ].join("\r\n");
    await cmd(msg, 250);
    sock.write("QUIT\r\n");
  } finally {
    sock.end();
  }
}
