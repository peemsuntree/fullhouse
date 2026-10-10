import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  bookings,
  invoiceLines as invoiceLinesT,
  invoices,
  numberSequences,
  people,
  receipts,
  settings,
  venueCredits,
  venueNights,
  venueWhtCerts,
  venues,
} from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { fromSatang, toSatang, type Money } from "@/lib/money";
import {
  DEFAULT_WHT_RATE,
  companyMissing,
  docNumber,
  dueDate,
  invoiceBalance,
  invoiceLines,
  invoiceTotals,
  nightsLabel,
  periodLabel,
  pickCarryOvers,
  reconcileBudget,
  unspentBudget,
  type BillBooking,
  type DraftLine,
} from "@/lib/tax";
import { addDays, bkkToday, businessNight, diffDays, weekOf, type ISODate } from "@/lib/time";
import { assertFounder, requireReason } from "./access";
import { RuleError } from "./errors";
import { notifyUsers, venueUserIds } from "./notify";
import { nextNumber } from "./numbering";

/**
 * Venue billing. OWNED BY THE MONEY BUILD.
 *
 * A venue is charged the sum of venue prices on its Attended bookings — no fee
 * on top, no-shows never charged, F&F listed separately (charged only when a
 * venue price was set), disputed bookings left out until a founder decides.
 * Billing mode per venue:
 *   after_week      one invoice per Mon–Sun week, after it ends
 *   per_night       one invoice per night, once the night locks
 *   prepaid_weekly  the weekly budget is invoiced up front; after the week it is
 *                   reconciled: unspent = budget − attended venue prices → a
 *                   venue_credits row (refund / carry over / kept, per venue
 *                   policy); over budget → an invoice for the overage.
 *                   Carry-overs come off the venue's next budget invoice as a
 *                   negative line; refunds stay open until a founder records
 *                   the transfer (recordVenueRefund).
 * Numbers INV-YYYY-NNNN / RC-YYYY-NNNN are assigned once at issue, reset each
 * calendar year, never reused (a void invoice keeps its number).
 * VAT only when Full House is VAT-registered (titles ใบแจ้งหนี้ / ใบเสร็จรับเงิน).
 */

/* ───────────── helpers ───────────── */

export async function companySettings(tx: Tx) {
  const [s] = await tx.select().from(settings).where(eq(settings.id, 1));
  return s ?? null;
}

export function venueMissing(v: { legalName: string | null; legalNameTh?: string | null; taxId: string | null; address: string | null }) {
  const out: string[] = [];
  if (!v.legalName?.trim() && !v.legalNameTh?.trim()) out.push("legal name");
  if (!v.taxId?.trim()) out.push("tax ID");
  if (!v.address?.trim()) out.push("address");
  return out;
}

/** kol | ff, same rule as the venue_person_cards view */
function personKind(lists: string[] | null): "kol" | "ff" {
  const l = lists ?? [];
  return l.includes("ff") && !(l.includes("kol") || l.includes("main")) ? "ff" : "kol";
}

/** Booking ids already on a live (non-void, non-draft) invoice, except `exceptInvoiceId`. */
async function billedBookingIds(tx: Tx, venueId: string, exceptInvoiceId?: string | null) {
  const rows = await tx
    .select({ ids: invoiceLinesT.bookingIds })
    .from(invoiceLinesT)
    .innerJoin(invoices, eq(invoices.id, invoiceLinesT.invoiceId))
    .where(
      and(
        eq(invoices.venueId, venueId),
        inArray(invoices.status, ["issued", "part_paid", "paid"]),
        exceptInvoiceId ? ne(invoices.id, exceptInvoiceId) : undefined,
      ),
    );
  return new Set(rows.flatMap((r) => r.ids));
}

/** Bookings that matter for billing in a period (attended, no-show, no entry, disputed, still-confirmed). */
export async function periodBookings(tx: Tx, venueId: string, start: ISODate, end: ISODate): Promise<BillBooking[]> {
  const rows = await tx
    .select({ id: bookings.id, personId: bookings.personId, night: bookings.night, status: bookings.status, venuePrice: bookings.venuePrice, nickname: people.nickname, lists: people.lists })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .where(
      and(
        eq(bookings.venueId, venueId),
        gte(bookings.night, start),
        lte(bookings.night, end),
        inArray(bookings.status, ["attended", "no_show", "no_entry", "disputed", "confirmed"]),
      ),
    )
    .orderBy(asc(bookings.night));
  return rows.map((r) => ({ id: r.id, personId: r.personId, nickname: r.nickname, kind: personKind(r.lists), night: r.night, status: r.status, venuePrice: r.venuePrice }));
}

/** Lines for a booking-based invoice, leaving out bookings already billed elsewhere. */
export async function computeLines(tx: Tx, venueId: string, start: ISODate, end: ISODate, exceptInvoiceId?: string | null) {
  const billed = await billedBookingIds(tx, venueId, exceptInvoiceId);
  const bs = (await periodBookings(tx, venueId, start, end)).filter((b) => !billed.has(b.id));
  const base = invoiceLines(bs);
  const adj = await adjustmentLines(tx, venueId, start, exceptInvoiceId);
  if (!adj.length) return base;
  return { ...base, lines: [...base.lines, ...adj], subtotal: fromSatang(toSatang(base.subtotal) + adj.reduce((x, l) => x + toSatang(l.amount), 0)) };
}

/**
 * Corrections to bookings that were already invoiced (a dispute decided or a
 * status fixed after the invoice went out) land on the venue's next invoice:
 *  - credit: charged on a live invoice, no longer Attended → minus its venue price
 *  - late charge: now Attended, its night was on a live invoice but it wasn't charged
 */
