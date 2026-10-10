"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Month label that opens a year + month grid. `template` is a URL with __M__ where YYYY-MM goes. */
export function MonthPicker({ month, label, template }: { month: string; label: string; template: string }) {
  const router = useRouter();
  const [y0, m0] = month.split("-").map(Number);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(y0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const go = (m: number) => {
    setOpen(false);
    router.push(template.replace("__M__", `${year}-${String(m).padStart(2, "0")}`), { scroll: false });
  };

  return (
    <div ref={box} className="relative flex">
      <button
        type="button"
        onClick={() => {
          setYear(y0);
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className="flex items-center gap-1.5 px-2 font-mono text-[12px] font-semibold hover:bg-paper"
      >
        {label}
        <span className="text-[9px] text-muted">▾</span>
      </button>
      {open && (
        <div className="absolute right-1/2 top-full z-30 mt-1 w-[232px] translate-x-1/2 border-[1.5px] border-ink bg-white shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
          <div className="flex items-stretch border-b border-line">
            <button type="button" onClick={() => setYear(year - 1)} aria-label="Previous year" className="w-10 font-mono text-[16px] font-semibold hover:bg-paper">
              ‹
            </button>
            <span className="flex-1 py-2 text-center font-mono text-[13px] font-semibold">{year}</span>
            <button type="button" onClick={() => setYear(year + 1)} aria-label="Next year" className="w-10 font-mono text-[16px] font-semibold hover:bg-paper">
              ›
            </button>
          </div>
          <div className="grid grid-cols-3 gap-px bg-line p-px">
            {MONTHS.map((name, i) => {
              const on = year === y0 && i + 1 === m0;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => go(i + 1)}
                  className={cn("py-3 font-mono text-[12px] font-semibold", on ? "bg-ink text-white" : "bg-white hover:bg-paper")}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
