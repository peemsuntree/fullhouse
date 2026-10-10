import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  accessLog,
  bookings,
  holidays,
  payees,
  payments,
  payoutLines,
  payouts,
  people,
  settings,
  venueNights,
  venues,
  whtCertificates,
} from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { decrypt, encrypt } from "@/server/crypto";
import { fromSatang, toSatang, type Money } from "@/lib/money";
import {
  beYear,
  certNumber,
  formLabel,
  grossForNet,
  namesMatch,
  payByDate,
  payoutBlockReason,
  payoutDelta,
  planNetting,
  signedWht,
  splitPayment,
  whtFormFor,
  type WhtRule,
} from "@/lib/tax";
import { addDays, bkkToday, businessNight, fmtNight, lockAt, monthOf, type ISODate } from "@/lib/time";
import { assertFounder, requireReason } from "./access";
import { RuleError } from "./errors";
import { notifyUsers, personUserIds } from "./notify";
import { nextNumber } from "./numbering";

/**
 * Payouts — one per KOL per night, released when the night locks.
 * OWNED BY THE MONEY BUILD.
 *
 *  - lockDueNights(now): locks every venue night past its lock time
 *    (04:00 next morning, or check-out + 30 min if later — settings) and builds
 *    that night's payouts. Also catches up locked nights whose attended
 *    bookings aren't in a payout yet. Idempotent.
 *  - A payout's gross = sum of net pay on the person's Attended bookings that
 *    night (disputed excluded until decided; no net pay → no payout).
 *    WHT 3% via lib/tax.ts. Due on pay_by = night + pay day offset, past holidays.
 *  - onAttendanceChanged(tx, bookingId, actorId): status changed after lock.
 *    Unpaid → the payout is rebuilt. Paid (or part paid) → an adjustment payout:
 *    top-up when underpaid; negative when overpaid, which is netted off the
 *    person's next payout when it is paid (never below zero).
 *  - markPaid: payments (part payments carry pro-rata WHT) + one 50 ทวิ per
 *    payment with WHT, numbered BE-year/4 digits at issue, line number in that
 *    month's filing for the form, payee snapshot encrypted.
 */

/** uuid[] parameter for `= any(...)` */
export function uuidArray(ids: string[]) {
  return sql`array[${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )}]::uuid[]`;
}

/* ───────────── settings ───────────── */

export async function moneyRules(tx: Tx) {
  const [s] = await tx.select().from(settings).where(eq(settings.id, 1));
  const wht: WhtRule = { rate: Number(s?.whtRate ?? 0.03), threshold: Number(s?.whtThreshold ?? 0) };
  return {
    wht,
    payDayOffset: s?.payDayOffset ?? 1,
    lockHour: s?.nightLockHour ?? 4,
    afterCheckout: s?.lockAfterCheckoutMinutes ?? 30,
    cutoff: s?.nightCutoffHour ?? 6,
    incomeLine: s?.incomeLine ?? 5,
  };
}
type Rules = Awaited<ReturnType<typeof moneyRules>>;

async function holidayList(tx: Tx, from: ISODate) {
  const rows = await tx
    .select({ d: holidays.date })
    .from(holidays)
    .where(and(gte(holidays.date, from), lt(holidays.date, addDays(from, 120))));
  return rows.map((r) => r.d);
}

/* ───────────── readiness ───────────── */

export type Readiness = { missing: string[]; payeeType: "individual" | "company" };

/** Live payee readiness (missing details) — never returns the details themselves. */
export async function payeeReadiness(tx: Tx, personIds: string[]): Promise<Map<string, Readiness>> {
  const out = new Map<string, Readiness>();
  if (!personIds.length) return out;
  const rows = await tx.execute<{ person_id: string; missing: string[] | null; payee_type: "individual" | "company" | null }>(
    sql`select person_id, missing, payee_type from payee_readiness where person_id = any(${uuidArray(personIds)})`,
  );
  const names = await tx
    .select({ personId: payees.personId, legal: payees.legalNameEnc, account: payees.accountNameEnc, accountNo: payees.accountNoEnc })
    .from(payees)
    .where(inArray(payees.personId, personIds));
  const mismatch = new Set(
    names.filter((n) => n.accountNo && n.legal && n.account && !namesMatch(decrypt(n.legal), decrypt(n.account))).map((n) => n.personId),
  );
  const hasPayee = new Set(names.map((n) => n.personId));
  for (const r of rows) {
    const missing = hasPayee.has(r.person_id) ? [...(r.missing ?? [])] : ["no_payee"];
    if (mismatch.has(r.person_id)) missing.push("name_mismatch");
    out.set(r.person_id, { missing, payeeType: r.payee_type ?? "individual" });
  }
  return out;
}

