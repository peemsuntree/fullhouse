/** Small formatting helpers shared by founder-mobile server + client components. */

/** "12m" / "3h" / "2d" since an ISO time. */
export function ago(isoAt: string | null | undefined, now = Date.now()): string {
  if (!isoAt) return "";
  const diff = now - new Date(isoAt).getTime();
  if (diff < 0) return ""; // seeded / clock-skewed future times
  const m = Math.round(diff / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

/** "attended" → "ATTENDED", "no_show" → "NO-SHOW", "no_entry" → "NO ENTRY" */
export function markLabel(m: string | null | undefined): string {
  if (!m) return "—";
  return m === "no_show" ? "NO-SHOW" : m === "no_entry" ? "NO ENTRY" : m.toUpperCase();
}