export async function adjustmentLines(tx: Tx, venueId: string, before: ISODate, exceptInvoiceId?: string | null): Promise<DraftLine[]> {
  const live = await tx
    .select({ number: invoices.number, start: invoices.periodStart, end: invoices.periodEnd, kind: invoiceLinesT.kind, amount: invoiceLinesT.amount, unit: invoiceLinesT.unitPrice, ids: invoiceLinesT.bookingIds })
    .from(invoiceLinesT)
    .innerJoin(invoices, eq(invoices.id, invoiceLinesT.invoiceId))
    .where(
      and(
        eq(invoices.venueId, venueId),
        inArray(invoices.status, ["issued", "part_paid", "paid"]),
        exceptInvoiceId ? ne(invoices.id, exceptInvoiceId) : undefined,
      ),
    );
  const charged = new Map<string, { unit: string; number: string | null }>();
  const settled = new Set<string>(); // already credited or late-charged
  for (const l of live) {
    if ((l.kind === "kol" || l.kind === "ff") && toSatang(l.amount) > 0) for (const id of l.ids) charged.set(id, { unit: l.unit, number: l.number });
    if (l.kind === "credit" || l.kind === "late_charge") for (const id of l.ids) settled.add(id);
  }
  const periods = live.map((l) => [l.start, l.end] as const);
  const candidates = await tx
    .select({ id: bookings.id, night: bookings.night, status: bookings.status, venuePrice: bookings.venuePrice, nickname: people.nickname })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .where(and(eq(bookings.venueId, venueId), sql`${bookings.night} < ${before}`))
    .orderBy(asc(bookings.night));
  const out: DraftLine[] = [];
  for (const b of candidates) {
    if (settled.has(b.id)) continue;
    const c = charged.get(b.id);
    if (c && b.status !== "attended" && b.status !== "disputed") {
      out.push({
        description: `Credit · ${b.nickname} · ${nightsLabel([b.night])} · ${b.status === "no_show" ? "no-show" : b.status.replace("_", " ")} (was ${c.number ?? "invoiced"})`,
        qty: 1,
        unitPrice: fromSatang(-toSatang(c.unit)),
        amount: fromSatang(-toSatang(c.unit)),
        kind: "credit",
        bookingIds: [b.id],
      });
    } else if (!c && b.status === "attended" && toSatang(b.venuePrice) > 0 && periods.some(([s0, e0]) => b.night >= s0 && b.night <= e0)) {
      out.push({
        description: `Late charge · ${b.nickname} · ${nightsLabel([b.night])}`,
        qty: 1,
        unitPrice: fromSatang(toSatang(b.venuePrice)),
        amount: fromSatang(toSatang(b.venuePrice)),
        kind: "late_charge",
        bookingIds: [b.id],
      });
    }
  }
  return out;
}

function totalsFor(subtotal: Money, v: { withholdsWht: boolean }, s: Awaited<ReturnType<typeof companySettings>>) {
  return invoiceTotals(subtotal, {
    venueWithholds: v.withholdsWht,
    vatRegistered: !!s?.vatRegistered,
    vatRate: Number(s?.vatRate ?? 0.07),
    whtRate: DEFAULT_WHT_RATE,
  });
}

/** Invoice flavour from its lines. */
export function invoiceType(kinds: string[]): "budget" | "overage" | "regular" {
  if (kinds.includes("budget")) return "budget";
  if (kinds.includes("prepaid_credit")) return "overage";
  return "regular";
}

async function writeLines(tx: Tx, invoiceId: string, lines: DraftLine[]) {
  await tx.delete(invoiceLinesT).where(eq(invoiceLinesT.invoiceId, invoiceId));
  if (lines.length)
    await tx.insert(invoiceLinesT).values(
      lines.map((l, i) => ({
        invoiceId,
        position: i + 1,
        description: l.description,
        qty: String(l.qty),
        unitPrice: l.unitPrice,
        amount: l.amount,
        kind: l.kind,
        bookingIds: l.bookingIds,
      })),
    );
}

async function loadVenue(tx: Tx, venueId: string) {
  const [v] = await tx.select().from(venues).where(eq(venues.id, venueId));
  if (!v) throw new RuleError("Venue not found.");
  return v;
}

/* ───────────── drafts ───────────── */

async function existingFor(tx: Tx, venueId: string, start: ISODate, end: ISODate, type: "budget" | "overage" | "regular") {
  const rows = await tx
    .select({ id: invoices.id, status: invoices.status, kinds: sql<string[]>`coalesce(array_agg(${invoiceLinesT.kind}), '{}')` })
    .from(invoices)
    .leftJoin(invoiceLinesT, eq(invoiceLinesT.invoiceId, invoices.id))
    .where(and(eq(invoices.venueId, venueId), eq(invoices.periodStart, start), eq(invoices.periodEnd, end), ne(invoices.status, "void")))
    .groupBy(invoices.id, invoices.status);
  return rows.find((r) => invoiceType(r.kinds) === type) ?? null;
}

async function draftRegular(tx: Tx, u: AuthUser, venueId: string, start: ISODate, end: ISODate) {
  if (start > end) throw new RuleError("Period start is after its end.");
  const v = await loadVenue(tx, venueId);
  if (v.billingMode === "prepaid_weekly" && (await existingFor(tx, venueId, start, end, "budget")))
    throw new RuleError("This week's budget was invoiced up front — reconcile it instead.");
  const ex = await existingFor(tx, venueId, start, end, "regular");
  if (ex && ex.status !== "draft") throw new RuleError("This period already has an invoice.");
  const s = await companySettings(tx);
  const r = await computeLines(tx, venueId, start, end, ex?.id);
  if (!r.lines.length) throw new RuleError("Nothing to bill in this period.");
  if (toSatang(r.subtotal) < 0) throw new RuleError("Credits are larger than this period's charges — carry them to the next invoice.");
  const t = totalsFor(r.subtotal, v, s);
  let id = ex?.id;
  if (id) {
    await tx.update(invoices).set({ ...t, updatedAt: new Date() }).where(eq(invoices.id, id));
  } else {
    const [row] = await tx
      .insert(invoices)
      .values({ venueId, periodStart: start, periodEnd: end, status: "draft", createdBy: u.id, ...t })
      .returning({ id: invoices.id });
    id = row.id;
  }
  await writeLines(tx, id, r.lines);
  return id;
}

