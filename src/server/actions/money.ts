"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { expenses, holidays, settings, users, EXPENSE_CATEGORIES } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { saveUpload } from "@/server/files";
import { attempt, RuleError } from "@/server/domain/errors";
import { holdPayout, markPaid, releasePayout } from "@/server/domain/payouts";
import {
  createDraftInvoice,
  createPrepaidInvoice,
  issueInvoice,
  issuePeriod,
  markVenueCertReceived,
  reconcilePrepaid,
  recordReceipt,
  recordVenueRefund,
  remindVenueCert,
  voidInvoice,
} from "@/server/domain/billing";
import { createInvite } from "@/server/actions/invites";
import { bkkToday } from "@/lib/time";

/**
 * Money build server actions (founders only). Writes that cross roles go
 * through the domain (payouts.ts, billing.ts); own-table founder writes
 * (expenses, settings, holidays) use withAuth under RLS.
 */

type Result = { error?: string; ok?: string } | undefined;

const founder = () => requireUser({ roles: ["founder"] });
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const file = (f: FormData, k: string) => {
  const x = f.get(k);
  return x instanceof File && x.size > 0 ? x : null;
};
function done(paths: string[]) {
  for (const p of paths) revalidatePath(p);
}

/* ───────────── pay run ───────────── */

export async function markPaidAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const ids = form.getAll("payoutId").map(String).filter(Boolean);
  const slip = file(form, "slip");
  const r = await attempt(async () => {
    const slipFileId = slip ? await saveUpload(slip, { kind: "slip", uploadedBy: u.id }) : null;
    return markPaid(u, ids, {
      paidAt: str(form, "paidAt") || bkkToday(),
      transferRef: str(form, "transferRef"),
      slipFileId,
      amount: str(form, "amount") || null,
    });
  }).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "Upload failed" }));
  if ("error" in r) return { error: r.error };
  done(["/admin/money/payrun", "/admin/m/payrun", "/admin/money/tax"]);
  return {
    ok: `Paid ${r.payments} payment${r.payments === 1 ? "" : "s"} · transfer ฿${Number(r.transfer).toLocaleString("en-US", { minimumFractionDigits: 2 })}${r.certs.length ? ` · 50 ทวิ ${r.certs.map((c) => c.number).join(", ")}` : ""}`,
  };
}

export async function holdPayoutAction(payoutId: string, reason: string) {
  const u = await founder();
  const r = await attempt(() => holdPayout(u, payoutId, reason));
  done(["/admin/money/payrun", "/admin/m/payrun"]);
  return r ?? undefined;
}

export async function releasePayoutAction(payoutId: string) {
  const u = await founder();
  const r = await attempt(() => releasePayout(u, payoutId));
  done(["/admin/money/payrun", "/admin/m/payrun"]);
  return r ?? undefined;
}

/* ───────────── billing ───────────── */

export async function saveDraftAction(venueId: string, start: string, end: string) {
  const u = await founder();
  const r = await attempt(() => createDraftInvoice(u, venueId, start, end));
  done(["/admin/money/billing"]);
  return typeof r === "string" ? { id: r } : r;
}

export async function issuePeriodAction(venueId: string, start: string, end: string) {
  const u = await founder();
  const r = await attempt(() => issuePeriod(u, venueId, start, end));
  done(["/admin/money/billing", "/admin/money/receipts"]);
  return r;
}

export async function issueInvoiceAction(invoiceId: string) {
  const u = await founder();
  const r = await attempt(() => issueInvoice(u, invoiceId));
  done(["/admin/money/billing", "/admin/money/receipts"]);
  return r;
}

export async function prepaidInvoiceAction(venueId: string, weekStart: string) {
  const u = await founder();
  const r = await attempt(async () => {
    const id = await createPrepaidInvoice(u, venueId, weekStart);
    return issueInvoice(u, id);
  });
  done(["/admin/money/billing", "/admin/money/receipts"]);
  return r;
}

export async function reconcileAction(budgetInvoiceId: string) {
  const u = await founder();
  const r = await attempt(() => reconcilePrepaid(u, budgetInvoiceId));
  done(["/admin/money/billing", "/admin/money/receipts", "/venue/invoices"]);
  return r;
}

export async function voidInvoiceAction(invoiceId: string, reason: string) {
  const u = await founder();
  const r = await attempt(() => voidInvoice(u, invoiceId, reason));
  done(["/admin/money/billing", "/admin/money/receipts", "/venue/invoices"]);
  return r ?? undefined;
}

/* ───────────── receipts ───────────── */

