"use client";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { recordVenueRefundAction } from "@/server/actions/money";

/** F9 — "Record refund" on an open venue refund (date, transfer ref, slip). */
export function RefundAction({ id, today, min }: { id: string; today: string; min: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(recordVenueRefundAction, undefined);
  if (state?.ok) return <span className="font-mono text-[11px] font-semibold text-ok-ink">{state.ok}</span>;
  return (
    <span className="flex flex-col items-start gap-1">
      <button type="button" className="font-mono text-[11px] font-semibold text-brand" onClick={() => setOpen((o) => !o)}>
        RECORD REFUND…
      </button>
      {open && (
        <form action={action} className="flex flex-col gap-1.5">
          <input type="hidden" name="creditId" value={id} />
          <input type="date" name="paidAt" defaultValue={today} min={min} max={today} required aria-label="Refund date" className="border border-edge px-2 py-1 text-[12px]" />
          <input name="transferRef" placeholder="Transfer ref" required aria-label="Transfer ref" className="border border-edge px-2 py-1 font-mono text-[12px]" />
          <input type="file" name="slip" accept="image/*,application/pdf" aria-label="Slip" className="text-[11px]" />
          <SubmitButton size="sm" variant="ink" pendingLabel="Saving…">
            Save
          </SubmitButton>
          {state?.error && <span className="text-[11px] text-brand">{state.error}</span>}
        </form>
      )}
    </span>
  );
}