function statusFor(gross: Money, ready: Readiness | undefined, prev?: { status: string; holdReason: string | null }) {
  if (toSatang(gross) < 0) return { status: "due" as const, blockReason: null };
  if (prev?.status === "on_hold") return { status: "on_hold" as const, blockReason: null };
  const reason = payoutBlockReason(ready?.missing ?? ["no_payee"]);
  return reason ? { status: "blocked" as const, blockReason: reason } : { status: "due" as const, blockReason: null };
}

/* ───────────── build ───────────── */

type Ctx = { rules: Rules; holidays: ISODate[]; ready: Map<string, Readiness>; actorId: string | null };

/**
 * Bring one person's payouts for one night in line with their bookings.
 * Ledger rule: per booking, target pay (net pay when Attended on a locked night,
 * else 0) minus lines on payouts that already have payments → what's owed now.
 */
async function syncPersonNight(tx: Tx, personId: string, night: ISODate, ctx: Ctx) {
  const bs = await tx
    .select({ id: bookings.id, status: bookings.status, netPay: bookings.netPay })
    .from(bookings)
    .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
    .where(and(eq(bookings.personId, personId), eq(bookings.night, night), sql`${venueNights.lockedAt} is not null`));
  const target = bs.map((b) => ({ bookingId: b.id, amount: b.status === "attended" && toSatang(b.netPay) > 0 ? b.netPay : "0" }));

  const ps = await tx
    .select()
    .from(payouts)
    .where(and(eq(payouts.personId, personId), eq(payouts.night, night)))
    .orderBy(asc(payouts.createdAt))
    .for("update");
  const ids = ps.map((p) => p.id);
  const paidRows = ids.length
    ? await tx.select({ payoutId: payments.payoutId }).from(payments).where(inArray(payments.payoutId, ids))
    : [];
  const settledIds = new Set(paidRows.map((r) => r.payoutId));
  const lines = ids.length ? await tx.select().from(payoutLines).where(inArray(payoutLines.payoutId, ids)) : [];
  const settledLines = lines.filter((l) => settledIds.has(l.payoutId)).map((l) => ({ bookingId: l.bookingId, amount: l.amount }));
  const delta = payoutDelta(target, settledLines);
  const gross = fromSatang(delta.reduce((s, l) => s + toSatang(l.amount), 0));

  const regular = ps.find((p) => p.kind === "regular");
  const unsettledAdj = ps.filter((p) => p.kind === "adjustment" && !settledIds.has(p.id));
  // unpaid adjustments are recomputed from scratch
  if (unsettledAdj.length) {
    await tx.delete(payoutLines).where(inArray(payoutLines.payoutId, unsettledAdj.map((p) => p.id)));
    await tx.delete(payouts).where(inArray(payouts.id, unsettledAdj.map((p) => p.id)));
  }
  const ready = ctx.ready.get(personId);
  const payBy = payByDate(night, ctx.rules.payDayOffset, ctx.holidays);
  const w = signedWht(gross, ctx.rules.wht);

  if (!regular || !settledIds.has(regular.id)) {
    // nothing paid yet for this night → (re)build the regular payout in place
    if (regular) await tx.delete(payoutLines).where(eq(payoutLines.payoutId, regular.id));
    if (toSatang(gross) <= 0) {
      if (regular) await tx.delete(payouts).where(eq(payouts.id, regular.id));
      return { action: regular ? ("removed" as const) : ("none" as const) };
    }
    const st = statusFor(gross, ready, regular ?? undefined);
    let id = regular?.id;
    if (regular) {
      await tx
        .update(payouts)
        .set({ gross: w.gross, wht: w.wht, net: w.net, status: st.status, blockReason: st.blockReason, updatedAt: new Date() })
        .where(eq(payouts.id, regular.id));
    } else {
      const [row] = await tx
        .insert(payouts)
        .values({ personId, night, kind: "regular", gross: w.gross, wht: w.wht, net: w.net, payBy, status: st.status, blockReason: st.blockReason })
        .returning({ id: payouts.id });
      id = row.id;
    }
    await tx.insert(payoutLines).values(delta.map((l) => ({ payoutId: id!, bookingId: l.bookingId, amount: l.amount })));
    return { action: regular ? ("rebuilt" as const) : ("created" as const) };
  }

  // the night was (part) paid → adjustment for the difference
  if (toSatang(gross) === 0) return { action: "none" as const };
  const st = statusFor(gross, ready);
  const today = bkkToday();
  const [adj] = await tx
    .insert(payouts)
    .values({
      personId,
      night,
      kind: "adjustment",
      adjustsPayoutId: regular.id,
      gross: w.gross,
      wht: w.wht,
      net: w.net,
      payBy: toSatang(gross) > 0 ? payByDate(today, 0, ctx.holidays) : today,
      status: st.status,
      blockReason: st.blockReason,
      note: toSatang(gross) > 0 ? "Top-up · underpaid after a change to a locked night" : "Overpaid · comes off the next payout",
    })
    .returning({ id: payouts.id });
  await tx.insert(payoutLines).values(delta.map((l) => ({ payoutId: adj.id, bookingId: l.bookingId, amount: l.amount })));
  return { action: toSatang(gross) > 0 ? ("topup" as const) : ("clawback" as const) };
}

