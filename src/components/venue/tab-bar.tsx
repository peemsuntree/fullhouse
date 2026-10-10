"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export type VenueTab = { href: string; label: React.ReactNode; match: string[]; exact?: boolean; badge?: React.ReactNode };

/**
 * Phone tab bar for the venue portal (Home · Shortlist · Requests · Check-in · More).
 * "More" lights up for the pages behind it. Hidden on the shortlist screen, which
 * has its own picks tray at the bottom (design V2).
 */
export function VenueTabBar({ tabs }: { tabs: VenueTab[] }) {
  const path = usePathname();
  if (/^\/venue\/nights\/\d{4}-\d{2}-\d{2}/.test(path)) return null;
  const hit = (t: VenueTab) => (t.exact ? path === t.href : t.match.some((m) => path === m || path.startsWith(m + "/")));
  return (
    <nav
      className="sticky bottom-0 z-30 grid border-t border-line bg-white px-1 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0,1fr))` }}
    >
      {tabs.map((t) => {
        const on = hit(t);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn("flex h-[52px] flex-col items-center justify-center gap-0.5 border-t-[3px]", on ? "border-brand text-brand" : "border-transparent text-muted")}
          >
            <span className="display text-[14px] leading-none tracking-[.03em]">{t.label}</span>
            {t.badge ? <span className="font-mono text-[9px] font-semibold text-brand">{t.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
