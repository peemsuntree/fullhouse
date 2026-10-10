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

/** Date strip for switching nights (shortlist, requests, ratings). Scrolls sideways on phone. */
export function NightChips({ chips, tone = "brand", className }: { chips: Chip[]; tone?: "brand" | "ink"; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0", className)}>
      <div className="flex w-max gap-1.5">
        {chips.map((c) => {
          const closed = c.dim && !c.active;
          const cls = cn(
            "flex min-w-[60px] flex-none flex-col items-center gap-1 border px-2 py-2.5 whitespace-nowrap",
            c.active
              ? cn("text-white", tone === "brand" ? "border-brand bg-brand" : "border-ink bg-ink")
              : closed
                ? "cursor-not-allowed border-line bg-line/40 text-faint"
                : "border-line bg-white text-ink hover:border-ink",
          );
          const body = (
            <>
              <span className={cn("font-mono text-[10px] font-semibold uppercase leading-none", c.today && !c.active && "text-brand")}>{c.dow}</span>
              <span className="display text-[26px] leading-none">{c.day}</span>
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