async function makeCtx(tx: Tx, personIds: string[], actorId: string | null): Promise<Ctx> {
  const rules = await moneyRules(tx);
  return { rules, holidays: await holidayList(tx, addDays(bkkToday(), -60)), ready: await payeeReadiness(tx, personIds), actorId };
}

/** Build (or rebuild) every payout for a night. Only bookings on locked venue nights count. */
export async function buildPayoutsForNight(tx: Tx, night: ISODate, actorId: string | null = null) {
  const rows = await tx.execute<{ person_id: string }>(sql`
    select distinct b.person_id from bookings b join venue_nights n on n.id = b.venue_night_id
    where b.night = ${night} and n.locked_at is not null and b.status = 'attended' and coalesce(b.net_pay, 0) > 0
    union
    select distinct person_id from payouts where night = ${night}`);
  const ids = rows.map((r) => r.person_id);
  const ctx = await makeCtx(tx, ids, actorId);
  const counts: Record<string, number> = {};
  for (const pid of ids) {
    const r = await syncPersonNight(tx, pid, night, ctx);
    counts[r.action] = (counts[r.action] ?? 0) + 1;
  }
  return counts;
}

/** Re-check payee readiness on open payouts (details fixed → due; removed → blocked). */
export async function refreshOpenPayouts(tx: Tx, personIds?: string[]) {
  const open = await tx
    .select({ id: payouts.id, personId: payouts.personId, gross: payouts.gross, status: payouts.status, blockReason: payouts.blockReason })
    .from(payouts)
    .where(and(inArray(payouts.status, ["due", "blocked"]), personIds?.length ? inArray(payouts.personId, personIds) : undefined));
  const ready = await payeeReadiness(tx, [...new Set(open.map((p) => p.personId))]);
  let changed = 0;
  for (const p of open) {
    const st = statusFor(p.gross, ready.get(p.personId));
    if (st.status !== p.status || st.blockReason !== p.blockReason) {
      await tx.update(payouts).set({ status: st.status, blockReason: st.blockReason, updatedAt: new Date() }).where(eq(payouts.id, p.id));
      changed++;
    }
  }
  return changed;
}

/**
 * Night lock job. Locks every venue night whose lock time has passed, then
 * builds payouts for those nights and for any locked night with attended
 * bookings not yet in a payout. Safe to run as often as you like.
 */
