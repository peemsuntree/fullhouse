"use client";
import { useRef, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { setNightSlots } from "@/server/actions/venue";

/**
 * − n + for one night's open slots. Saves after a short pause so tapping
 * + three times sends one change. Can't go below what's already confirmed.
 */
export function SlotStepper({
  night,
  value,
  min = 0,
  max = 60,
  disabled,
  size = "md",
  className,
}: {
  night: string;
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // follow the server value when it changes (after a save or a refresh)
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }

  function change(next: number) {
    const n = Math.max(min, Math.min(max, next));
    if (n === v) return;
    setV(n);
    setErr(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      start(async () => {
        const r = await setNightSlots(night, n);
        if (r && "error" in r) {
          setErr(r.error);
          setV(value);
        }
      });
    }, 450);
  }

  const btn = size === "lg" ? "h-12 w-12 text-[20px]" : "h-11 w-10 text-[18px]";
  return (
    <div className={cn("flex flex-col items-end gap-1", className)}>
      <div className={cn("flex items-center border bg-white", size === "lg" ? "border-[1.5px] border-ink" : "border-edge", pending && "opacity-70")}>
        <button type="button" aria-label="Fewer slots" className={btn} disabled={disabled || v <= min} onClick={() => change(v - 1)}>
          −
        </button>
        <span className={cn("display text-center", size === "lg" ? "min-w-10 text-[28px]" : "min-w-[30px] text-[22px]")}>{v}</span>
        <button type="button" aria-label="More slots" className={btn} disabled={disabled || v >= max} onClick={() => change(v + 1)}>
          +
        </button>
      </div>
      {err && <span className="max-w-[220px] text-right text-[11px] font-semibold leading-tight text-brand">{err}</span>}
    </div>
  );
}