/** Draft invoice for a venue's period (lines from Attended bookings, like the design). */
export async function createDraftInvoice(u: AuthUser, venueId: string, periodStart: ISODate, periodEnd: ISODate) {
  assertFounder(u);
  return withSystem({ userId: u.id }, (tx) => draftRegular(tx, u, venueId, periodStart, periodEnd));
}

/** Prepaid weekly budget invoice for a week (plus any unspent budget carried over from the week before). */
export async function createPrepaidInvoice(u: AuthUser, venueId: string, weekStart: ISODate) {
  assertFounder(u);
  return withSystem({ userId: u.id }, async (tx) => {
    const v = await loadVenue(tx, venueId);
    if (v.billingMode !== "prepaid_weekly") throw new RuleError("This venue isn't on a prepaid weekly budget.");
    const budget = toSatang(v.weeklyBudget);
    if (budget <= 0) throw new RuleError("Set the venue's weekly budget first.");
    const wk = weekOf(weekStart);
    const ex = await existingFor(tx, venueId, wk.start, wk.end, "budget");
    if (ex && ex.status !== "draft") throw new RuleError("This week's budget is already invoiced.");
    const lines: DraftLine[] = [
      { description: `Weekly KOL budget · ${periodLabel(wk.start, wk.end)}`, qty: 1, unitPrice: fromSatang(budget), amount: fromSatang(budget), kind: "budget", bookingIds: [] },
    ];
    // unspent budget carried over from earlier paid weeks (open carry-overs, plus any this draft already held)
    const carries = await tx
      .select({ id: venueCredits.id, amount: venueCredits.amount, weekStart: venueCredits.weekStart, number: invoices.number })
      .from(venueCredits)
      .innerJoin(invoices, eq(invoices.id, venueCredits.sourceInvoiceId))
      .where(
        and(
          eq(venueCredits.venueId, venueId),
          eq(venueCredits.kind, "carry_over"),
          lt(venueCredits.weekStart, wk.start),
          eq(invoices.status, "paid"), // only budget the venue actually paid is carried
          ex ? or(eq(venueCredits.status, "open"), eq(venueCredits.appliedInvoiceId, ex.id)) : eq(venueCredits.status, "open"),
        ),
      )
      .for("update", { of: venueCredits });
    const { picked } = pickCarryOvers(fromSatang(budget), carries);
    for (const c of picked)
      lines.push({
        description: `Unspent budget carried over · ${periodLabel(c.weekStart, addDays(c.weekStart, 6))}${c.number ? ` · ${c.number}` : ""}`,
        qty: 1,
        unitPrice: fromSatang(-toSatang(c.amount)),
        amount: fromSatang(-toSatang(c.amount)),
        kind: "carry_over",
        bookingIds: [],
      });
    const subtotal = fromSatang(lines.reduce((s, l) => s + toSatang(l.amount), 0));
    const t = totalsFor(subtotal, v, await companySettings(tx));
    let id = ex?.id;
    if (id) await tx.update(invoices).set({ ...t, updatedAt: new Date() }).where(eq(invoices.id, id));
    else {
      const [row] = await tx
        .insert(invoices)
        .values({ venueId, periodStart: wk.start, periodEnd: wk.end, status: "draft", createdBy: u.id, ...t })
        .returning({ id: invoices.id });
      id = row.id;
    }
    await writeLines(tx, id, lines);
    if (ex) await tx.update(venueCredits).set({ status: "open", appliedInvoiceId: null, updatedAt: new Date() }).where(eq(venueCredits.appliedInvoiceId, ex.id));
    if (picked.length)
      await tx
        .update(venueCredits)
        .set({ status: "applied", appliedInvoiceId: id, updatedAt: new Date() })
        .where(inArray(venueCredits.id, picked.map((c) => c.id)));
    return id;
  });
}

/* ───────────── issue ───────────── */