export async function lockDueNights(now: Date = new Date(), actorId: string | null = null) {
  return withSystem({ userId: actorId, reason: "night lock" }, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(780001)`);
    const rules = await moneyRules(tx);
    const cand = await tx
      .select({ id: venueNights.id, night: venueNights.night, checkOut: venueNights.checkOut, defaultCheckOut: venues.defaultCheckOut })
      .from(venueNights)
      .innerJoin(venues, eq(venues.id, venueNights.venueId))
      .where(and(isNull(venueNights.lockedAt), sql`${venueNights.night} <= ${businessNight(now, rules.cutoff)}`));
    const nights = new Set<ISODate>();
    let locked = 0;
    for (const n of cand) {
      const at = lockAt(n.night, n.checkOut ?? n.defaultCheckOut, rules.lockHour, rules.afterCheckout);
      if (at.getTime() > now.getTime()) continue;
      await tx.update(venueNights).set({ lockedAt: at }).where(eq(venueNights.id, n.id));
      nights.add(n.night);
      locked++;
    }
    // catch up: locked nights with attended pay not yet in any payout
    const missing = await tx.execute<{ night: string }>(sql`
      select distinct b.night::text as night from bookings b join venue_nights n on n.id = b.venue_night_id
      where n.locked_at is not null and b.status = 'attended' and coalesce(b.net_pay, 0) > 0
        and not exists (select 1 from payout_lines l where l.booking_id = b.id)`);
    for (const m of missing) nights.add(m.night);
    const built: Record<string, Record<string, number>> = {};
    for (const night of [...nights].sort()) built[night] = await buildPayoutsForNight(tx, night, actorId);
    const refreshed = await refreshOpenPayouts(tx);
    return { locked, nights: [...nights].sort(), built, refreshed };
  });
}

/**
 * Called by bookings.ts after a booking's status changes (dispute decided,
 * correction on a locked night). Runs inside the caller's system transaction.
 */
export async function onAttendanceChanged(tx: Tx, bookingId: string, actorId: string): Promise<void> {
  const [r] = await tx
    .select({ personId: bookings.personId, night: bookings.night, nightId: venueNights.id, lockedAt: venueNights.lockedAt, checkOut: venueNights.checkOut, defaultCheckOut: venues.defaultCheckOut })
    .from(bookings)
    .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
    .innerJoin(venues, eq(venues.id, bookings.venueId))
    .where(eq(bookings.id, bookingId));
  if (!r) return;
  if (!r.lockedAt) {
    const rules = await moneyRules(tx);
    const at = lockAt(r.night, r.checkOut ?? r.defaultCheckOut, rules.lockHour, rules.afterCheckout);
    if (at.getTime() > Date.now()) return; // not locked yet — the lock job builds the payout
    await tx.update(venueNights).set({ lockedAt: at }).where(eq(venueNights.id, r.nightId));
  }
  const ctx = await makeCtx(tx, [r.personId], actorId);
  await syncPersonNight(tx, r.personId, r.night, ctx);
}

/* ───────────── pay ───────────── */

async function remaining(tx: Tx, ids: string[]) {
  const m = new Map<string, { gross: number; wht: number }>();
  if (!ids.length) return m;
  const rows = await tx
    .select({ payoutId: payments.payoutId, gross: sql<string>`sum(${payments.gross})`, wht: sql<string>`sum(${payments.wht})` })
    .from(payments)
    .where(inArray(payments.payoutId, ids))
    .groupBy(payments.payoutId);
  for (const r of rows) m.set(r.payoutId, { gross: toSatang(r.gross), wht: toSatang(r.wht) });
  return m;
}

/** Payee snapshot (legal name, tax ID, address) for the certificate, encrypted. */
async function payeeSnapshot(tx: Tx, personId: string) {
  const [p] = await tx.select().from(payees).where(eq(payees.personId, personId));
  return {
    payeeType: (p?.payeeType ?? "individual") as "individual" | "company",
    enc: encrypt(
      JSON.stringify({
        legalName: decrypt(p?.legalNameEnc) ?? "",
        taxId: decrypt(p?.taxIdEnc) ?? "",
        address: decrypt(p?.addressEnc) ?? "",
        payeeType: p?.payeeType ?? "individual",
      }),
    ),
  };
}

async function issueCertificate(
  tx: Tx,
  o: { paymentId: string; personId: string; paidAt: ISODate; gross: string; wht: string; incomeLine: number },
) {
  const year = Number(o.paidAt.slice(0, 4));
  const be = beYear(year);
  const seq = await nextNumber(tx, `WHT-${be}`);
  const snap = await payeeSnapshot(tx, o.personId);
  const form = whtFormFor(snap.payeeType);
  const filingMonth = monthOf(o.paidAt).start;
  // line numbers follow the order of the month's filing for the form
  await tx.execute(sql`select pg_advisory_xact_lock(780002)`);
  const [{ next }] = await tx.execute<{ next: number }>(
    sql`select coalesce(max(line_no), 0) + 1 as next from wht_certificates where filing_month = ${filingMonth} and form = ${form}`,
  );
  const [c] = await tx
    .insert(whtCertificates)
    .values({
      paymentId: o.paymentId,
      personId: o.personId,
      number: certNumber(be, seq),
      yearBe: be,
      seq,
      form,
      filingMonth,
      lineNo: Number(next),
      incomeLine: o.incomeLine,
      amountPaid: o.gross,
      tax: o.wht,
      payeeSnapshotEnc: snap.enc,
    })
    .returning();
  return c;
}

export type MarkPaidInput = { paidAt: ISODate; transferRef: string; slipFileId?: string | null; amount?: string | null };

/**
 * Record payment of one or more payouts (one bank transfer per person).
 * `amount` (net actually transferred) only for a single payout → part payment.
 * Open overpayments (negative adjustments) of the same person are netted off.
 */
export async function markPaid(u: AuthUser, payoutIds: string[], input: MarkPaidInput) {
  assertFounder(u);
  const ids = [...new Set(payoutIds)];
  if (!ids.length) throw new RuleError("Select at least one payout.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidAt)) throw new RuleError("Payment date is required.");
  if (input.paidAt > bkkToday()) throw new RuleError("Payment date can't be in the future.");
  const ref = input.transferRef.trim();
  if (!ref) throw new RuleError("Transfer reference is required.");
  if (input.amount != null && input.amount !== "" && ids.length !== 1) throw new RuleError("A part payment is for one payout at a time.");
  const partNet = input.amount != null && input.amount !== "" ? Number(input.amount) : null;
  if (partNet !== null && !(partNet > 0)) throw new RuleError("Amount must be more than 0.");

  return withSystem({ userId: u.id, reason: `payment · ${ref}` }, async (tx) => {
    const rules = await moneyRules(tx);
    const rows = await tx.select().from(payouts).where(inArray(payouts.id, ids)).for("update");
    if (rows.length !== ids.length) throw new RuleError("Payout not found.");
    const nick = new Map(
      (await tx.select({ id: people.id, n: people.nickname }).from(people).where(inArray(people.id, rows.map((r) => r.personId)))).map((p) => [p.id, p.n]),
    );
    const ready = await payeeReadiness(tx, [...new Set(rows.map((r) => r.personId))]);
    for (const p of rows) {
      const who = nick.get(p.personId) ?? "payee";
      if (toSatang(p.gross) <= 0) throw new RuleError(`${who}: an overpayment comes off their next payout automatically.`);
      if (p.status === "paid") throw new RuleError(`${who} · ${p.night} is already paid.`);
      if (p.status === "on_hold") throw new RuleError(`${who} · ${p.night} is on hold — release it first.`);
      const reason = payoutBlockReason(ready.get(p.personId)?.missing);
      if (reason) throw new RuleError(`${who} can't be paid yet: ${reason}.`);
    }
    const done = await remaining(tx, ids);
    const byPerson = new Map<string, typeof rows>();
    for (const p of rows) byPerson.set(p.personId, [...(byPerson.get(p.personId) ?? []), p]);

    const certs: { number: string; form: string; person: string }[] = [];
    let total = 0;
    let count = 0;
    for (const [personId, list] of byPerson) {
      list.sort((a, b) => (a.night < b.night ? -1 : a.night > b.night ? 1 : 0));
      const positives = list.map((p) => {
        const paid = done.get(p.id) ?? { gross: 0, wht: 0 };
        const remG = fromSatang(toSatang(p.gross) - paid.gross);
        const remW = fromSatang(toSatang(p.wht) - paid.wht);
        const payG = partNet !== null ? grossForNet(remG, remW, partNet.toFixed(2)) : remG;
        const s = splitPayment(remG, remW, payG);
        return { id: p.id, gross: s.gross, wht: s.wht, remG };
      });
      if (positives.some((p) => toSatang(p.gross) <= 0)) throw new RuleError("Nothing left to pay on that payout.");
      // open overpayments for this person (oldest first)
      const negs = await tx
        .select()
        .from(payouts)
        .where(and(eq(payouts.personId, personId), sql`${payouts.gross} < 0`, inArray(payouts.status, ["due", "part_paid"])))
        .orderBy(asc(payouts.night), asc(payouts.createdAt))
        .for("update");
      const negDone = await remaining(tx, negs.map((n) => n.id));
      const plan = planNetting(
        positives,
        negs.map((n) => {
          const d = negDone.get(n.id) ?? { gross: 0, wht: 0 };
          return { id: n.id, remGross: fromSatang(toSatang(n.gross) - d.gross), remWht: fromSatang(toSatang(n.wht) - d.wht) };
        }),
      );
      const paymentIds = new Map<string, string>();
      for (const pm of plan.payments) {
        const [row] = await tx
          .insert(payments)
          .values({
            payoutId: pm.payoutId,
            paidAt: input.paidAt,
            gross: pm.gross,
            wht: pm.wht,
            amount: pm.amount,
            transferRef: ref,
            slipFileId: input.slipFileId ?? null,
            createdBy: u.id,
          })
          .returning({ id: payments.id });
        paymentIds.set(pm.payoutId, row.id);
        count++;
      }
      // statuses
      const touched = plan.payments.map((p) => p.payoutId);
      const after = await remaining(tx, touched);
      const all = [...list, ...negs];
      for (const id of touched) {
        const p = all.find((x) => x.id === id)!;
        const a = after.get(id) ?? { gross: 0, wht: 0 };
        const left = toSatang(p.gross) - a.gross;
        await tx.update(payouts).set({ status: left === 0 ? "paid" : "part_paid", updatedAt: new Date() }).where(eq(payouts.id, id));
      }
      // one 50 ทวิ per payment with WHT (after netting)
      for (const c of plan.certs) {
        if (toSatang(c.wht) <= 0 || toSatang(c.gross) <= 0) continue;
        const cert = await issueCertificate(tx, {
          paymentId: paymentIds.get(c.payoutId)!,
          personId,
          paidAt: input.paidAt,
          gross: c.gross,
          wht: c.wht,
          incomeLine: rules.incomeLine,
        });
        certs.push({ number: cert.number, form: formLabel(cert.form), person: nick.get(personId) ?? "" });
      }
      total += toSatang(plan.transfer);
      const nights = list.map((p) => fmtNight(p.night, "th")).join(", ");
      await notifyUsers(tx, await personUserIds(tx, personId), {
        kind: "payment_sent",
        title: `โอนเงินแล้ว ฿${(toSatang(plan.transfer) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        body: `ค่าตัวคืน ${nights} · หักภาษี ณ ที่จ่าย 3% · หนังสือรับรอง 50 ทวิ ดาวน์โหลดได้ในแอป`,
        link: "/kol/earnings",
      });
    }
    return { payments: count, transfer: fromSatang(total), certs };
  });
}

/* ───────────── hold ───────────── */

export async function holdPayout(u: AuthUser, payoutId: string, reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "holding a payout");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const [p] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).for("update");
    if (!p) throw new RuleError("Payout not found.");
    if (p.status === "paid") throw new RuleError("Already paid — a change now makes an adjustment instead.");
    await tx.update(payouts).set({ status: "on_hold", holdReason: why, heldBy: u.id, updatedAt: new Date() }).where(eq(payouts.id, payoutId));
  });
}

export async function releasePayout(u: AuthUser, payoutId: string) {
  assertFounder(u);
  return withSystem({ userId: u.id, reason: "released hold" }, async (tx) => {
    const [p] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).for("update");
    if (!p) throw new RuleError("Payout not found.");
    if (p.status !== "on_hold") throw new RuleError("Not on hold.");
    const paid = (await remaining(tx, [p.id])).get(p.id);
    if (paid && paid.gross) {
      await tx.update(payouts).set({ status: "part_paid", holdReason: null, heldBy: null, updatedAt: new Date() }).where(eq(payouts.id, p.id));
      return;
    }
    const ready = await payeeReadiness(tx, [p.personId]);
    const st = statusFor(p.gross, ready.get(p.personId));
    await tx
      .update(payouts)
      .set({ status: st.status, blockReason: st.blockReason, holdReason: null, heldBy: null, updatedAt: new Date() })
      .where(eq(payouts.id, p.id));
  });
}

/* ───────────── pay run (read, as the founder under RLS) ───────────── */

export type PayRunRow = {
  id: string;
  personId: string;
  nickname: string;
  legalName: string | null;
  night: ISODate;
  payBy: ISODate;
  kind: "regular" | "adjustment" | "disputed";
  venues: string;
  gross: string;
  wht: string;
  net: string;
  /** still to pay (gross / net) */
  remGross: string;
  remNet: string;
  status: "due" | "blocked" | "on_hold" | "part_paid" | "paid" | "disputed";
  reason: string | null;
  form: "pnd3" | "pnd53";
  bank: string;
  note: string | null;
  /** open overpayment netted off this person's next payout (negative) */
  netOff: string;
  paidAt: ISODate | null;
  certNumbers: string[];
};

export function bankLabel(r: { bank: string | null; account_last4: string | null; prompt_pay_last4: string | null }) {
  if (r.bank && r.account_last4) return `${r.bank} •••${r.account_last4}`;
  if (r.prompt_pay_last4) return `PromptPay •••${r.prompt_pay_last4}`;
  return "—";
}

/**
 * Everything the pay run shows: open payouts (due, blocked, on hold, part paid),
 * disputed bookings on locked nights (no payout until decided) and payouts paid
 * in the last few days. Readiness is live. Legal names are decrypted for founders
 * and the view is logged.
 */
export async function payRunData(tx: Tx, u: AuthUser, opts: { paidDays?: number } = {}) {
  const since = addDays(bkkToday(), -(opts.paidDays ?? 3));
  const rows = await tx
    .select({ p: payouts, nickname: people.nickname })
    .from(payouts)
    .innerJoin(people, eq(people.id, payouts.personId))
    .where(sql`${payouts.status} in ('due','blocked','on_hold','part_paid') or (${payouts.status} = 'paid' and ${payouts.updatedAt} >= ${since}::date)`)
    .orderBy(asc(payouts.night), asc(people.nickname));
  const ids = rows.map((r) => r.p.id);
  const venueRows = ids.length
    ? await tx.execute<{ payout_id: string; names: string }>(sql`
        select l.payout_id, string_agg(distinct v.name, ', ') as names from payout_lines l
        join bookings b on b.id = l.booking_id join venues v on v.id = b.venue_id
        where l.payout_id = any(${uuidArray(ids)}) group by l.payout_id`)
    : [];
  const venueOf = new Map(venueRows.map((r) => [r.payout_id, r.names]));
  const paidRows = ids.length
    ? await tx
        .select({
          payoutId: payments.payoutId,
          gross: sql<string>`sum(${payments.gross})`,
          wht: sql<string>`sum(${payments.wht})`,
          last: sql<string>`max(${payments.paidAt})::text`,
          certs: sql<string[]>`array_remove(array_agg(${whtCertificates.number}), null)`,
        })
        .from(payments)
        .leftJoin(whtCertificates, eq(whtCertificates.paymentId, payments.id))
        .where(inArray(payments.payoutId, ids))
        .groupBy(payments.payoutId)
    : [];
  const paidOf = new Map(paidRows.map((r) => [r.payoutId, r]));

  // disputed bookings on locked nights — nothing is paid until a founder decides
  const disputed = await tx
    .select({ b: bookings, nickname: people.nickname, venue: venues.name })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .innerJoin(venues, eq(venues.id, bookings.venueId))
    .innerJoin(venueNights, eq(venueNights.id, bookings.venueNightId))
    .where(and(eq(bookings.status, "disputed"), sql`${venueNights.lockedAt} is not null`, sql`coalesce(${bookings.netPay},0) > 0`));

  const personIds = [...new Set([...rows.map((r) => r.p.personId), ...disputed.map((d) => d.b.personId)])];
  const ready = new Map<string, { missing: string[]; payee_type: string | null; bank: string | null; account_last4: string | null; prompt_pay_last4: string | null }>();
  const legal = new Map<string, string | null>();
  if (personIds.length) {
    const arr = uuidArray(personIds);
    const rr = await tx.execute<{ person_id: string; missing: string[] | null; payee_type: string | null; bank: string | null; account_last4: string | null; prompt_pay_last4: string | null }>(
      sql`select person_id, missing, payee_type, bank, account_last4, prompt_pay_last4 from payee_readiness where person_id = any(${arr})`,
    );
    const pay = await tx
      .select({ personId: payees.personId, legal: payees.legalNameEnc, account: payees.accountNameEnc, accountNo: payees.accountNoEnc })
      .from(payees)
      .where(inArray(payees.personId, personIds));
    const payeeOf = new Map(pay.map((p) => [p.personId, p]));
    for (const r of rr) {
      const p = payeeOf.get(r.person_id);
      const missing = p ? [...(r.missing ?? [])] : ["no_payee"];
      const ln = p ? decrypt(p.legal) : null;
      if (p?.accountNo && ln && p.account && !namesMatch(ln, decrypt(p.account))) missing.push("name_mismatch");
      ready.set(r.person_id, { ...r, missing });
      legal.set(r.person_id, ln);
    }
    if (pay.length) await tx.insert(accessLog).values({ userId: u.id, kind: "view_payee", detail: `pay run · legal names of ${pay.length} payees` });
  }

  // open overpayments per person
  const netOff = new Map<string, number>();
  for (const r of rows) {
    if (toSatang(r.p.gross) >= 0 || r.p.status === "paid") continue;
    const paid = paidOf.get(r.p.id);
    const rem = toSatang(r.p.net) - (paid ? toSatang(paid.gross) - toSatang(paid.wht) : 0);
    netOff.set(r.p.personId, (netOff.get(r.p.personId) ?? 0) + rem);
  }

  const out: PayRunRow[] = rows.map(({ p, nickname }) => {
    const paid = paidOf.get(p.id);
    const remG = toSatang(p.gross) - (paid ? toSatang(paid.gross) : 0);
    const remW = toSatang(p.wht) - (paid ? toSatang(paid.wht) : 0);
    const rd = ready.get(p.personId);
    let status = p.status as PayRunRow["status"];
    let reason: string | null = p.status === "on_hold" ? p.holdReason : null;
    if ((status === "due" || status === "blocked") && toSatang(p.gross) > 0) {
      reason = payoutBlockReason(rd?.missing ?? ["no_payee"]);
      status = reason ? "blocked" : "due";
    }
    if (status === "part_paid") {
      const r2 = payoutBlockReason(rd?.missing ?? ["no_payee"]);
      if (r2) reason = r2;
    }
    return {
      id: p.id,
      personId: p.personId,
      nickname,
      legalName: legal.get(p.personId) ?? null,
      night: p.night,
      payBy: p.payBy,
      kind: p.kind,
      venues: venueOf.get(p.id) ?? "—",
      gross: p.gross,
      wht: p.wht,
      net: p.net,
      remGross: fromSatang(remG),
      remNet: fromSatang(remG - remW),
      status,
      reason,
      form: whtFormFor((rd?.payee_type as "individual" | "company") ?? "individual"),
      bank: rd ? bankLabel(rd) : "—",
      note: p.note,
      netOff: fromSatang(netOff.get(p.personId) ?? 0),
      paidAt: paid?.last ?? null,
      certNumbers: paid?.certs ?? [],
    };
  });
  for (const d of disputed) {
    const rd = ready.get(d.b.personId);
    const w = signedWht(d.b.netPay ?? "0");
    out.push({
      id: `disputed:${d.b.id}`,
      personId: d.b.personId,
      nickname: d.nickname,
      legalName: legal.get(d.b.personId) ?? null,
      night: d.b.night,
      payBy: d.b.night,
      kind: "disputed",
      venues: d.venue,
      gross: w.gross,
      wht: w.wht,
      net: w.net,
      remGross: w.gross,
      remNet: w.net,
      status: "disputed",
      reason: "Disputed — decide it first",
      form: whtFormFor((rd?.payee_type as "individual" | "company") ?? "individual"),
      bank: rd ? bankLabel(rd) : "—",
      note: null,
      netOff: "0.00",
      paidAt: null,
      certNumbers: [],
    });
  }
  return out;
}

/** Account details for the bank transfer list (founders only; logged as an export by the caller). */
export async function transferDetails(tx: Tx, personIds: string[]) {
  if (!personIds.length) return new Map<string, { accountName: string; bank: string; account: string }>();
  const rows = await tx.select().from(payees).where(inArray(payees.personId, personIds));
  return new Map(
    rows.map((p) => {
      const accountNo = decrypt(p.accountNoEnc);
      const pp = decrypt(p.promptPayEnc);
      return [
        p.personId,
        {
          accountName: decrypt(p.accountNameEnc) ?? decrypt(p.legalNameEnc) ?? "",
          bank: accountNo ? (p.bank ?? "") : "PromptPay",
          account: accountNo ?? pp ?? "",
        },
      ] as const;
    }),
  );
}
