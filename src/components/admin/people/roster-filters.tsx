"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { EDITABLE_STATUSES, STATUS_LABEL } from "./labels";

const sel =
  "h-[38px] border border-line bg-white px-2.5 pr-7 text-[13px] text-ink outline-none focus:border-ink appearance-none bg-[length:10px] bg-[right_10px_center] bg-no-repeat";
const caret = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M0 0h10L5 6z' fill='%236B6360'/%3E%3C/svg%3E\")" };

/** Search + filter row for the roster. Writes everything to the URL (?q=&type=…). */
export function RosterFilters({ types, pics }: { types: string[]; pics: { id: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const first = useRef(true);

  function push(patch: Record<string, string | null>) {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    start(() => router.replace(`${path}?${next.toString()}`, { scroll: false }));
  }

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => push({ q: q.trim() || null }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const v = (k: string) => sp.get(k) ?? "";
  const active = ["q", "type", "status", "rest", "pic", "payee"].some((k) => sp.get(k));

  return (
    <div className={cn("flex flex-wrap items-center gap-2 border-b border-line px-4 py-3", pending && "opacity-70")}>
      <div className="flex h-[38px] w-full items-center gap-2 border border-line px-2.5 sm:w-[240px]">
        <span className="text-faint">⌕</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nickname, IG, phone"
          className="h-full min-w-0 flex-1 text-[14px] outline-none placeholder:text-faint"
          aria-label="Search the roster"
        />
      </div>
      <select className={sel} style={caret} value={v("type")} onChange={(e) => push({ type: e.target.value })} aria-label="Type">
        <option value="">Type</option>
        {types.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <select className={sel} style={caret} value={v("status")} onChange={(e) => push({ status: e.target.value })} aria-label="Status">
        <option value="">Status</option>
        {[...EDITABLE_STATUSES, "blacklisted"].map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <select className={sel} style={caret} value={v("rest")} onChange={(e) => push({ rest: e.target.value })} aria-label="Rest">
        <option value="">Rest</option>
        {[3, 7, 14, 30, 60].map((d) => (
          <option key={d} value={String(d)}>
            Rest ≥ {d}d
          </option>
        ))}
      </select>
      <select className={sel} style={caret} value={v("pic")} onChange={(e) => push({ pic: e.target.value })} aria-label="PIC">
        <option value="">PIC</option>
        {pics.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value="none">No PIC</option>
      </select>
      <select className={sel} style={caret} value={v("payee")} onChange={(e) => push({ payee: e.target.value })} aria-label="Payee">
        <option value="">Payee</option>
        <option value="ready">Ready to pay</option>
        <option value="missing">Missing details</option>
        <option value="review">Bank change to review</option>
      </select>
      {active && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            const list = sp.get("list");
            start(() => router.replace(list ? `${path}?list=${list}` : path, { scroll: false }));
          }}
          className="font-mono text-[11px] font-semibold text-brand"
        >
          CLEAR
        </button>
      )}
    </div>
  );
}