async function issueInTx(tx: Tx, u: AuthUser, id: string) {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
  if (!inv) throw new RuleError("Invoice not found.");
  if (inv.status !== "draft") throw new RuleError("Only a draft can be issued.");
  const s = await companySettings(tx);
  const cm = companyMissing(s);
  if (cm.length) throw new RuleError(`Complete the company settings first (${cm.join(", ")}) — documents can't be issued with placeholder details.`);
  const v = await loadVenue(tx, inv.venueId);
  const vm = venueMissing(v);
  if (vm.length) throw new RuleError(`${v.name} needs a ${vm.join(", ")} before an invoice can be issued (Venues → profile).`);
  const kinds = (await tx.select({ k: invoiceLinesT.kind }).from(invoiceLinesT).where(eq(invoiceLinesT.invoiceId, id))).map((r) => r.k);
  const type = invoiceType(kinds);
  if (type === "regular") {
    // the period must be over and locked; disputes decided first
    const open = await tx
      .select({ night: venueNights.night })
      .from(venueNights)
      .where(and(eq(venueNights.venueId, v.id), gte(venueNights.night, inv.periodStart), lte(venueNights.night, inv.periodEnd), isNull(venueNights.lockedAt)));
    const pending = open.filter((n) => n.night <= inv.periodEnd);
    if (inv.periodEnd >= businessNight() || pending.length)
      throw new RuleError(v.billingMode === "per_night" ? "Wait until the night locks." : "Wait until the week is over and its nights have locked.");
    const disputed = (await periodBookings(tx, v.id, inv.periodStart, inv.periodEnd)).filter((b) => b.status === "disputed");
    if (disputed.length) throw new RuleError(`Decide ${disputed.length} disputed booking${disputed.length > 1 ? "s" : ""} first (${disputed.map((d) => d.nickname).join(", ")}).`);
    const r = await computeLines(tx, v.id, inv.periodStart, inv.periodEnd, id);
    if (toSatang(r.subtotal) <= 0) throw new RuleError("Nothing to charge in this period.");
    await writeLines(tx, id, r.lines);
    Object.assign(inv, { subtotal: r.subtotal });
  }
  // a budget week fully covered by carried-over budget is issued at ฿0 and is settled at once
  const covered = type === "budget" && toSatang(inv.subtotal) === 0;
  if (toSatang(inv.subtotal) <= 0 && !covered) throw new RuleError("Nothing to charge.");
  const issueDate = bkkToday();
  const year = Number(issueDate.slice(0, 4));
  const number = docNumber("INV", year, await nextNumber(tx, `INV-${year}`));
  const t = totalsFor(inv.subtotal, v, s);
  await tx
    .update(invoices)
    .set({ ...t, number, issueDate, dueDate: dueDate(issueDate, v.termsDays ?? s?.defaultTermsDays ?? 7), status: covered ? "paid" : "issued", issuedBy: u.id, updatedAt: new Date() })
    .where(eq(invoices.id, id));
  if (v.withholdsWht && toSatang(t.wht) > 0) await ensureVenueCert(tx, v.id, id, t.wht);
  await notifyUsers(tx, await venueUserIds(tx, v.id), {
    kind: "invoice_issued",
    title: `Invoice ${number} · ฿${Number(t.netExpected).toLocaleString("en-US", { minimumFractionDigits: 2 })} due ${dueDate(issueDate, v.termsDays ?? 7)}`,
    body: `${periodLabel(inv.periodStart, inv.periodEnd)}${toSatang(t.wht) > 0 ? " · please send the 3% withholding tax certificate (50 ทวิ) with payment" : ""}`,
    link: `/docs/invoice/${id}`,
  });
  return { id, number };
}

/** Issue a draft: refuses until company settings and the venue's legal details are complete. */
export async function issueInvoice(u: AuthUser, invoiceId: string) {
  assertFounder(u);
  return withSystem({ userId: u.id, reason: "invoice issued" }, (tx) => issueInTx(tx, u, invoiceId));
}

/** Create (or refresh) the period's draft and issue it in one go. */
export async function issuePeriod(u: AuthUser, venueId: string, start: ISODate, end: ISODate) {
  assertFounder(u);
  return withSystem({ userId: u.id, reason: "invoice issued" }, async (tx) => {
    const id = await draftRegular(tx, u, venueId, start, end);
    return issueInTx(tx, u, id);
  });
}

export async function voidInvoice(u: AuthUser, invoiceId: string, reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "voiding an invoice");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
    if (!inv) throw new RuleError("Invoice not found.");
    if (inv.status === "void") throw new RuleError("Already void.");
    const rc = await tx.select({ id: receipts.id }).from(receipts).where(and(eq(receipts.invoiceId, invoiceId), isNull(receipts.voidedAt)));
    if (rc.length) throw new RuleError("Money was received against this invoice — it can't be voided.");
    const [credit] = await tx.select({ id: venueCredits.id }).from(venueCredits).where(eq(venueCredits.sourceInvoiceId, invoiceId));
    if (credit) throw new RuleError("This budget week is reconciled — it can't be voided.");
    // the number stays on the voided invoice and is never reused
    await tx.update(invoices).set({ status: "void", voidedAt: new Date(), voidReason: why, updatedAt: new Date() }).where(eq(invoices.id, invoiceId));
    // carry-overs deducted on this invoice wait for the next budget invoice again
    await tx.update(venueCredits).set({ status: "open", appliedInvoiceId: null, updatedAt: new Date() }).where(eq(venueCredits.appliedInvoiceId, invoiceId));
  });
}

/* ───────────── prepaid reconcile ───────────── */

/**
 * After a prepaid week: used = attended venue prices. Unspent → a venue credit
 * per the venue's policy (refund: open until paid out · carry over: open until
 * the next budget invoice deducts it · keep: kept); over budget → a draft
 * invoice for the overage. One reconciliation per budget invoice.
 */
