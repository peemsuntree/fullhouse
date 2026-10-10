"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { founderSetNight } from "@/server/actions/builder";

const field = "h-10 border-[1.5px] border-edge bg-white px-2.5 text-[14px] outline-none focus:border-ink";

/** Founder enters a night's slots on the venue's behalf (creates the night if missing), then opens the builder. */
export function NightCreateForm({
  venues,
  minDate,
  maxDate,
  basePath = "/admin/shortlists",
}: {
  venues: { id: string; name: string }[];
  minDate: string;
  maxDate: string;
  basePath?: string;
}) {
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const [night, setNight] = useState(minDate);
  const [slots, setSlots] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        start(async () => {
          const r = await founderSetNight(venueId, night, slots === "" ? null : Number(slots));
          if ("error" in r) setErr(r.error);
          else router.push(`${basePath}/${r.venueNightId}`);
        });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="label text-[10px]">VENUE</span>
        <select className={cn(field, "min-w-[160px]")} value={venueId} onChange={(e) => setVenueId(e.target.value)}>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="label text-[10px]">NIGHT</span>
        <input type="date" className={field} value={night} min={minDate} max={maxDate} onChange={(e) => setNight(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="label text-[10px]">OPEN SLOTS</span>
        <input inputMode="numeric" className={cn(field, "w-[90px]")} placeholder="—" value={slots} onChange={(e) => setSlots(e.target.value.replace(/[^\d]/g, ""))} />
      </label>
      <button disabled={pending || !venueId} className="h-10 bg-ink px-4 text-[13px] font-semibold text-white disabled:opacity-50">
        {pending ? "…" : "Set night + build"}
      </button>
      {err && <span className="w-full text-[12px] font-semibold text-brand">{err}</span>}
    </form>
  );
}

/** Inline "set slots" for a night the venue hasn't filled in (founder on the venue's behalf). */
export function SlotsInline({ venueId, night, current }: { venueId: string; night: string; current: number | null }) {
  const [v, setV] = useState(current === null ? "" : String(current));
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const save = (closed = false) =>
    start(async () => {
      setErr(null);
      const r = await founderSetNight(venueId, night, closed ? null : v === "" ? null : Number(v), closed);
      if ("error" in r) setErr(r.error);
      else router.refresh();
    });
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <input
          inputMode="numeric"
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ""))}
          placeholder="slots"
          className="h-8 w-[60px] border border-edge bg-white px-2 font-mono text-[12px] outline-none focus:border-ink"
        />
        <button type="button" disabled={pending || v === ""} onClick={() => save()} className="h-8 bg-ink px-2.5 text-[12px] font-semibold text-white disabled:opacity-40">
          {pending ? "…" : "Set"}
        </button>
        <button type="button" disabled={pending} onClick={() => save(true)} className="h-8 border border-edge px-2 text-[12px] text-muted">
          Closed
        </button>
      </div>
      {err && <span className="text-[11px] font-semibold text-brand">{err}</span>}
    </div>
  );
}
