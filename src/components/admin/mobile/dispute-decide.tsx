"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { decideDispute } from "@/server/actions/founder-mobile";
import { Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { StickyBar } from "./sticky-bar";

type Outcome = "attended" | "no_show";

/** M3 decision: toggle, required reason, consequence copy, sticky CONFIRM. */
export function DisputeDecide({
  bookingId,
  initial,
  copy,
}: {
  bookingId: string;
  initial: Outcome | null;
  copy: Record<Outcome, string>;
}) {
  const router = useRouter();
  const [outcome, setOutcome] = useState<Outcome | null>(initial);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Outcome | null>(null);
  const [pending, start] = useTransition();

  const confirm = () => {
    if (!outcome) return;
    setErr(null);
    start(async () => {
      const r = await decideDispute(bookingId, outcome, reason);
      if (r && "error" in r) setErr(r.error);
      else {
        setDone(outcome);
        router.refresh();
      }
    });
  };

  if (done)
    return (
      <div className="flex flex-col gap-3">
        <div className="bg-ok-soft px-3.5 py-3 text-[14px] font-semibold text-ok-ink">
          ✓ Set to {done === "attended" ? "Attended" : "No-show"} · venue and PIC told
        </div>
        <Link href="/admin/m/inbox" className="flex h-12 items-center justify-center bg-ink text-[15px] font-semibold text-white">
          Back to inbox
        </Link>
      </div>
    );

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label size={10}>Decision</Label>
        <div className="grid grid-cols-2 gap-2">
          {(["attended", "no_show"] as const).map((o) => {
            const on = outcome === o;
            return (
              <button
                key={o}
                type="button"
                onClick={() => setOutcome(o)}
                aria-pressed={on}
                className={cn(
                  "display flex h-14 items-center justify-center border-2 text-[22px]",
                  on ? (o === "attended" ? "border-ok bg-ok text-white" : "border-brand bg-brand text-white") : "border-edge bg-white text-ink",
                )}
              >
                {o === "attended" ? "Attended" : "No-show"}
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex flex-col gap-1.5">
        <Label size={10}>Reason (required · logged)</Label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          placeholder="e.g. Content posted 23:02 from inside the venue; door marked before she reached the list."
          className="min-h-[88px] w-full border-[1.5px] border-edge bg-white px-3.5 py-2.5 text-[15px] leading-relaxed outline-none placeholder:text-faint focus:border-ink"
        />
      </label>

      {outcome && <p className="text-[13px] leading-snug text-body2">{copy[outcome]}</p>}
      {err && <div className="text-[13px] font-semibold text-brand">{err}</div>}

      <StickyBar>
        <button
          type="button"
          onClick={confirm}
          disabled={!outcome || reason.trim().length < 3 || pending}
          className="display flex h-14 w-full items-center justify-center bg-brand text-[20px] text-white disabled:opacity-40"
        >
          {pending ? "…" : outcome ? `Confirm ${outcome === "attended" ? "attended" : "no-show"}` : "Pick a decision"}
        </button>
      </StickyBar>
    </>
  );
}
