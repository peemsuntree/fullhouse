/**
 * Money is numeric(12,2) in Postgres and arrives as strings. Do arithmetic in
 * satang (integers) to avoid float drift, then format.
 */
export type Money = string | number | null | undefined;

export function toSatang(v: Money): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Math.round(n * 100);
}
export function fromSatang(s: number): string {
  const neg = s < 0;
  const a = Math.abs(s);
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}
export function num(v: Money): number {
  return toSatang(v) / 100;
}
export function add(...vals: Money[]): string {
  return fromSatang(vals.reduce<number>((s, v) => s + toSatang(v), 0));
}
export function sub(a: Money, b: Money): string {
  return fromSatang(toSatang(a) - toSatang(b));
}
/** Multiply then round half-up to 2 decimals. */
export function mulRound(v: Money, rate: number): string {
  const x = (toSatang(v) * rate) / 100;
  return (Math.round((x + Number.EPSILON) * 100) / 100).toFixed(2);
}

/** ฿5,500 (no decimals) */
export function baht(v: Money, opts: { decimals?: boolean; sign?: boolean } = {}): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = num(v);
  const s = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: opts.decimals ? 2 : 0,
    maximumFractionDigits: opts.decimals ? 2 : 0,
  });
  return `${n < 0 ? "−" : opts.sign && n > 0 ? "+" : ""}฿${s}`;
}
/** 24,500.00 — documents */
export function amount(v: Money): string {
  return num(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** ฿28.7K */
export function bahtShort(v: Money): string {
  const n = num(v);
  const a = Math.abs(n);
  const s = a >= 1_000_000 ? `${(a / 1_000_000).toFixed(1)}M` : a >= 1000 ? `${(a / 1000).toFixed(1)}K` : `${a}`;
  return `${n < 0 ? "−" : ""}฿${s}`;
}
/** 126K / 9.8K / 1.2M */
/** Followers are stored as the exact count; lists show them short: 88,213 → "88.2K", 1,250,000 → "1.3M". */
export function followersShort(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}
/** Exact count for inputs: 88213 → "88,213". */
export function followersFull(n: number | null | undefined): string {
  return n === null || n === undefined ? "" : n.toLocaleString("en-US");
}
/** Typed follower count → integer. Only whole numbers ("88,213"); "88K" is refused so the exact count is kept. */
export function parseFollowers(v: string | null | undefined): number | null {
  const s = (v ?? "").replace(/[,\s]/g, "");
  if (!s) return null;
  if (!/^\d+$/.test(s)) throw new Error("Followers: enter the full number, e.g. 88,213");
  return Number(s);
}
/** Keep only digits while typing and group them: "88213" → "88,213". */
export function followersTyping(v: string): string {
  const d = v.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return d ? Number(d).toLocaleString("en-US") : "";
}
export function margin(venuePrice: Money, netPay: Money): string {
  return sub(venuePrice, netPay);
}
export function marginPct(venuePrice: Money, netPay: Money): number {
  const vp = toSatang(venuePrice);
  return vp ? Math.round(((vp - toSatang(netPay)) / vp) * 100) : 0;
}
