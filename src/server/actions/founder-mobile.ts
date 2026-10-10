"use server";
import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { payees, payouts, people, shortlistItems, shortlists, users, venueNights, venues } from "@/db/schema";
import { requireUser, withAuth, logSensitiveView } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { attempt, RuleError } from "@/server/domain/errors";
import { resolveDispute } from "@/server/domain/bookings";
import { decideJoinApplication } from "@/server/domain/applications";
import { blacklistPerson, liftBlacklist } from "@/server/domain/people";
import { notifyUsers, personUserIds, venueUserIds } from "@/server/domain/notify";
import { requireReason } from "@/server/domain/access";
import { baht, marginPct } from "@/lib/money";
import { fmtNight } from "@/lib/time";

/** Founder mobile (M1–M7) actions. Every action re-checks the founder role. */

async function founder() {
  return requireUser({ roles: ["founder"] });
}

function done() {
  revalidatePath("/admin/m", "layout");
  revalidatePath("/admin");
}

/* ───────── M3 disputes ───────── */

export async function decideDispute(bookingId: string, outcome: "attended" | "no_show", reason: string) {
  const u = await founder();
  const r = await attempt(() => resolveDispute(u, bookingId, outcome, reason));
  done();
  return r ?? { ok: true as const };
}

/* ───────── M4 applications / held sign-ups ───────── */

export async function decideApplication(appId: string, decision: "approve" | "waitlist" | "decline" | "block", note?: string | null) {
  const u = await founder();
  const r = await attempt(() => decideJoinApplication(u, appId, decision, { note: note?.trim() || null }));
  done();
  return r;
}

/* ───────── M2 low-margin sends ───────── */

async function loadItem(itemId: string) {
  return withAuth(async (tx) => {
    const [r] = await tx
      .select({
        itemId: shortlistItems.id,
        venuePrice: shortlistItems.venuePrice,
        netPay: shortlistItems.netPay,
        nickname: people.nickname,
        venueName: venues.name,
        night: venueNights.night,
        venueNightId: venueNights.id,
        pic: venues.picUserId,
        picName: users.name,
      })
      .from(shortlistItems)
      .innerJoin(shortlists, eq(shortlists.id, shortlistItems.shortlistId))
      .innerJoin(venueNights, eq(venueNights.id, shortlists.venueNightId))
      .innerJoin(venues, eq(venues.id, venueNights.venueId))
      .innerJoin(people, eq(people.id, shortlistItems.personId))
      .leftJoin(users, eq(users.id, venues.picUserId))
      .where(eq(shortlistItems.id, itemId));
    if (!r) throw new RuleError("Shortlist item not found");
    return r;
  });
}

/** "Allow": the founder accepts the margin — the PIC is told it's fine to send. */
export async function allowLowMargin(itemId: string) {
  const u = await founder();
  return attempt(async () => {
    const it = await loadItem(itemId);
    if (!it.pic) throw new RuleError("This venue has no PIC to tell");
    await withAuth((tx) =>
      notifyUsers(tx, [it.pic], {
        kind: "low_margin_allowed",
        title: `${u.name} allowed ${it.nickname} at ${it.venueName} · ${fmtNight(it.night)}`,
        body: `Venue ${baht(it.venuePrice)} / net ${baht(it.netPay)} · margin ${marginPct(it.venuePrice, it.netPay)}%. OK to send.`,
        link: `/pic/shortlists/${it.venueNightId}`,
      }),
    );
    return { ok: true as const, picName: it.picName };
  });
}

/** "Ask Nat": the PIC is asked to re-check the price. */
export async function askPicAboutMargin(itemId: string) {
  const u = await founder();
  return attempt(async () => {
    const it = await loadItem(itemId);
    if (!it.pic) throw new RuleError("This venue has no PIC to ask");
    await withAuth((tx) =>
      notifyUsers(tx, [it.pic], {
        kind: "low_margin_question",
        title: `${u.name} asks about ${it.nickname} at ${it.venueName} · ${fmtNight(it.night)}`,
        body: `Margin is ${marginPct(it.venuePrice, it.netPay)}% (venue ${baht(it.venuePrice)} / net ${baht(it.netPay)}). Can the price go up, or the net come down?`,
        link: `/pic/shortlists/${it.venueNightId}`,
      }),
    );
    return { ok: true as const, picName: it.picName };
  });
}

/* ───────── M2 blocked payouts ───────── */

