import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { consents, settings } from "@/db/schema";
import type { Tx } from "@/db";

/** Current KOL Notice version and whether this person has accepted it. */
export async function noticeState(tx: Tx, personId: string) {
  const [s] = await tx.select({ v: settings.kolNoticeVersion }).from(settings).where(eq(settings.id, 1));
  const version = s?.v ?? "2026-10";
  const rows = await tx
    .select({ kind: consents.kind, version: consents.version, at: consents.acceptedAt })
    .from(consents)
    .where(and(eq(consents.personId, personId), isNull(consents.withdrawnAt)));
  const notice = rows.filter((r) => r.kind === "kol_notice").sort((a, b) => +b.at - +a.at);
  return {
    version,
    accepted: notice.some((r) => r.version === version),
    hadOlder: notice.length > 0 && !notice.some((r) => r.version === version),
    rows,
  };
}

/** "Thonglor · 22:30 – 03:30" */
export function timesLine(area: string | null, checkIn: string, checkOut: string, extra?: string | null) {
  return [area, `${checkIn} – ${checkOut}`, extra].filter(Boolean).join(" · ");
}

/** Payee readiness keys (payee_readiness view) → Thai / English labels. */
export const MISSING_LABEL: Record<string, [string, string]> = {
  legal_name: ["ชื่อตามบัตร", "legal name"],
  tax_id: ["เลขผู้เสียภาษี", "tax ID"],
  address: ["ที่อยู่", "address"],
  bank_account: ["บัญชีธนาคาร / พร้อมเพย์", "bank account / PromptPay"],
  bank_book: ["สำเนาสมุดบัญชี", "bank book copy"],
  id_copy: ["สำเนาบัตรประชาชน", "ID card copy"],
  verified_20: ["ยืนยันอายุ 20+", "20+ confirmation"],
  needs_review: ["รอผู้ก่อตั้งตรวจบัญชีใหม่", "new bank details waiting for review"],
};

export function missingText(keys: string[], lang: "th" | "en") {
  return keys.map((k) => (MISSING_LABEL[k] ? MISSING_LABEL[k][lang === "th" ? 0 : 1] : k)).join(", ");
}

/** Free-text block reason from the pay run → readable label, or null when it names no known field. */
export function blockReasonText(reason: string | null, lang: "th" | "en") {
  if (!reason) return null;
  const low = reason.toLowerCase();
  const hits = Object.keys(MISSING_LABEL).filter((k) => low.includes(k) || low.includes(k.replace(/_/g, " ")));
  return hits.length ? missingText(hits, lang) : null;
}
