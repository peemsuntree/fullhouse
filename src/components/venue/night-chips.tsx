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
  /** red dot — a shortlist is waiting for picks */
  dot?: boolean;
  /** closed / nothing that night */
  dim?: boolean;
  /** tonight — weekday in red */
  today?: boolean;
};

/** Date strip for switching nights (shortlist, requests, ratings). Scrolls sideways on phone. */
export function NightChips({ chips, tone = "brand", className }: { chips: Chip[]; tone?: "brand" | "ink"; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0", className)}>
      <div className="inline-flex border border-line bg-white">
        {chips.map((c, i) => (
          <Link
            key={c.href}
            href={c.href}
            scroll={false}
            className={cn(
              "relative flex w-[54px] flex-none flex-col items-center gap-0.5 py-2",
              i > 0 && "border-l border-line",
              c.active ? cn("text-white", tone === "brand" ? "bg-brand" : "bg-ink") : c.dim ? "text-faint" : "text-ink hover:bg-paper",
            )}
          >
            <span className={cn("text-[11px] uppercase", c.today && !c.active && "font-semibold text-brand")}>{c.dow}</span>
            <span className="display text-[24px] leading-none">{c.day}</span>
            <span className={cn("font-mono text-[10px]", c.active ? "text-white/80" : "text-muted")}>{c.status ?? "–"}</span>
            {c.dot && !c.active && <span className="absolute right-1 top-1 h-1.5 w-1.5 bg-brand" />}
          </Link>
        ))}
      </div>
    </div>
  );
}
