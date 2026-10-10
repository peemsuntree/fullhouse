"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export type PicTab = { href: string; en: string; th: string; badge?: number; exact?: boolean };

/** Phone bottom tabs (design: Anton EN over small Thai, red top line when active). */
export function PicTabs({ items }: { items: PicTab[] }) {
  const path = usePathname();
  const match = (i: PicTab) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
  const active = items.filter(match).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav
      className="sticky bottom-0 z-30 grid border-t border-line bg-white px-1 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}
    >
      {items.map((i) => {
        const on = active?.href === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "flex h-14 flex-col items-center justify-center gap-px border-t-[3px]",
              on ? "border-brand text-brand" : "border-transparent text-muted",
            )}
          >
            <span className="display text-[14px] leading-none">
              {i.en}
              {i.badge ? <span className="text-brand"> {i.badge}</span> : null}
            </span>
            <span className="text-[10.5px] leading-tight">{i.th}</span>
          </Link>
        );
      })}
    </nav>
  );
}
