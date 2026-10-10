/**
 * Dev finance data on top of scripts/seed.ts — `pnpm tsx scripts/seed-money.ts`.
 *
 *  1. fills in the company tax ID in settings (seed leaves it blank on purpose)
 *  2. runs the night lock job → payouts for past nights
 *  3. issues invoices: Maison Noir + Sugar Ray + Neon Garden for the week before
 *      last (after_week), Velvet Room per night, Lumen's prepaid budget (+ reconcile → open refund in venue_credits)
 *  4. records receipts: a part payment on Maison Noir, Sugar Ray paid in full,
 *     one venue WHT certificate received
 *  5. pays the payouts of older nights (one transfer per night) → 50 ทวิ
 *  6. a correction after payout: one paid attended booking set to no-show →
 *     negative adjustment that comes off that KOL's next payout
 * Safe to re-run: each step skips when its data already exists.
 */
import { config } from "dotenv";
import Module from "node:module";

config({ path: ".env.local", override: true });
const req = Module.createRequire(__filename);
const so = req.resolve("server-only");
req.cache[so] = { id: so, filename: so, loaded: true, exports: {} } as unknown as NodeJS.Module;

async function main() {
  const { withSystem } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { and, eq, inArray, sql } = await import("drizzle-orm");
  const { lockDueNights, markPaid, onAttendanceChanged } = await import("../src/server/domain/payouts");
  const billing = await import("../src/server/domain/billing");
  const { addDays, businessNight, weekOf } = await import("../src/lib/time");
  type AuthUser = import("../src/server/auth").AuthUser;

  const sys = <T>(fn: Parameters<typeof withSystem<T>>[1]) => withSystem<T>({ userId: null, reason: "seed-money" }, fn);
  const [peemRow] = await sys((tx) => tx.select().from(s.users).where(eq(s.users.email, "peem@fullhouse.agency")));
  if (!peemRow) throw new Error("run pnpm db:reset first");
  const peem: AuthUser = {
    id: peemRow.id,
    email: peemRow.email,
    name: peemRow.name,
    role: "founder",
    actingAs: "founder",
    alsoPic: peemRow.alsoPic,
    status: "active",
    venueId: null,
    venueRole: null,
    personId: null,
    locale: null,
    sessionId: "seed",
  };

  /* 1 · company tax ID (dev placeholder that passes the 13-digit check) */
  await sys((tx) => tx.update(s.settings).set({ taxId: "0105569012345" }).where(and(eq(s.settings.id, 1), sql`${s.settings.taxId} is null`)));
  console.log("settings: company tax ID set");

  /* 2 · lock + payouts */
  const lock = await lockDueNights(new Date(), peem.id);
  console.log("lock:", lock.locked, "nights locked ·", lock.nights.length, "nights built");

  const tonight = businessNight();
  const lastWeek = weekOf(addDays(weekOf(tonight).start, -7)); // 28 Sep – 4 Oct when tonight is 10 Oct
  const twoAgo = weekOf(addDays(lastWeek.start, -7));
  const venue = async (name: string) => (await sys((tx) => tx.select().from(s.venues).where(eq(s.venues.name, name))))[0];
  const [mn, sr, ng, vr, lu] = await Promise.all(["Maison Noir", "Sugar Ray", "Neon Garden", "Velvet Room", "Lumen"].map(venue));

  /* 3 · invoices */
  const existing = await sys((tx) => tx.select({ id: s.invoices.id }).from(s.invoices).limit(1));
  const issued: Record<string, string> = {};
  if (!existing.length) {
    const backdate = async (id: string, issueDate: string, terms: number) =>
      sys((tx) => tx.update(s.invoices).set({ issueDate, dueDate: addDays(issueDate, terms) }).where(eq(s.invoices.id, id)));
    // two weeks ago, Maison Noir (paid later in full)
    const a = await billing.issuePeriod(peem, mn.id, twoAgo.start, twoAgo.end);
    await backdate(a.id, addDays(twoAgo.end, 1), mn.termsDays);
    issued.mnOld = a.id;
    // Velvet Room per night — the oldest night is overdue
    const vrNights = await sys((tx) =>
      tx
        .selectDistinct({ night: s.bookings.night })
        .from(s.bookings)
        .where(and(eq(s.bookings.venueId, vr.id), eq(s.bookings.status, "attended"), sql`${s.bookings.night} <= ${lastWeek.end}`))
        .orderBy(s.bookings.night),
    );
    for (const [i, n] of vrNights.entries()) {
      const r = await billing.issuePeriod(peem, vr.id, n.night, n.night);
      await backdate(r.id, addDays(n.night, 1), vr.termsDays);
      if (i === 0) issued.vrOld = r.id;
    }
    // last week: Maison Noir, Sugar Ray, Neon Garden
    for (const [k, v] of [["mn", mn], ["sr", sr], ["ng", ng]] as const) {
      const r = await billing.issuePeriod(peem, v.id, lastWeek.start, lastWeek.end);
      await backdate(r.id, addDays(lastWeek.end, 1), v.termsDays);
      issued[k] = r.id;
    }
    // Lumen prepaid: last week's budget (issued before the week) → reconcile; this week's budget
    const lb = await billing.createPrepaidInvoice(peem, lu.id, lastWeek.start);
    const lbi = await billing.issueInvoice(peem, lb);
    await backdate(lbi.id, addDays(lastWeek.start, -2), lu.termsDays);
    const rec = await billing.reconcilePrepaid(peem, lbi.id);
    console.log("Lumen reconciled:", rec);
    const lb2 = await billing.createPrepaidInvoice(peem, lu.id, weekOf(tonight).start);
    const lbi2 = await billing.issueInvoice(peem, lb2);
    await backdate(lbi2.id, addDays(weekOf(tonight).start, -2), lu.termsDays);
    issued.lu = lbi.id;
    console.log("invoices issued:", Object.keys(issued).length + vrNights.length - 1);

    /* 4 · receipts */
    const inv = async (id: string) => (await sys((tx) => tx.select().from(s.invoices).where(eq(s.invoices.id, id))))[0];
    const mnOld = await inv(issued.mnOld);
    await billing.recordReceipt(peem, mnOld.id, { amount: mnOld.netExpected, whtDeducted: mnOld.wht, date: addDays(mnOld.issueDate!, 6), method: "transfer", reference: "KBANK 2609300045" });
    const mnCert = await sys((tx) => tx.select().from(s.venueWhtCerts).where(eq(s.venueWhtCerts.invoiceId, mnOld.id)));
    if (mnCert[0]) await billing.markVenueCertReceived(peem, mnCert[0].id, { receivedAt: addDays(mnOld.issueDate!, 6) });
    const mnLast = await inv(issued.mn);
    const part = "20000.00";
    const { receiptWht } = await import("../src/lib/tax");
    await billing.recordReceipt(peem, mnLast.id, {
      amount: part,
      whtDeducted: receiptWht(mnLast, { cashLeft: mnLast.netExpected, whtLeft: mnLast.wht }, part),
      date: addDays(mnLast.issueDate!, 2),
      method: "transfer",
      reference: "KBANK 2610070012",
    });
    const srLast = await inv(issued.sr);
    await billing.recordReceipt(peem, srLast.id, { amount: srLast.netExpected, whtDeducted: srLast.wht, date: addDays(srLast.issueDate!, 3), method: "transfer", reference: "SCB 88120" });
    const luInv = await inv(issued.lu);
    await billing.recordReceipt(peem, luInv.id, { amount: luInv.netExpected, whtDeducted: luInv.wht, date: luInv.issueDate!, method: "transfer", reference: "BBL prepaid" });
    console.log("receipts recorded");
  } else console.log("invoices exist — skipped");

  /* 5 · pay older nights (one transfer per night, paid the next day) */
  const paidAlready = await sys((tx) => tx.select({ id: s.payments.id }).from(s.payments).limit(1));
  if (!paidAlready.length) {
    const due = await sys((tx) =>
      tx
        .select({ id: s.payouts.id, night: s.payouts.night, payBy: s.payouts.payBy })
        .from(s.payouts)
        .where(and(eq(s.payouts.status, "due"), sql`${s.payouts.night} <= ${addDays(tonight, -3)}`, sql`${s.payouts.gross} > 0`))
        .orderBy(s.payouts.night),
    );
    const byNight = new Map<string, string[]>();
    for (const p of due) byNight.set(p.night, [...(byNight.get(p.night) ?? []), p.id]);
    let certs = 0;
    for (const [night, ids] of byNight) {
      const paidAt = addDays(night, 1) > tonight ? tonight : addDays(night, 1);
      const r = await markPaid(peem, ids, { paidAt, transferRef: `KBANK ${night.replace(/-/g, "").slice(2)}01` });
      certs += r.certs.length;
    }
    console.log("paid", due.length, "payouts ·", certs, "certificates");

    /* 6 · correction after payout → negative adjustment netted off the next payout */
    const [victim] = await sys((tx) =>
      tx
        .select({ b: s.bookings })
        .from(s.bookings)
        .innerJoin(s.payoutLines, eq(s.payoutLines.bookingId, s.bookings.id))
        .innerJoin(s.payouts, eq(s.payouts.id, s.payoutLines.payoutId))
        .innerJoin(s.people, eq(s.people.id, s.bookings.personId))
        .where(and(eq(s.payouts.status, "paid"), eq(s.people.nickname, "Mint"), eq(s.bookings.status, "attended")))
        .orderBy(sql`${s.bookings.night} desc`)
        .limit(1),
    );
    if (victim) {
      await withSystem({ userId: peem.id, reason: "Venue CCTV shows she left before check-in — corrected to no-show" }, async (tx) => {
        await tx.update(s.bookings).set({ status: "no_show", statusReason: "Corrected after lock" }).where(eq(s.bookings.id, victim.b.id));
        await onAttendanceChanged(tx, victim.b.id, peem.id);
      });
      console.log("adjustment: Mint", victim.b.night, "→ no-show after payout (−", victim.b.netPay, ")");
    }
  } else console.log("payments exist — skipped");

  const counts = await sys((tx) =>
    tx.execute(sql`select (select count(*) from invoices) invoices, (select count(*) from receipts) receipts,
      (select count(*) from payments) payments, (select count(*) from wht_certificates) certificates,
      (select count(*) from payouts where kind = 'adjustment') adjustments`),
  );
  console.log(counts[0]);
  void inArray;
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