export async function reconcilePrepaid(u: AuthUser, budgetInvoiceId: string) {
  assertFounder(u);
  return withSystem({ userId: u.id, reason: "prepaid budget reconciled" }, async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, budgetInvoiceId)).for("update");
    if (!inv || inv.status === "void" || inv.status === "draft") throw new RuleError("Issue the budget invoice first.");
    if (inv.periodEnd >= businessNight()) throw new RuleError("The week isn't over yet.");
    const [done] = await tx.select({ id: venueCredits.id }).from(venueCredits).where(eq(venueCredits.sourceInvoiceId, inv.id));
    if (done || (await existingFor(tx, inv.venueId, inv.periodStart, inv.periodEnd, "overage"))) throw new RuleError("Already reconciled.");
    const v = await loadVenue(tx, inv.venueId);
    const bl = await tx.select().from(invoiceLinesT).where(eq(invoiceLinesT.invoiceId, inv.id));
    const budgetLine = bl.find((l) => l.kind === "budget");
    if (!budgetLine) throw new RuleError("Not a budget invoice.");
    const bs = await periodBookings(tx, v.id, inv.periodStart, inv.periodEnd);
    const disputed = bs.filter((b) => b.status === "disputed");
    if (disputed.length) throw new RuleError(`Decide ${disputed.length} disputed booking${disputed.length > 1 ? "s" : ""} first.`);
    const used = invoiceLines(bs);
    const budget = budgetLine.amount;
    const r = reconcileBudget(budget, used.subtotal, v.unspentPolicy);
    let overageId: string | null = null;
    let credit: { id: string; kind: string; amount: string; status: string } | null = null;
    if (toSatang(r.over) > 0) {
      const lines: DraftLine[] = [
        ...used.lines,
        { description: `Less prepaid budget · ${inv.number}`, qty: 1, unitPrice: fromSatang(-toSatang(budget)), amount: fromSatang(-toSatang(budget)), kind: "prepaid_credit", bookingIds: [] },
      ];
      const t = totalsFor(r.over, v, await companySettings(tx));
      const [row] = await tx
        .insert(invoices)
        .values({ venueId: v.id, periodStart: inv.periodStart, periodEnd: inv.periodEnd, status: "draft", createdBy: u.id, ...t })
        .returning({ id: invoices.id });
      await writeLines(tx, row.id, lines);
      overageId = row.id;
    } else if (r.credit) {
      const [row] = await tx
        .insert(venueCredits)
        .values({ venueId: v.id, sourceInvoiceId: inv.id, weekStart: inv.periodStart, kind: r.credit.kind, amount: r.credit.amount, status: r.credit.status, createdBy: u.id })
        .returning({ id: venueCredits.id, kind: venueCredits.kind, amount: venueCredits.amount, status: venueCredits.status });
      credit = row;
    }
    return { used: used.subtotal, unspent: r.unspent, over: r.over, overageId, policy: v.unspentPolicy, credit };
  });
}

export type VenueRefundInput = { paidAt: ISODate; transferRef: string; slipFileId?: string | null };

/** Unspent budget paid back to the venue: refund credit → refunded (date, transfer ref, slip). */
export async function recordVenueRefund(u: AuthUser, creditId: string, input: VenueRefundInput) {
  assertFounder(u);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidAt)) throw new RuleError("Refund date is required.");
  if (input.paidAt > bkkToday()) throw new RuleError("Refund date can't be in the future.");
  const ref = input.transferRef.trim();
  if (!ref) throw new RuleError("Transfer reference is required.");
  return withSystem({ userId: u.id, reason: `venue refund · ${ref}` }, async (tx) => {
    const [c] = await tx.select().from(venueCredits).where(eq(venueCredits.id, creditId)).for("update");
    if (!c) throw new RuleError("Credit not found.");
    if (c.kind !== "refund") throw new RuleError("This credit isn't a refund.");
    if (c.status !== "open") throw new RuleError("Already refunded.");
    const [src] = await tx.select({ number: invoices.number, status: invoices.status }).from(invoices).where(eq(invoices.id, c.sourceInvoiceId));
    if (src?.status !== "paid") throw new RuleError(`${src?.number ?? "The budget invoice"} isn't paid yet.`);
    if (input.paidAt < addDays(c.weekStart, 6)) throw new RuleError("Refund date is before the week ended.");
    await tx
      .update(venueCredits)
      .set({ status: "refunded", refundedAt: input.paidAt, transferRef: ref, slipFileId: input.slipFileId ?? null, updatedAt: new Date() })
      .where(eq(venueCredits.id, creditId));
    return { id: c.id, amount: c.amount };
  });
}

/* ───────────── receipts ───────────── */

async function ensureVenueCert(tx: Tx, venueId: string, invoiceId: string, amount: Money) {
  const [c] = await tx.select({ id: venueWhtCerts.id }).from(venueWhtCerts).where(eq(venueWhtCerts.invoiceId, invoiceId));
  if (c) return c.id;
  const [row] = await tx.insert(venueWhtCerts).values({ venueId, invoiceId, amount: fromSatang(toSatang(amount)) }).returning({ id: venueWhtCerts.id });
  return row.id;
}

export type ReceiptInput = {
  amount: string;
  whtDeducted: string;
  date: ISODate;
  method: "transfer" | "cash" | "cheque";
  reference?: string | null;
  fileId?: string | null;
};

