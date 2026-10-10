"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** K-app bottom tabs: HOME · JOBS · PAY · ME (EN in Anton, Thai underneath). */
const TABS = [
  { href: "/kol", en: "HOME", th: "หน้าแรก", match: (p: string) => p === "/kol" },
  { href: "/kol/nights", en: "JOBS", th: "งาน", match: (p: string) => /^\/kol\/(nights|content|bookings)/.test(p) },
  { href: "/kol/earnings", en: "PAY", th: "Income", match: (p: string) => /^\/kol\/(earnings|certificates)/.test(p) },
  { href: "/kol/profile", en: "ME", th: "โปรไฟล์", match: (p: string) => p.startsWith("/kol/profile") },
];

export function KolTabBar({ badges }: { badges?: Partial<Record<"home" | "jobs" | "pay" | "me", number>> }) {
  const path = usePathname();
  const keys = ["home", "jobs", "pay", "me"] as const;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto grid w-full max-w-[480px] grid-cols-4 border-t border-line bg-white px-1 pb-[max(env(safe-area-inset-bottom),10px)]">
      {TABS.map((t, i) => {
        const on = t.match(path);
        const b = badges?.[keys[i]];
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn("relative flex h-14 flex-col items-center justify-center gap-px border-t-[3px]", on ? "border-brand text-brand" : "border-transparent text-muted")}
          >
            <span className="display text-[15px] leading-none">{t.en}</span>
            <span className="text-[11px]">{t.th}</span>
            {b ? <span className="absolute right-[22%] top-1.5 min-w-4 bg-brand px-1 text-center font-mono text-[9px] font-semibold leading-4 text-white">{b}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
