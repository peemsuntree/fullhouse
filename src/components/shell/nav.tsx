"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export type NavItem = {
  href: string;
  label: React.ReactNode;
  /** small mono text on the right in the sidebar (e.g. "TONIGHT") */
  sub?: React.ReactNode;
  /** red count badge */
  badge?: React.ReactNode;
  /** match exact path only */
  exact?: boolean;
  /** hide on the phone tab bar */
  desktopOnly?: boolean;
};

function isActive(path: string, item: NavItem) {
  return item.exact ? path === item.href : path === item.href || path.startsWith(item.href + "/");
}

export function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  // the most specific match wins
  const active = items.filter((i) => isActive(path, i)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav className="flex flex-col gap-0.5 text-[14px]">
      {items.map((i) => {
        const on = active?.href === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn("flex items-center justify-between gap-2 px-2.5 py-2 font-semibold", on ? "bg-brand text-white" : "text-body2 hover:bg-paper")}
          >
            <span className="truncate">{i.label}</span>
            <span className={cn("shrink-0 font-mono text-[10.5px] font-medium", on ? "text-white" : i.badge ? "text-brand" : "text-muted")}>
              {i.badge ?? i.sub}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function TabBar({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const shown = items.filter((i) => !i.desktopOnly);
  const active = shown.filter((i) => isActive(path, i)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav
      className="sticky bottom-0 z-30 grid border-t border-line bg-white px-1 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0,1fr))` }}
    >
      {shown.map((i) => {
        const on = active?.href === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "flex h-[54px] flex-col items-center justify-center gap-0.5 border-t-[3px]",
              on ? "border-brand text-brand" : "border-transparent text-muted",
            )}
          >
            <span className="display text-[13px] leading-none">{i.label}</span>
            {i.badge ? <span className="font-mono text-[9px] font-semibold text-brand">{i.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
