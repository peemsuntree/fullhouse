/**
 * KOL app building blocks (server-safe). Phone first: everything lives in a
 * centred 480px column (see src/app/kol/layout.tsx).
 */
import Link from "next/link";
import { Logo } from "@/components/ui";
import { cn } from "@/lib/cn";

export const ONBOARDING_STEPS: [string, string][] = [
  ["โปรไฟล์", "Profile"],
  ["รูป", "Photos"],
  ["รับเงิน", "Payment"],
  ["เอกสาร", "Documents"],
  ["20+", "20+"],
  ["ยินยอม", "Consent"],
];

/** Logo row at the top of each screen. */
export function KolTop({ right, href = "/kol" }: { right?: React.ReactNode; href?: string }) {
  return (
    <div className="flex items-center justify-between">
      <Link href={href} aria-label="Full House">
        <Logo width={43} />
      </Link>
      {right}
    </div>
  );
}

/** Mono kicker. */
export function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("font-mono text-[11px] font-medium text-muted", className)}>{children}</div>;
}

/** Anton/Kanit headline. */
export function Headline({ children, size = 48, className }: { children: React.ReactNode; size?: number; className?: string }) {
  return (
    <div className={cn("display", className)} style={{ fontSize: size, lineHeight: 1.05 }}>
      {children}
    </div>
  );
}

/** Section title, Anton 20–22. */
export function SectionTitle({ children, className, size = 22 }: { children: React.ReactNode; className?: string; size?: number }) {
  return (
    <div className={cn("display", className)} style={{ fontSize: size, lineHeight: 1.1 }}>
      {children}
    </div>
  );
}

/** Six-step progress bar (K1). `current` is 1-based. */
export function StepsBar({ current, reached, labels, hrefFor }: { current: number; reached: number; labels: string[]; hrefFor?: (n: number) => string }) {
  return (
    <div className="flex gap-[3px]">
      {labels.map((l, i) => {
        const n = i + 1;
        const bg = n < current ? "bg-ink" : n === current ? "bg-brand" : n <= reached ? "bg-edge" : "bg-line";
        const inner = (
          <>
            <div className={cn("h-[5px]", bg)} />
            <span className={cn("truncate text-[10px]", n === current ? "text-brand" : "text-muted")}>{l}</span>
          </>
        );
        return hrefFor && n <= reached && n !== current ? (
          <Link key={l} href={hrefFor(n)} className="flex min-w-0 flex-1 flex-col gap-1">
            {inner}
          </Link>
        ) : (
          <div key={l} className="flex min-w-0 flex-1 flex-col gap-1">
            {inner}
          </div>
        );
      })}
    </div>
  );
}

/** White bar pinned to the bottom of the 480px column (above the tab bar when `aboveTabs`). */
export function BottomBar({ children, className, aboveTabs }: { children: React.ReactNode; className?: string; aboveTabs?: boolean }) {
  return (
    <div
      className={cn(
        "fixed inset-x-0 z-30 mx-auto w-full max-w-[480px] bg-white px-4",
        aboveTabs ? "bottom-[calc(66px+max(env(safe-area-inset-bottom),10px))] border-t-[3px] border-brand py-3" : "bottom-0 border-t border-line pb-[max(env(safe-area-inset-bottom),20px)] pt-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Field label in mono, like the design ("ชื่อเล่น", "IG HANDLE"). */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[11px] font-medium text-muted">{children}</span>;
}

export const kolInput =
  "min-h-12 w-full border border-edge bg-white px-3 text-[15px] text-ink outline-none placeholder:text-faint focus:border-ink";

/** Coloured status pill. */
export function Pill({ tone, children, className }: { tone: "ok" | "warn" | "brand" | "muted" | "ink"; children: React.ReactNode; className?: string }) {
  const t = {
    ok: "bg-ok-soft text-ok-ink",
    warn: "bg-warn-soft text-warn-ink",
    brand: "bg-brand-soft text-brand",
    muted: "bg-chip text-muted",
    ink: "bg-ink text-white",
  }[tone];
  return <span className={cn("inline-flex shrink-0 items-center px-2 py-1 font-mono text-[11px] font-semibold leading-none", t, className)}>{children}</span>;
}

/** "ส. 10" date block used in night lists. */
export function DateBlock({ top, day, hot }: { top: string; day: string | number; hot?: boolean }) {
  return (
    <div className="flex w-[52px] shrink-0 flex-col">
      <span className={cn("font-mono text-[10px] font-medium", hot ? "text-brand" : "text-muted")}>{top}</span>
      <span className="display text-[26px] leading-[1.05]">{day}</span>
    </div>
  );
}
