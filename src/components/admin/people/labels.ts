/** Shared labels/tones for founder people screens (server + client safe). */
import type { Tone } from "@/components/ui";

export const LIST_LABEL: Record<string, string> = { main: "Main", kol: "KOL", ff: "F&F", reserve: "Reserve" };
export const LIST_ORDER = ["main", "kol", "ff", "reserve"] as const;

export const STATUS_LABEL: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  confirmed: "Confirmed",
  active: "Active",
  inactive: "Inactive",
  blacklisted: "Blacklisted",
};
export const STATUS_TONE: Record<string, Tone> = {
  new: "brandSoft",
  contacted: "neutral",
  confirmed: "neutral",
  active: "okSoft",
  inactive: "neutral",
  blacklisted: "brand",
};
export const EDITABLE_STATUSES = ["new", "contacted", "confirmed", "active", "inactive"] as const;

export const OFFER_LABEL: Record<string, string> = {
  standard_bottle: "Standard Bottle",
  premium_bottle: "Premium Bottle",
  bottle_service: "Bottle Service",
};
export const FEE_LABEL: Record<string, string> = { none: "None", standard: "Standard", upper: "Upper", content: "Content" };
export const OFFERS = ["standard_bottle", "premium_bottle", "bottle_service"] as const;
export const FEES = ["none", "standard", "upper", "content"] as const;

export const MISSING_LABEL: Record<string, string> = {
  legal_name: "legal name",
  tax_id: "tax ID",
  address: "address",
  bank_account: "bank account",
  bank_book: "book bank copy",
  id_copy: "ID copy",
  verified_20: "20+ not verified",
  needs_review: "bank change to review",
};

export function payeeSummary(missing: string[] | null | undefined): { label: string; ok: boolean } {
  if (!missing) return { label: "No details", ok: false };
  if (!missing.length) return { label: "✓ Ready", ok: true };
  if (missing.includes("needs_review")) return { label: "Bank change to review", ok: false };
  if (missing.length === 1) return { label: `Missing ${MISSING_LABEL[missing[0]] ?? missing[0]}`, ok: false };
  return { label: `${missing.length} missing`, ok: false };
}

export function listsLabel(lists: readonly string[]) {
  return LIST_ORDER.filter((l) => lists.includes(l))
    .map((l) => LIST_LABEL[l])
    .join(" · ") || "—";
}

export const JOIN_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "NEW", tone: "brandSoft" },
  held: { label: "HELD · MATCH", tone: "brand" },
  waitlisted: { label: "WAITLIST", tone: "neutral" },
  declined: { label: "DECLINED", tone: "neutral" },
  approved: { label: "APPROVED", tone: "okSoft" },
};

/** "2h ago" / "yesterday" / "8 Oct" */
export function ago(at: Date | string | null | undefined, now = new Date()) {
  if (!at) return "—";
  const d = typeof at === "string" ? new Date(at) : at;
  const min = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  if (h < 48) return "yesterday";
  const days = Math.round(h / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
}

/** "10 Oct 2026, 21:40" in Bangkok */
export function fmtStamp(at: Date | string | null | undefined, withTime = true) {
  if (!at) return "—";
  const d = typeof at === "string" ? new Date(at) : at;
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
    timeZone: "Asia/Bangkok",
  });
}

/** "2026-10-01" → "1 Oct" */
export function shortDate(iso: string | null | undefined, year = false) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  return year ? `${d} ${mon} ${y}` : `${d} ${mon}`;
}