/** Record money received against an invoice → RC number; invoice part_paid / paid. */
export async function recordReceipt(u: AuthUser, invoiceId: string, input: ReceiptInput) {
  assertFounder(u);
  const amount = toSatang(input.amount);
  const wht = toSatang(input.whtDeducted || "0");
  if (!(amount > 0)) throw new RuleError("Amount received must be more than 0.");
  if (wht < 0) throw new RuleError("WHT can't be negative.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new RuleError("Date is required.");
  if (input.date > bkkToday()) throw new RuleError("Date can't be in the future.");
  if (!["transfer", "cash", "cheque"].includes(input.method)) throw new RuleError("Pick a method.");
  return withSystem({ userId: u.id, reason: "receipt" }, async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
    if (!inv) throw new RuleError("Invoice not found.");
    if (inv.status !== "issued" && inv.status !== "part_paid") throw new RuleError("Only an open invoice can take a receipt.");
    if (inv.issueDate && input.date < inv.issueDate) throw new RuleError("Receipt date is before the invoice date.");
    const prior = await tx.select().from(receipts).where(and(eq(receipts.invoiceId, invoiceId), isNull(receipts.voidedAt)));
    const before = invoiceBalance(inv, prior);
    if (wht > toSatang(before.whtLeft)) throw new RuleError(`WHT is more than what's left to withhold (฿${before.whtLeft}).`);
    if (amount + wht > toSatang(before.left)) throw new RuleError(`That's more than what's left on ${inv.number} (฿${before.left} incl. WHT).`);
    const year = Number(input.date.slice(0, 4));
    const number = docNumber("RC", year, await nextNumber(tx, `RC-${year}`));
    const [rc] = await tx
      .insert(receipts)
      .values({
        number,
        invoiceId,
        date: input.date,
        amount: fromSatang(amount),
        whtDeducted: fromSatang(wht),
        method: input.method,
        reference: input.reference?.trim() || null,
        fileId: input.fileId ?? null,
        createdBy: u.id,
      })
      .returning();
    const after = invoiceBalance(inv, [...prior, rc]);
    await tx.update(invoices).set({ status: after.status === "paid" ? "paid" : "part_paid", updatedAt: new Date() }).where(eq(invoices.id, invoiceId));
    if (toSatang(inv.wht) > 0) await ensureVenueCert(tx, inv.venueId, inv.id, inv.wht);
    await notifyUsers(tx, await venueUserIds(tx, inv.venueId), {
      kind: "receipt_issued",
      title: `Receipt ${number} · ฿${(amount / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })} for ${inv.number}`,
      link: `/docs/receipt/${rc.id}`,
    });
    return { id: rc.id, number, status: after.status };
  });
}

/** Mark the venue's 50 ทวิ to Full House as received (optional PDF). */
export async function markVenueCertReceived(u: AuthUser, certId: string, input: { receivedAt: ISODate; fileId?: string | null }) {
  assertFounder(u);
  return withSystem({ userId: u.id }, async (tx) => {
    const [c] = await tx.select().from(venueWhtCerts).where(eq(venueWhtCerts.id, certId));
    if (!c) throw new RuleError("Certificate not found.");
    await tx
      .update(venueWhtCerts)
      .set({ receivedAt: input.receivedAt, fileId: input.fileId ?? c.fileId, uploadedBy: u.id })
      .where(eq(venueWhtCerts.id, certId));
  });
}

/** Ask the venue (LINE + email via the outbox) for its withholding certificate. */
export async function remindVenueCert(u: AuthUser, certId: string) {
  assertFounder(u);
  return withSystem({ userId: u.id }, async (tx) => {
    const [r] = await tx
      .select({ c: venueWhtCerts, number: invoices.number, venueId: invoices.venueId })
      .from(venueWhtCerts)
      .innerJoin(invoices, eq(invoices.id, venueWhtCerts.invoiceId))
      .where(eq(venueWhtCerts.id, certId));
    if (!r) throw new RuleError("Certificate not found.");
    if (r.c.receivedAt) throw new RuleError("Already received.");
    const ids = await venueUserIds(tx, r.venueId);
    if (!ids.length) throw new RuleError("This venue has no owner or manager account to remind.");
    await notifyUsers(tx, ids, {
      kind: "wht_cert_reminder",
      title: `Please send the 3% WHT certificate (50 ทวิ) for ${r.number}`,
      body: `Amount withheld ฿${Number(r.c.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}. Upload it under Invoices in the venue portal.`,
      link: "/venue/invoices",
    });
    return ids.length;
  });
}

/* ───────────── reads (founder under RLS) ───────────── */

export type VenueWeekRow = {
  key: string;
  venueId: string;
  venue: string;
  mode: "after_week" | "per_night" | "prepaid_weekly";
  start: ISODate;
  end: ISODate;
  label: string;
  kol: number;
  ff: number;
  noShows: number;
  disputed: number;
  unmarked: number;
  amount: string;
  terms: string;
  unspent: string | null;
  state: "open" | "review" | "draft" | "issued" | "nothing" | "issue_budget" | "reconcile" | "reconciled";
  invoice: { id: string; number: string | null; status: string; total: string } | null;
  budgetInvoice: { id: string; number: string | null; status: string; notes: string | null } | null;
  /** unspent budget recorded when the week was reconciled */
  credit: { id: string; kind: "refund" | "carry_over" | "kept"; amount: string; status: "open" | "applied" | "refunded" | "kept"; applied: string | null } | null;
};

const SHORT_MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export function shortPeriod(start: ISODate, end: ISODate) {
  const [, sm, sd] = start.split("-").map(Number);
  const [, em, ed] = end.split("-").map(Number);
  if (start === end) return `${ed} ${SHORT_MON[em - 1]}`;
  return sm === em ? `${sd}–${ed} ${SHORT_MON[em - 1]}` : `${sd} ${SHORT_MON[sm - 1]}–${ed} ${SHORT_MON[em - 1]}`;
}

function termsLabel(v: { billingMode: string; termsDays: number }) {
  return v.billingMode === "prepaid_weekly" ? "Prepaid budget" : v.billingMode === "per_night" ? `Per night · ${v.termsDays}d` : `After week · ${v.termsDays}d`;
}