export async function remindPayee(payoutId: string) {
  await founder();
  return attempt(async () =>
    withAuth(async (tx) => {
      const [p] = await tx
        .select({ personId: payouts.personId, net: payouts.net, reason: payouts.blockReason, nickname: people.nickname })
        .from(payouts)
        .innerJoin(people, eq(people.id, payouts.personId))
        .where(eq(payouts.id, payoutId));
      if (!p) throw new RuleError("Payout not found");
      const ids = await personUserIds(tx, p.personId);
      if (!ids.length) throw new RuleError(`${p.nickname} has no app account to remind`);
      await notifyUsers(tx, ids, {
        kind: "payee_reminder",
        title: `ยังโอนเงิน ${baht(p.net)} ไม่ได้ · ข้อมูลรับเงินยังไม่ครบ`,
        body: p.reason ? `ขาด: ${p.reason}` : "กรอกข้อมูลรับเงินให้ครบเพื่อรับเงิน",
        link: "/kol/profile",
      });
      return { ok: true as const };
    }),
  );
}

export async function holdPayout(payoutId: string, reason?: string | null) {
  const u = await founder();
  return attempt(async () => {
    const why = requireReason(reason || "Founder hold from the inbox", "a hold");
    await withAuth(
      async (tx) => {
        const [p] = await tx.select({ status: payouts.status }).from(payouts).where(eq(payouts.id, payoutId));
        if (!p) throw new RuleError("Payout not found");
        if (p.status === "paid" || p.status === "part_paid") throw new RuleError("Already paid");
        await tx.update(payouts).set({ status: "on_hold", holdReason: why, heldBy: u.id }).where(eq(payouts.id, payoutId));
      },
      { reason: why },
    );
    done();
    return { ok: true as const };
  });
}

/** UNDO for a hold placed from the inbox → back to blocked (the payee details are still missing). */
export async function undoHoldPayout(payoutId: string) {
  await founder();
  return attempt(async () => {
    await withAuth(
      async (tx) => {
        const [p] = await tx.select({ status: payouts.status }).from(payouts).where(eq(payouts.id, payoutId));
        if (!p || p.status !== "on_hold") throw new RuleError("Not on hold");
        await tx.update(payouts).set({ status: "blocked", holdReason: null, heldBy: null }).where(eq(payouts.id, payoutId));
      },
      { reason: "Undo hold" },
    );
    done();
    return { ok: true as const };
  });
}

/* ───────── M2 venues without slots ───────── */

export async function nudgeVenues(night: string, venueIds: string[]) {
  await founder();
  return attempt(async () =>
    withAuth(async (tx) => {
      const vs = venueIds.length ? await tx.select({ id: venues.id, name: venues.name, pic: venues.picUserId }).from(venues).where(inArray(venues.id, venueIds)) : [];
      let venueUsers = 0;
      let pics = 0;
      for (const v of vs) {
        const ids = await venueUserIds(tx, v.id);
        venueUsers += ids.length;
        if (v.pic) pics++;
        await notifyUsers(tx, ids, {
          kind: "slots_reminder",
          title: `Set your open slots for ${fmtNight(night)}`,
          body: "Full House can't send a shortlist until the night's slots are set. Please add them by 20:00.",
          link: "/venue",
        });
        await notifyUsers(tx, [v.pic], {
          kind: "slots_reminder",
          title: `${v.name} has no slots for ${fmtNight(night)}`,
          body: "Please chase the venue for its open slots (needed by 20:00).",
        });
      }
      if (!venueUsers && !pics) throw new RuleError("No venue users or PIC to nudge — enter the slots for them");
      return { ok: true as const, venueUsers, pics };
    }),
  );
}

/* ───────── M6 person: ID / bank book, blacklist ───────── */

/** Logs the view (ID copy + bank book) and returns short-lived links. */
export async function viewPayeeDocs(personId: string) {
  const u = await founder();
  return attempt(async () =>
    withAuth(async (tx) => {
      const [y] = await tx.select({ id: payees.idCopyFileId, bank: payees.bankBookFileId }).from(payees).where(eq(payees.personId, personId));
      await logSensitiveView(tx, u.id, personId, "view_id_copy");
      await logSensitiveView(tx, u.id, personId, "view_bank_book");
      return {
        idCopy: fileUrl(y?.id ?? null, { ttlSec: 300 }),
        bankBook: fileUrl(y?.bank ?? null, { ttlSec: 300 }),
      };
    }),
  );
}

export async function blacklistFromPhone(personId: string, reason: string) {
  const u = await founder();
  const r = await attempt(() => blacklistPerson(u, personId, reason));
  done();
  revalidatePath(`/admin/m/people/${personId}`);
  return r;
}

export async function liftBlacklistFromPhone(personId: string, reason: string) {
  const u = await founder();
  const r = await attempt(() => liftBlacklist(u, personId, reason));
  done();
  revalidatePath(`/admin/m/people/${personId}`);
  return r ?? { ok: true as const };
}
