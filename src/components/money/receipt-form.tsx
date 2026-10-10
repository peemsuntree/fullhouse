"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, Input, Notice, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { amount as fmt } from "@/lib/money";
import { recordReceiptAction, remindVenueCertAction, venueCertReceivedAction } from "@/server/actions/money";

type Inv = { id: string; number: string | null; venue: string; total: string; wht: string; netExpected: string; cashLeft: string; whtLeft: string; received: string };

/** F9 — issue the receipt for an open invoice. Amounts come from the invoice and can't be changed. */
export function ReceiptForm({ inv, nextNumber, today, certStatus }: { inv: Inv; nextNumber: string; today: string; certStatus: string }) {
  const [state, action] = useActionState(recordReceiptAction, undefined);
  const row = (label: string, v: string, strong?: boolean) => (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={strong ? "display text-[24px] leading-none" : "font-mono text-[13px] font-semibold"}>฿{fmt(v)}</span>
    </div>
  );
  return (
    <form action={action} className="flex flex-col gap-3 border-2 border-ink bg-white p-4" key={inv.id}>
      <input type="hidden" name="invoiceId" value={inv.id} />
      <span className="label">ISSUE RECEIPT</span>
      <span className="display text-[28px] leading-none">
        {inv.number} · {inv.venue}
      </span>
      <div className="flex flex-col gap-1.5 border-y border-line py-3">
        {row("Invoice total", inv.total)}
        {Number(inv.received) > 0 && row("Received before", inv.received)}
        {Number(inv.whtLeft) > 0 && row("Venue WHT (3%)", inv.whtLeft)}
        {row("Amount received", inv.cashLeft, true)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="DATE RECEIVED">
          <Input type="date" name="date" defaultValue={today} max={today} required />
        </Field>
        <Field label="METHOD">
          <Select name="method" defaultValue="transfer">
            <option value="transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
          </Select>
        </Field>
      </div>
      <Field label="REFERENCE">
        <Input name="reference" placeholder="KBANK · ref 2610100045" />
      </Field>
      <Field label="PROOF (OPTIONAL)">
        <input type="file" name="file" accept="image/*,application/pdf" className="text-[13px]" />
      </Field>
      <div className="text-[12px] text-muted">Venue WHT cert: {certStatus}</div>
      {state?.error && <Notice tone="brand">{state.error}</Notice>}
      {state?.ok && <Notice tone="ok">{state.ok}</Notice>}
      <SubmitButton display size="lg" pendingLabel="Issuing…">
        ISSUE {nextNumber}
      </SubmitButton>
    </form>
  );
}

export function CertActions({ id, received, fileHref }: { id: string; received: boolean; fileHref: string | null }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [state, action] = useActionState(venueCertReceivedAction, undefined);
  const router = useRouter();
  if (received)
    return fileHref ? (
      <a href={fileHref} target="_blank" className="font-mono text-[11px] font-semibold text-brand">
        VIEW
      </a>
    ) : (
      <span className="font-mono text-[11px] text-muted">NO FILE</span>
    );
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="flex gap-3">
        <button
          type="button"
          disabled={pending}
          className="font-mono text-[11px] font-semibold text-brand"
          onClick={() =>
            start(async () => {
              const r = await remindVenueCertAction(id);
              setMsg(r?.error ?? "Reminder sent");
              router.refresh();
            })
          }
        >
          REMIND ON LINE
        </button>
        <button type="button" className="font-mono text-[11px] font-semibold text-ink" onClick={() => setOpen((o) => !o)}>
          RECEIVED…
        </button>
      </span>
      {msg && <span className="text-[11px] text-muted">{msg}</span>}
      {open && (
        <form action={action} className="flex flex-col gap-1.5">
          <input type="hidden" name="certId" value={id} />
          <input type="date" name="receivedAt" className="border border-edge px-2 py-1 text-[12px]" />
          <input type="file" name="file" accept="image/*,application/pdf" className="text-[11px]" />
          <SubmitButton size="sm" variant="ink">
            Save
          </SubmitButton>
          {state?.error && <span className="text-[11px] text-brand">{state.error}</span>}
        </form>
      )}
    </span>
  );
}