/** F8 rows: venue-weeks (or venue-nights for per-night venues) with what's billable and where the invoice stands. */
export async function venueWeeks(tx: Tx, opts: { weeks?: number } = {}): Promise<VenueWeekRow[]> {
  const tonight = businessNight();
  const thisWeek = weekOf(tonight);
  const from = addDays(thisWeek.start, -7 * ((opts.weeks ?? 6) - 1));
  const vs = await tx.select().from(venues).where(isNull(venues.deletedAt));
  const bs = await tx
    .select({ id: bookings.id, venueId: bookings.venueId, personId: bookings.personId, night: bookings.night, status: bookings.status, venuePrice: bookings.venuePrice, nickname: people.nickname, lists: people.lists })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .where(and(gte(bookings.night, from), lte(bookings.night, thisWeek.end), inArray(bookings.status, ["attended", "no_show", "no_entry", "disputed", "confirmed"])));
  const invRows = await tx
    .select()
    .from(invoices)
    .where(and(gte(invoices.periodEnd, from), ne(invoices.status, "void")));
  const invLines = invRows.length
    ? await tx
        .select({ invoiceId: invoiceLinesT.invoiceId, kind: invoiceLinesT.kind, amount: invoiceLinesT.amount, ids: invoiceLinesT.bookingIds })
        .from(invoiceLinesT)
        .where(inArray(invoiceLinesT.invoiceId, invRows.map((i) => i.id)))
    : [];
  const invs = invRows.map((i) => {
    const ls = invLines.filter((l) => l.invoiceId === i.id);
    return { i, kinds: ls.map((l) => l.kind), ids: ls.flatMap((l) => l.ids), budget: ls.find((l) => l.kind === "budget")?.amount ?? null };
  });
  const appliedInv = alias(invoices, "applied_inv");
  const credits = invRows.length
    ? await tx
        .select({ c: venueCredits, applied: appliedInv.number })
        .from(venueCredits)
        .leftJoin(appliedInv, eq(appliedInv.id, venueCredits.appliedInvoiceId))
        .where(inArray(venueCredits.sourceInvoiceId, invRows.map((i) => i.id)))
    : [];
  const creditBy = new Map(credits.map((r) => [r.c.sourceInvoiceId, { id: r.c.id, kind: r.c.kind, amount: r.c.amount, status: r.c.status, applied: r.applied }]));
  const billed = new Set(invs.filter((x) => x.i.status !== "draft").flatMap((x) => x.ids.filter(Boolean)));
  const lockedRows = await tx
    .select({ venueId: venueNights.venueId, night: venueNights.night, locked: venueNights.lockedAt })
    .from(venueNights)
    .where(and(gte(venueNights.night, from), lte(venueNights.night, thisWeek.end)));
  const lockedSet = new Set(lockedRows.filter((r) => r.locked).map((r) => `${r.venueId}|${r.night}`));

  const out: VenueWeekRow[] = [];
  for (const v of vs) {
    const vb = bs.filter((b) => b.venueId === v.id);
    const vi = invs.filter((x) => x.i.venueId === v.id);
    if (!vb.length && !vi.length && !(v.billingMode === "prepaid_weekly" && (v.stage === "active" || v.stage === "trial"))) continue;
    const periods: { start: ISODate; end: ISODate }[] = [];
    if (v.billingMode === "per_night") {
      for (const n of [...new Set(vb.map((b) => b.night))].sort()) periods.push({ start: n, end: n });
      for (const x of vi) if (!periods.some((p) => p.start === x.i.periodStart)) periods.push({ start: x.i.periodStart, end: x.i.periodEnd });
    } else {
      for (let s = from; s <= thisWeek.start; s = addDays(s, 7)) periods.push({ start: s, end: addDays(s, 6) });
      if (v.billingMode === "prepaid_weekly") periods.push({ start: addDays(thisWeek.start, 7), end: addDays(thisWeek.end, 7) });
    }
    for (const p of periods) {
      const pb = vb.filter((b) => b.night >= p.start && b.night <= p.end);
      const pi = vi.filter((x) => x.i.periodStart === p.start && x.i.periodEnd === p.end);
      const regular = pi.find((x) => invoiceType(x.kinds) === "regular") ?? pi.find((x) => invoiceType(x.kinds) === "overage") ?? null;
      const budget = pi.find((x) => invoiceType(x.kinds) === "budget") ?? null;
      const own = new Set(regular?.ids ?? []);
      const lines = invoiceLines(
        pb
          .filter((b) => !billed.has(b.id) || own.has(b.id))
          .map((b) => ({ id: b.id, personId: b.personId, nickname: b.nickname, kind: personKind(b.lists), night: b.night, status: b.status, venuePrice: b.venuePrice })),
      );
      if (!pb.length && !pi.length && v.billingMode !== "prepaid_weekly") continue;
      const over = p.end < tonight && pb.every((b) => lockedSet.has(`${v.id}|${b.night}`));
      let state: VenueWeekRow["state"];
      let unspent: string | null = null;
      const credit = budget ? (creditBy.get(budget.i.id) ?? null) : null;
      if (v.billingMode === "prepaid_weekly") {
        const u2 = unspentBudget(budget?.budget ?? v.weeklyBudget ?? "0", lines.subtotal);
        unspent = !budget ? null : toSatang(u2.over) > 0 ? `฿${Number(u2.over).toLocaleString("en-US")} over` : `฿${Number(u2.unspent).toLocaleString("en-US")} ${v.unspentPolicy === "carry_over" ? "carry" : v.unspentPolicy === "keep" ? "kept" : "refund"}`;
        // nothing to record when the budget was used exactly (disputes still have to be decided first)
        const settled = !!credit || !!regular || (lines.disputed.length === 0 && toSatang(u2.over) === 0 && toSatang(u2.unspent) === 0);
        // a past week whose budget wasn't invoiced up front is billed on what was used
        if (!budget) state = regular ? (regular.i.status === "draft" ? "draft" : "issued") : p.end < tonight ? (toSatang(lines.subtotal) > 0 ? (over ? "review" : "open") : "nothing") : "issue_budget";
        else if (budget.i.status === "draft") state = "draft";
        else if (!over) state = "issued";
        else if (settled) state = regular && regular.i.status === "draft" ? "draft" : "reconciled";
        else state = "reconcile";
      } else if (regular) state = regular.i.status === "draft" ? "draft" : "issued";
      else if (!lines.lines.length || toSatang(lines.subtotal) <= 0) state = over ? "nothing" : "open";
      else state = over ? "review" : "open";
      out.push({
        key: `${v.id}|${p.start}|${p.end}`,
        venueId: v.id,
        venue: v.name,
        mode: v.billingMode,
        start: p.start,
        end: p.end,
        label: shortPeriod(p.start, p.end),
        kol: lines.kolCount,
        ff: lines.ffCount,
        noShows: lines.noShows,
        disputed: lines.disputed.length,
        unmarked: lines.unmarked.length,
        amount: regular && regular.i.status !== "draft" ? regular.i.subtotal : lines.subtotal,
        terms: termsLabel(v),
        unspent,
        state,
        invoice: regular ? { id: regular.i.id, number: regular.i.number, status: regular.i.status, total: regular.i.total } : null,
        budgetInvoice: budget ? { id: budget.i.id, number: budget.i.number, status: budget.i.status, notes: budget.i.notes } : null,
        credit,
      });
    }
  }
  const rank: Record<string, number> = { review: 0, reconcile: 1, draft: 2, issue_budget: 3, open: 4, issued: 5, reconciled: 6, nothing: 7 };
  return out.sort((a, b) => (b.end !== a.end ? b.end.localeCompare(a.end) : rank[a.state] - rank[b.state] || a.venue.localeCompare(b.venue)));
}

