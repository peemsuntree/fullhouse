"use client";
import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** JOBS tab: open nights (K8) · post links (K4). */
export function JobsTabs({ active, badge }: { active: "nights" | "content"; badge?: number }) {
  const t = useT();
  const items = [
    { k: "nights", href: "/kol/nights", l: t("คืนที่เปิด", "Open nights") },
    { k: "content", href: "/kol/content", l: t("ส่งลิงก์โพสต์", "Post links") },
  ] as const;
  return (
    <div className="grid grid-cols-2 border border-line bg-white">
      {items.map((i) => (
        <Link
          key={i.k}
          href={i.href}
          className={cn("flex h-10 items-center justify-center gap-1.5 text-[13px] font-semibold", active === i.k ? "bg-ink text-white" : "text-muted")}
        >
          {i.l}
          {i.k === "content" && badge ? <span className="bg-brand px-1.5 font-mono text-[10px] leading-4 text-white">{badge}</span> : null}
        </Link>
      ))}
    </div>
  );
}
