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
  const cell = "pb-0.5 font-mono text-[10.5px] font-semibold border-b-2";
  return (
    <div className={cn("flex items-center gap-3", pending && "opacity-60", className)}>
      <button type="button" className={cn(cell, !all ? "border-brand text-ink" : "border-transparent text-faint hover:text-ink")} onClick={() => set(false)}>
        {t("ร้านของฉัน", "MY VENUES")}
      </button>
      <button type="button" className={cn(cell, all ? "border-brand text-ink" : "border-transparent text-faint hover:text-ink")} onClick={() => set(true)}>
        {t("ทุกร้าน", "ALL VENUES")}
      </button>
    </div>
  );
}
