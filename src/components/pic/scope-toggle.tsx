"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setPicScope } from "@/server/actions/pic";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** Founders acting as PIC: my venues ⇄ all venues. */
export function ScopeToggle({ all, className }: { all: boolean; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (v: boolean) =>
    start(async () => {
      await setPicScope(v);
      router.refresh();
    });
  const cell = "h-[30px] px-2 font-mono text-[10.5px] font-semibold";
  return (
    <div className={cn("grid grid-cols-2 border border-edge bg-white", pending && "opacity-60", className)}>
      <button type="button" className={cn(cell, !all ? "bg-ink text-white" : "text-ink")} onClick={() => set(false)}>
        {t("ร้านของฉัน", "MY VENUES")}
      </button>
      <button type="button" className={cn(cell, all ? "bg-ink text-white" : "text-ink")} onClick={() => set(true)}>
        {t("ทุกร้าน", "ALL")}
      </button>
    </div>
  );
}
