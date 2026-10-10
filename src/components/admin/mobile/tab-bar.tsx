"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export type MobileTab = { href: string; label: string; badge?: string | null; exact?: boolean; /** other path prefixes that light this tab */ also?: string[] };

/**
 * Founder mobile bottom bar (TODAY · INBOX · PEOPLE · MONEY · MORE).
 * Unlike the shell TabBar it stays visible on desktop, where /admin/m is a
 * centered 480px column.
 */
export function FounderTabBar({ tabs }: { tabs: MobileTab[] }) {
  const path = usePathname();
  const under = (p: string) => path === p || path.startsWith(p + "/");
  const on = (t: MobileTab) => (t.exact ? path === t.href : under(t.href)) || !!t.also?.some(under);
  const active = tabs.filter(on).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav
      className="sticky bottom-0 z-30 grid border-t border-line bg-white px-1 pb-[max(env(safe-area-inset-bottom),10px)]"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0,1fr))` }}
    >
      {tabs.map((t) => {
        const isOn = active?.href === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              "flex h-[54px] flex-col items-center justify-center gap-[3px] border-t-[3px]",
              isOn ? "border-brand text-brand" : "border-transparent text-muted",
            )}
          >
            <span className="display text-[13px] leading-none">{t.label}</span>
            <span className={cn("h-[10px] font-mono text-[9px] font-semibold leading-none text-brand", !t.badge && "invisible")}>{t.badge ?? "0"}</span>
          </Link>
        );
      })}
    </nav>
  );
}
