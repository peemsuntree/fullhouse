import Link from "next/link";
import { cn } from "@/lib/cn";

export type Chip = {
  href: string;
  /** "SAT" / "ส." */
  dow: string;
  day: number;
  /** short status under the date: "9/10", "LIST", "–" */
  status?: string;
  active?: boolean;
  /** a shortlist is waiting for picks — status shown in red */
  dot?: boolean;
  /** closed / nothing that night — greyed out, not clickable */
  dim?: boolean;
  /** tonight — weekday in red */
  today?: boolean;
};

/** Date strip for switching nights (shortlist, requests, ratings). Full width, equal columns, never scrolls. */
export function NightChips({ chips, tone = "brand", className }: { chips: Chip[]; tone?: "brand" | "ink"; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("w-full", className)}>
      <div className="grid gap-1 lg:gap-1.5" style={{ gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))` }}>
        {chips.map((c) => {
          const closed = c.dim && !c.active;
          const cls = cn(
            "flex min-w-0 flex-col items-center gap-1 overflow-hidden border px-1 py-2.5 whitespace-nowrap lg:py-3",
            c.active
              ? cn("text-white", tone === "brand" ? "border-brand bg-brand" : "border-ink bg-ink")
              : closed
                ? "cursor-not-allowed border-line bg-line/40 text-faint"
                : "border-line bg-white text-ink hover:border-ink",
          );
          const body = (
            <>
              <span className={cn("font-mono text-[10px] font-semibold uppercase leading-none", c.today && !c.active && "text-brand")}>{c.dow}</span>
              <span className="display text-[24px] leading-none lg:text-[30px]">{c.day}</span>
              <span
                className={cn(
                  "font-mono text-[10px] font-semibold leading-none",
                  c.active ? "text-white/80" : closed ? "text-faint" : c.dot ? "text-brand" : "text-muted",
                )}
              >
                {c.status ?? "–"}
              </span>
            </>
          );
          // closed nights can't be opened
          return closed ? (
            <span key={c.href} aria-disabled="true" className={cls}>
              {body}
            </span>
          ) : (
            <Link key={c.href} href={c.href} scroll={false} className={cls}>
              {body}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
