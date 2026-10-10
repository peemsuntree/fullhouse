import Link from "next/link";
import { cn } from "@/lib/cn";

export type Chip = { href: string; label: string; active?: boolean };

/** Night switcher chips: "Sat 10 · 6/6" · "Sun 11 · shortlist" · "Wed 14 · curating". */
export function NightChips({ chips, tone = "brand", className }: { chips: Chip[]; tone?: "brand" | "ink"; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("-mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:justify-end lg:px-0", className)}>
      {chips.map((c) => (
        <Link
          key={c.href}
          href={c.href}
          className={cn(
            "flex-none whitespace-nowrap px-3 py-2 text-[13px]",
            c.active ? cn("font-semibold text-white", tone === "brand" ? "bg-brand" : "bg-ink") : "border border-line bg-white text-muted",
          )}
        >
          {c.label}
        </Link>
      ))}
    </div>
  );
}
