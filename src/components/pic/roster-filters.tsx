"use client";
import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";

/** Search + filters for P7 (URL-driven so the server does the filtering). */
export function RosterFilters({ types }: { types: string[] }) {
  const t = useT();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [, start] = useTransition();

  const push = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    start(() => router.replace(`${path}?${next.toString()}`, { scroll: false }));
  };

  useEffect(() => {
    if ((sp.get("q") ?? "") === q) return;
    const h = setTimeout(() => push({ q: q.trim() || null }), 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const sel = "h-10 border border-line bg-white px-2.5 text-[13px] outline-none focus:border-ink";
  const list = sp.get("list") ?? "";
  const rest = sp.get("rest") === "7";
  const mine = sp.get("mine") === "1";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <label className="flex h-12 w-full items-center gap-2.5 border border-line bg-white px-3.5 lg:h-10 lg:w-[240px] lg:px-2.5">
          <span className="text-muted">⌕</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("ชื่อเล่น, IG, เบอร์", "Nickname, IG, phone")}
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint lg:text-[14px]"
          />
        </label>
        <div className="hidden flex-wrap gap-2 lg:flex">
          <select className={sel} value={list} onChange={(e) => push({ list: e.target.value || null })}>
            <option value="">List ▾</option>
            <option value="main">Main</option>
            <option value="kol">KOL</option>
            <option value="ff">F&amp;F</option>
            <option value="reserve">Reserve</option>
          </select>
          <select className={sel} value={sp.get("type") ?? ""} onChange={(e) => push({ type: e.target.value || null })}>
            <option value="">Type ▾</option>
            {types.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          <select className={sel} value={sp.get("status") ?? ""} onChange={(e) => push({ status: e.target.value || null })}>
            <option value="">Status ▾</option>
            {["new", "contacted", "confirmed", "active", "inactive", "blacklisted"].map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => push({ rest: rest ? null : "7" })} className={cn(sel, rest && "border-ink bg-ink text-white")}>
            {t("พัก ≥ 7 วัน", "Rest ≥ 7 days")}
          </button>
          <button type="button" onClick={() => push({ mine: mine ? null : "1" })} className={cn(sel, mine && "border-ink bg-ink text-white")}>
            {t("PIC: ของฉัน", "PIC: mine")}
          </button>
        </div>
      </div>
      {/* phone chips */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 lg:hidden">
        {[
          { k: "", l: t("ทั้งหมด", "All") },
          { k: "main", l: "Main" },
          { k: "kol", l: "KOL" },
          { k: "ff", l: "F&F" },
        ].map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => push({ list: c.k || null })}
            className={cn("shrink-0 px-3 py-2 text-[13px]", list === c.k ? "bg-ink font-semibold text-white" : "border border-line bg-white")}
          >
            {c.l}
          </button>
        ))}
        <button
          type="button"
          onClick={() => push({ rest: rest ? null : "7" })}
          className={cn("shrink-0 px-3 py-2 text-[13px]", rest ? "bg-ink font-semibold text-white" : "border border-line bg-white")}
        >
          {t("พัก ≥ 7 วัน", "Rest ≥ 7d")}
        </button>
        <button
          type="button"
          onClick={() => push({ mine: mine ? null : "1" })}
          className={cn("shrink-0 px-3 py-2 text-[13px]", mine ? "bg-ink font-semibold text-white" : "border border-line bg-white")}
        >
          {t("ของฉัน", "Mine")}
        </button>
      </div>
    </div>
  );
}
