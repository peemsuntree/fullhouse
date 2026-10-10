/** Booking status colours + labels for the founder bookings board (F6). */
export const STATUS_ORDER = ["attended", "confirmed", "requested", "no_show", "no_entry", "disputed", "declined", "cancelled"] as const;
export type BookingStatus = (typeof STATUS_ORDER)[number];

export const STATUS_META: Record<BookingStatus, { label: string; color: string; badge: string }> = {
  attended: { label: "ATTENDED", color: "#1F9D55", badge: "bg-ok-soft text-ok-ink" },
  confirmed: { label: "CONFIRMED", color: "#141111", badge: "bg-chip text-ink" },
  requested: { label: "REQUESTED", color: "#CFC7C1", badge: "bg-chip text-muted" },
  no_show: { label: "NO-SHOW", color: "#D6121F", badge: "bg-brand-soft text-brand" },
  no_entry: { label: "NO ENTRY", color: "#8A1018", badge: "bg-brand text-white" },
  disputed: { label: "DISPUTED", color: "#F2B544", badge: "bg-warn-soft text-warn-ink" },
  declined: { label: "DECLINED", color: "#EFEAE6", badge: "bg-chip text-faint" },
  cancelled: { label: "CANCELLED", color: "#EFEAE6", badge: "bg-chip text-faint" },
};

/** Statuses that hold a slot. */
export const ACTIVE = new Set(["requested", "confirmed", "attended", "disputed"]);
