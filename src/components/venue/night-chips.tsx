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
      <div className="flex w-max gap-1.5">
        {chips.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            scroll={false}
            className={cn(
              "flex min-w-[60px] flex-none flex-col items-center gap-1 border px-2 py-2.5 whitespace-nowrap",
              c.active
                ? cn("text-white", tone === "brand" ? "border-brand bg-brand" : "border-ink bg-ink")
                : cn("border-line bg-white hover:border-ink", c.dim ? "text-faint" : "text-ink"),
            )}
          >
            <span className={cn("font-mono text-[10px] font-semibold uppercase leading-none", c.today && !c.active && "text-brand")}>{c.dow}</span>
            <span className="display text-[26px] leading-none">{c.day}</span>
            <span
              className={cn(
                "font-mono text-[10px] font-semibold leading-none",
                c.active ? "text-white/80" : c.dot ? "text-brand" : "text-muted",
              )}
            >
              {c.status ?? "–"}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
