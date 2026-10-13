"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { marginPct } from "@/lib/money";
import { setRate, setTier } from "@/server/actions/rates";

const box = "flex h-10 items-center gap-1 border-[1.5px] px-2";
const inp = "w-full min-w-0 bg-transparent font-mono text-[14px] font-semibold outline-none";

/** Set a new rate (inserts a row; history kept). */
export function SetRateForm({
  personId,
  venueId,
  defaultPrice,
  defaultNet,
  today,
  lowPct,
}: {
  personId: string;
  venueId: string;
  defaultPrice: string;
  defaultNet: string;
  today: string;
  lowPct: number;
}) {
  const [vp, setVp] = useState(defaultPrice);
  const [np, setNp] = useState(defaultNet);
  const [from, setFrom] = useState(today);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const pct = vp ? marginPct(vp, np || "0") : null;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        setOk(false);
        start(async () => {
          const r = await setRate(personId, venueId, vp, np, from);
          if ("error" in r) setErr(r.error);
          else {
            setOk(true);
            router.refresh();
          }
        });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-0.5">
          <span className="label text-[9.5px]">VENUE PRICE</span>
          <span className={cn(box, "border-ink")}>
            <span className="font-mono text-[12px] font-semibold">฿</span>
            <input className={inp} inputMode="numeric" value={vp} onChange={(e) => setVp(e.target.value.replace(/[^\d]/g, ""))} />
          </span>
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="label text-[9.5px]">NET PAY</span>
          <span className={cn(box, "border-edge")}>
            <span className="font-mono text-[12px] font-semibold">฿</span>
            <input className={inp} inputMode="numeric" value={np} onChange={(e) => setNp(e.target.value.replace(/[^\d]/g, ""))} />
          </span>
        </label>
      </div>
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-0.5">
          <span className="label text-[9.5px]">EFFECTIVE FROM</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 border-[1.5px] border-edge bg-white px-2 text-[13px]" />
        </label>
        <button disabled={pending} className="h-10 bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-50">
          {pending ? "…" : "Set rate"}
        </button>
      </div>
      {pct !== null && (
        <span className={cn("font-mono text-[11px]", pct < lowPct ? "font-semibold text-warn-ink" : "text-muted")}>
          Margin {pct}%{pct < lowPct ? ` — under ${lowPct}%` : ""}
        </span>
      )}
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      {ok && <span className="text-[12px] font-semibold text-ok-ink">Saved.</span>}
    </form>
  );
}

/** One tier row with inline edit. */
export function TierRow({ id, label, venuePrice, netPay }: { id: string; label: string; venuePrice: string; netPay: string }) {
  const [vp, setVp] = useState(String(Math.round(Number(venuePrice))));
  const [np, setNp] = useState(String(Math.round(Number(netPay))));
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = Number(vp) !== Math.round(Number(venuePrice)) || Number(np) !== Math.round(Number(netPay));
  return (
    <div className="border-b border-hair px-4 py-1.5 last:border-b-0">
      <div className="grid grid-cols-[minmax(0,1fr)_74px_74px_44px] items-center gap-1.5 text-[12px]">
        <span>{label}</span>
        <input
          className="h-8 border border-edge px-1.5 text-right font-mono text-[12px] font-semibold outline-none focus:border-ink"
          value={vp}
          inputMode="numeric"
          onChange={(e) => setVp(e.target.value.replace(/[^\d]/g, ""))}
        />
        <input
          className="h-8 border border-edge px-1.5 text-right font-mono text-[12px] text-muted outline-none focus:border-ink"
          value={np}
          inputMode="numeric"
          onChange={(e) => setNp(e.target.value.replace(/[^\d]/g, ""))}
        />
        <button
          type="button"
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              setErr(null);
              const r = await setTier(id, vp, np);
              if ("error" in r) setErr(r.error);
              else router.refresh();
            })
          }
          className="h-8 bg-ink text-[11px] font-semibold text-white disabled:bg-chip disabled:text-faint"
        >
          {pending ? "…" : "Save"}
        </button>
      </div>
      {err && <div className="text-[11px] font-semibold text-brand">{err}</div>}
    </div>
  );
}

/** "Set" on a profile rate row → the rate form on its own line under the row (sits inside the row's grid). */
export function RateEdit(p: { personId: string; venueId: string; venuePrice: string | null; netPay: string | null; today: string; lowPct: number }) {
  const [open, setOpen] = useState(false);
  const whole = (v: string | null) => (v ? String(Math.round(Number(v))) : "");
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} className="justify-self-end font-mono text-[11px] font-semibold text-brand">
        {open ? "CLOSE" : "SET"}
      </button>
      {open && (
        <div className="col-span-full border-t border-hair pt-2.5">
          <SetRateForm personId={p.personId} venueId={p.venueId} defaultPrice={whole(p.venuePrice)} defaultNet={whole(p.netPay)} today={p.today} lowPct={p.lowPct} />
        </div>
      )}
    </>
  );
}