export async function recordReceiptAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const proof = file(form, "file");
  const r = await attempt(async () => {
    const fileId = proof ? await saveUpload(proof, { kind: "receipt", uploadedBy: u.id }) : null;
    return recordReceipt(u, str(form, "invoiceId"), {
      amount: str(form, "amount").replace(/,/g, ""),
      whtDeducted: str(form, "whtDeducted").replace(/,/g, "") || "0",
      date: str(form, "date"),
      method: str(form, "method") as "transfer" | "cash" | "cheque",
      reference: str(form, "reference") || null,
      fileId,
    });
  }).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "Upload failed" }));
  if ("error" in r) return { error: r.error };
  done(["/admin/money/receipts", "/admin/money/billing", "/admin/money/pnl"]);
  return { ok: `${r.number} issued · invoice ${r.status === "paid" ? "paid in full" : "part paid"}` };
}

export async function remindVenueCertAction(certId: string) {
  const u = await founder();
  const r = await attempt(() => remindVenueCert(u, certId));
  done(["/admin/money/receipts"]);
  return typeof r === "number" ? undefined : r;
}

export async function venueCertReceivedAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const pdf = file(form, "file");
  const r = await attempt(async () => {
    const fileId = pdf ? await saveUpload(pdf, { kind: "wht_cert", uploadedBy: u.id }) : null;
    await markVenueCertReceived(u, str(form, "certId"), { receivedAt: str(form, "receivedAt") || bkkToday(), fileId });
    return "ok";
  }).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "Upload failed" }));
  if (typeof r !== "string") return { error: r.error };
  done(["/admin/money/receipts"]);
  return { ok: "Marked received" };
}

/** Unspent prepaid budget paid back to the venue. */
export async function recordVenueRefundAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const slip = file(form, "slip");
  const r = await attempt(async () => {
    const slipFileId = slip ? await saveUpload(slip, { kind: "slip", uploadedBy: u.id }) : null;
    return recordVenueRefund(u, str(form, "creditId"), { paidAt: str(form, "paidAt"), transferRef: str(form, "transferRef"), slipFileId });
  }).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "Upload failed" }));
  if ("error" in r) return { error: r.error };
  done(["/admin/money/receipts", "/admin/money/billing", "/admin/money/pnl", "/venue/invoices"]);
  return { ok: `Refunded ฿${Number(r.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}` };
}

/* ───────────── expenses ───────────── */

export async function addExpenseAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const category = str(form, "category");
  const amount = Number(str(form, "amount").replace(/,/g, ""));
  const datePaid = str(form, "datePaid");
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) return { error: "Pick a category" };
  if (!(amount > 0)) return { error: "Amount must be more than 0" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePaid)) return { error: "Date paid is required" };
  if (!str(form, "description")) return { error: "Description is required" };
  const wht = Number(str(form, "whtWithheld").replace(/,/g, "") || 0);
  if (wht < 0 || wht > amount) return { error: "WHT must be between 0 and the amount" };
  const receipt = file(form, "receipt");
  try {
    const receiptFileId = receipt ? await saveUpload(receipt, { kind: "receipt", uploadedBy: u.id }) : null;
    await withAuth((tx) =>
      tx.insert(expenses).values({
        datePaid,
        category,
        description: str(form, "description").slice(0, 300),
        vendor: str(form, "vendor") || null,
        amount: amount.toFixed(2),
        vatIncluded: form.get("vatIncluded") === "on",
        taxInvoice: form.get("taxInvoice") === "on",
        whtWithheld: wht.toFixed(2),
        receiptFileId,
        createdBy: u.id,
      }),
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't save" };
  }
  done(["/admin/money/expenses", "/admin/money/pnl"]);
  return { ok: "Expense added" };
}

export async function attachExpenseReceiptAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const receipt = file(form, "receipt");
  if (!receipt) return { error: "Choose a file" };
  try {
    const receiptFileId = await saveUpload(receipt, { kind: "receipt", uploadedBy: u.id });
    await withAuth((tx) => tx.update(expenses).set({ receiptFileId }).where(eq(expenses.id, str(form, "expenseId"))));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
  done(["/admin/money/expenses"]);
  return { ok: "Receipt attached" };
}

/** Soft delete (nothing is hard-deleted; the change log keeps the row). */
export async function removeExpenseAction(id: string, reason: string) {
  await founder();
  if ((reason ?? "").trim().length < 3) return { error: "A reason is required" };
  await withAuth((tx) => tx.update(expenses).set({ deletedAt: new Date() }).where(and(eq(expenses.id, id), isNull(expenses.deletedAt))), { reason });
  done(["/admin/money/expenses", "/admin/money/pnl"]);
  return undefined;
}

