"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { founderCancelBooking, founderMarkDoor, founderResolveDispute } from "@/app/admin/(desk)/bookings/actions";

type Act = "cancel" | "resolve_attended" | "resolve_no_show" | "mark_attended" | "mark_no_show";

/** Founder actions on one booking — every one takes a reason (written to the change log). */
export function BookingActions({ id, status, locked }: { id: string; status: string; locked: boolean }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<Act | null>(null);
  const router = useRouter();

  const canCancel = status === "requested" || status === "confirmed";
  const disputed = status === "disputed";
  const canMark = ["confirmed", "attended", "no_show", "no_entry", "disputed"].includes(status);

  const go = (a: Act) => {
    setErr(null);
    setDone(null);
    setBusy(a);
    start(async () => {
      const r =
        a === "cancel"
          ? await founderCancelBooking(id, reason)
          : a === "resolve_attended" || a === "resolve_no_show"
            ? await founderResolveDispute(id, a === "resolve_attended" ? "attended" : "no_show", reason)
            : await founderMarkDoor(id, a === "mark_attended" ? "attended" : "no_show", reason);
      setBusy(null);
      if (r && "error" in r) setErr(r.error);
      else {
        setDone("Saved.");
        setReason("");
        router.refresh();
      }
    });
  };

  if (!canCancel && !disputed && !canMark) return <span className="text-[13px] text-muted">No actions for a {status} booking.</span>;

  const btn = (a: Act, label: string, cls: string, disabled?: boolean) => (
    <button type="button" disabled={pending || disabled} onClick={() => go(a)} className={cn("h-11 px-3 text-[13px] font-semibold disabled:opacity-40", cls)}>
      {busy === a ? "…" : label}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="label text-[10px]">REASON (REQUIRED · GOES IN THE HISTORY)</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          placeholder="e.g. Venue confirmed by phone she arrived 23:10"
          className="border-[1.5px] border-edge bg-white px-3 py-2 text-[14px] outline-none focus:border-ink"
        />
      </label>
      {disputed && (
        <div className="flex flex-col gap-1.5">
          <span className="label text-[10px]">DECIDE THE DISPUTE</span>
          <div className="grid grid-cols-2 gap-2">
            {btn("resolve_attended", "Attended", "bg-ok text-white", reason.trim().length < 3)}
            {btn("resolve_no_show", "No-show", "bg-brand text-white", reason.trim().length < 3)}
          </div>
        </div>
      )}
      {canMark && !disputed && (
        <div className="flex flex-col gap-1.5">
          <span className="label text-[10px]">{locked ? "CHANGE STATUS AFTER LOCK (FULL HOUSE SIDE)" : "MARK AT THE DOOR (FULL HOUSE SIDE)"}</span>
          <div className="grid grid-cols-2 gap-2">
            {btn("mark_attended", "Attended", "border-[1.5px] border-ink bg-white", status === "attended" || (locked && reason.trim().length < 3))}
            {btn("mark_no_show", "No-show", "border-[1.5px] border-ink bg-white", status === "no_show" || (locked && reason.trim().length < 3))}
          </div>
          <span className="text-[11px] leading-snug text-muted">
            Recorded as the PIC side. If the venue recorded something different the booking becomes Disputed.
            {locked ? " The night is locked — changes after payout become adjustments." : ""}
          </span>
        </div>
      )}
      {canCancel && (
        <div className="flex flex-col gap-1.5">
          <span className="label text-[10px]">CANCEL</span>
          {btn("cancel", "Cancel booking", "border-[1.5px] border-brand bg-white text-brand", reason.trim().length < 3)}
          <span className="text-[11px] text-muted">The slot reopens and the venue can pick again from its shortlist.</span>
        </div>
      )}
      {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
      {done && <span className="text-[13px] font-semibold text-ok-ink">{done}</span>}
    </div>
  );
}