export type VenueCreditRow = {
  id: string;
  venueId: string;
  venue: string;
  weekStart: ISODate;
  kind: "refund" | "carry_over" | "kept";
  amount: string;
  status: "open" | "applied" | "refunded" | "kept";
  source: string | null;
  sourceStatus: string;
  applied: string | null;
  appliedStatus: string | null;
  refundedAt: ISODate | null;
  transferRef: string | null;
  slipFileId: string | null;
};

/** Venue credits, newest week first (founder: all · venue: its own, under RLS). */
export async function venueCreditList(tx: Tx, opts: { venueId?: string } = {}): Promise<VenueCreditRow[]> {
  const src = alias(invoices, "src_inv");
  const app = alias(invoices, "applied_inv");
  const rows = await tx
    .select({ c: venueCredits, venue: venues.name, source: src.number, sourceStatus: src.status, applied: app.number, appliedStatus: app.status })
    .from(venueCredits)
    .innerJoin(venues, eq(venues.id, venueCredits.venueId))
    .innerJoin(src, eq(src.id, venueCredits.sourceInvoiceId))
    .leftJoin(app, eq(app.id, venueCredits.appliedInvoiceId))
    .where(opts.venueId ? eq(venueCredits.venueId, opts.venueId) : undefined)
    .orderBy(desc(venueCredits.weekStart), asc(venues.name));
  return rows.map((r) => ({
    id: r.c.id,
    venueId: r.c.venueId,
    venue: r.venue,
    weekStart: r.c.weekStart,
    kind: r.c.kind,
    amount: r.c.amount,
    status: r.c.status,
    source: r.source,
    sourceStatus: r.sourceStatus,
    applied: r.applied,
    appliedStatus: r.appliedStatus,
    refundedAt: r.c.refundedAt,
    transferRef: r.c.transferRef,
    slipFileId: r.c.slipFileId,
  }));
}

/** The number the next invoice will get (preview only — assigned at issue). */
export async function peekNumber(tx: Tx, prefix: "INV" | "RC", year: number) {
  const [r] = await tx.select({ last: numberSequences.last }).from(numberSequences).where(eq(numberSequences.key, `${prefix}-${year}`));
  return docNumber(prefix, year, (r?.last ?? 0) + 1);
}

/** F9: open invoices with balances, overdue flags and the venue WHT certificates. */
export async function receivables(tx: Tx) {
  const today = bkkToday();
  const open = await tx
    .select({ i: invoices, venue: venues.name })
    .from(invoices)
    .innerJoin(venues, eq(venues.id, invoices.venueId))
    .where(inArray(invoices.status, ["issued", "part_paid"]))
    .orderBy(asc(invoices.dueDate));
  const ids = open.map((o) => o.i.id);
  const rcs = ids.length ? await tx.select().from(receipts).where(and(inArray(receipts.invoiceId, ids), isNull(receipts.voidedAt))) : [];
  const rows = open.map((o) => {
    const mine = rcs.filter((r) => r.invoiceId === o.i.id).sort((a, b) => a.date.localeCompare(b.date));
    const bal = invoiceBalance(o.i, mine);
    const overdueDays = o.i.dueDate && o.i.dueDate < today ? diffDays(today, o.i.dueDate) : 0;
    return { ...o.i, venue: o.venue, balance: bal, receipts: mine, overdueDays };
  });
  const certs = await tx
    .select({ c: venueWhtCerts, number: invoices.number, invStatus: invoices.status, dueDate: invoices.dueDate, venue: venues.name })
    .from(venueWhtCerts)
    .innerJoin(invoices, eq(invoices.id, venueWhtCerts.invoiceId))
    .innerJoin(venues, eq(venues.id, venueWhtCerts.venueId))
    .where(ne(invoices.status, "void"))
    .orderBy(sql`${venueWhtCerts.receivedAt} is not null`, asc(invoices.number));
  return { rows, certs, today };
}

/** Invoices past due (derived: issued / part paid and due date passed). */
export async function overdueInvoices(tx: Tx) {
  return tx
    .select({ id: invoices.id, number: invoices.number, venueId: invoices.venueId, dueDate: invoices.dueDate })
    .from(invoices)
    .where(and(inArray(invoices.status, ["issued", "part_paid"]), sql`${invoices.dueDate} < ${bkkToday()}::date`));
}