/* ───────────── settings ───────────── */

export async function saveSettingsAction(_prev: Result, form: FormData): Promise<Result> {
  await founder();
  const n = (k: string, min: number, max: number) => {
    const v = Number(str(form, k));
    if (!Number.isFinite(v) || v < min || v > max) throw new RuleError(`${k} must be between ${min} and ${max}`);
    return v;
  };
  try {
    const taxId = str(form, "taxId").replace(/\D/g, "");
    if (taxId && taxId.length !== 13) throw new RuleError("Tax ID must be 13 digits");
    const whtPct = n("whtRatePct", 0, 15);
    const values = {
      companyNameTh: str(form, "companyNameTh") || null,
      companyNameEn: str(form, "companyNameEn") || null,
      taxId: taxId || null,
      branch: str(form, "branch") || "สำนักงานใหญ่",
      addressTh: str(form, "addressTh") || null,
      addressEn: str(form, "addressEn") || null,
      bankForVenues: str(form, "bankForVenues") || null,
      vatRegistered: form.get("vatRegistered") === "1",
      whtRate: (whtPct / 100).toFixed(4),
      whtThreshold: n("whtThreshold", 0, 1_000_000).toFixed(2),
      incomeLine: n("incomeLine", 1, 6),
      payDayOffset: n("payDayOffset", 0, 30),
      nightCutoffHour: n("nightCutoffHour", 0, 12),
      nightLockHour: n("nightLockHour", 0, 12),
      lockAfterCheckoutMinutes: n("lockAfterCheckoutMinutes", 0, 240),
      lateMinutes: n("lateMinutes", 0, 120),
      defaultTermsDays: n("defaultTermsDays", 0, 120),
      lowMarginPct: n("lowMarginPct", 0, 100).toFixed(2),
      kolNoticeVersion: str(form, "kolNoticeVersion") || "2026-10",
      supportPhone: str(form, "supportPhone") || null,
      updatedAt: new Date(),
    };
    await withAuth((tx) => tx.update(settings).set(values).where(eq(settings.id, 1)), { reason: "settings" });
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message };
    throw e;
  }
  done(["/admin/settings", "/admin/money/billing"]);
  return { ok: "Saved" };
}

export async function addHolidayAction(_prev: Result, form: FormData): Promise<Result> {
  await founder();
  const date = str(form, "date");
  const name = str(form, "name");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !name) return { error: "Date and name are required" };
  await withAuth((tx) => tx.insert(holidays).values({ date, name }).onConflictDoUpdate({ target: holidays.date, set: { name } }));
  done(["/admin/settings"]);
  return { ok: "Holiday added" };
}

export async function removeHolidayAction(date: string) {
  await founder();
  await withAuth((tx) => tx.delete(holidays).where(eq(holidays.date, date)), { reason: "holiday removed" });
  done(["/admin/settings"]);
  return undefined;
}

/* ───────────── Full House users ───────────── */

export async function inviteStaffAction(_prev: Result, form: FormData): Promise<Result> {
  const u = await founder();
  const role = str(form, "role");
  if (!["founder", "pic", "accountant", "founder_pic"].includes(role)) return { error: "Pick a role" };
  const r = await attempt(() =>
    createInvite({
      email: str(form, "email"),
      name: str(form, "name") || null,
      role: role === "founder_pic" ? "founder" : (role as "founder" | "pic" | "accountant"),
      alsoPic: role === "founder_pic",
      invitedBy: u,
    }),
  );
  if ("error" in r) return { error: r.error };
  done(["/admin/settings"]);
  return { ok: `Invite sent · link (7 days): ${r.url}` };
}

export async function setStaffAction(userId: string, change: "also_pic_on" | "also_pic_off" | "disable" | "enable") {
  const u = await founder();
  if (userId === u.id && change === "disable") return { error: "You can't disable yourself." };
  const r = await attempt(() =>
    withAuth(
      async (tx) => {
        const [t] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId));
        if (!t || !["founder", "pic", "accountant"].includes(t.role)) throw new RuleError("Not a Full House user.");
        if (change === "also_pic_on" || change === "also_pic_off") {
          if (t.role !== "founder") throw new RuleError("Only founders can also run nights.");
          await tx.update(users).set({ alsoPic: change === "also_pic_on", updatedAt: new Date() }).where(eq(users.id, userId));
        } else await tx.update(users).set({ status: change === "disable" ? "disabled" : "active", updatedAt: new Date() }).where(eq(users.id, userId));
        return "ok";
      },
      { reason: `staff ${change}` },
    ),
  );
  done(["/admin/settings"]);
  return typeof r === "string" ? undefined : r;
}
