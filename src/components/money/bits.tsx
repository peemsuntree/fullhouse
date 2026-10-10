import Link from "next/link";
import { cn } from "@/lib/cn";
import { companyMissing } from "@/lib/tax";
import { MonthPicker } from "./month-picker";

/** Shared money-screen pieces (server-safe). */

export const MONO = "font-mono font-medium";

export function MoneyTitle({ title, sub, kicker, right }: { title: React.ReactNode; sub?: React.ReactNode; kicker?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {kicker && <div className="label" style={{ fontSize: 12 }}>{kicker}</div>}
        <div className="display text-[44px] leading-none lg:text-[56px]">{title}</div>
        {sub && <div className="mt-1 text-[14px] text-muted">{sub}</div>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function Tile({ l, v, sub, tone, inverse }: { l: React.ReactNode; v: React.ReactNode; sub?: React.ReactNode; tone?: "brand" | "ok" | "warn"; inverse?: boolean }) {
  return (
    <div className={cn("min-w-0 p-4", inverse ? "bg-brand text-white" : "bg-white")}>
      <div className={cn("font-mono text-[11px] font-medium", inverse ? "text-white" : "text-muted")}>{l}</div>
      <div className={cn("display truncate text-[30px] leading-tight lg:text-[36px]", tone === "brand" && "text-brand", tone === "ok" && "text-ok-ink", tone === "warn" && "text-warn-ink")}>{v}</div>
      {sub && <div className={cn("text-[12px]", inverse ? "text-white" : "text-muted")}>{sub}</div>}
    </div>
  );
}

export function Tiles({ children, cols }: { children: React.ReactNode; cols: number }) {
  return (
    <div className="grid gap-px border border-line bg-line" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {children}
    </div>
  );
}

export function Pill({ children, bg, fg, className }: { children: React.ReactNode; bg: string; fg: string; className?: string }) {
  return (
    <span className={cn("inline-block whitespace-nowrap px-[7px] py-1 font-mono text-[10.5px] font-semibold leading-none", className)} style={{ background: bg, color: fg }}>
      {children}
    </span>
  );
}

export function Panel({ title, children, right, className }: { title?: React.ReactNode; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("border border-line bg-white", className)}>
      {title && (
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3.5">
          <span className="display text-[24px]">{title}</span>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

/** "✓ COMPANY DETAILS COMPLETE · VAT OFF" or a red link to settings. */
export function CompanyChip({ s }: { s: Parameters<typeof companyMissing>[0] & { vatRegistered?: boolean } }) {
  const miss = companyMissing(s);
  if (!miss.length) return <Pill bg="#E6F4EC" fg="#1F7A45" className="px-2.5 py-1.5 text-[11px]">✓ COMPANY DETAILS COMPLETE · VAT {s?.vatRegistered ? "ON" : "OFF"}</Pill>;
  return (
    <Link href="/admin/settings" className="bg-brand-soft px-2.5 py-1.5 font-mono text-[11px] font-semibold text-brand">
      COMPANY DETAILS INCOMPLETE · {miss.join(", ").toUpperCase()} → SETTINGS
    </Link>
  );
}

/** ‹ OCT 2026 › month switcher */
export function MonthNav({ month, href, label }: { month: string; href: (m: string) => string; label: string }) {
  const [y, m] = month.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return (
    <div className="inline-flex min-h-11 items-stretch border-[1.5px] border-ink bg-white">
      <Link href={href(prev)} scroll={false} aria-label="Previous month" className="flex w-11 items-center justify-center font-mono text-[16px] font-semibold hover:bg-paper">
        ‹
      </Link>
      <MonthPicker month={month} label={label} template={href("__M__")} />
      <Link href={href(next)} scroll={false} aria-label="Next month" className="flex w-11 items-center justify-center font-mono text-[16px] font-semibold hover:bg-paper">
        ›
      </Link>
    </div>
  );
}

/** Venue credit (unspent prepaid budget) → short status label + colours. */
export function creditChip(c: { kind: string; status: string; applied?: string | null }): { t: string; bg: string; fg: string } {
  const inv = (n: string | null | undefined) => (n ? n.replace(/^INV-\d{4}-/, "INV-") : "DRAFT");
  if (c.kind === "refund") return c.status === "refunded" ? { t: "REFUNDED", bg: "#E6F4EC", fg: "#1F7A45" } : { t: "REFUND OWED", bg: "#FBEDEE", fg: "#D6121F" };
  if (c.kind === "carry_over") return c.status === "applied" ? { t: `CARRIED → ${inv(c.applied)}`, bg: "#E6F4EC", fg: "#1F7A45" } : { t: "CARRY · NEXT BUDGET", bg: "#FDF3DE", fg: "#9A6400" };
  return { t: "KEPT", bg: "#EFEAE6", fg: "#6B6360" };
}
