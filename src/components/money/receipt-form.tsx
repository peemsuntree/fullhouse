"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, Input, Notice, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { amount as fmt } from "@/lib/money";
import { receiptWht } from "@/lib/tax";
import { recordReceiptAction, remindVenueCertAction, venueCertReceivedAction } from "@/server/actions/money";

type Inv = { id: string; number: string | null; venue: string; total: string; wht: string; netExpected: string; cashLeft: string; whtLeft: string; received: string };

/** F9 — record a receipt against an open invoice (part payments allowed). */
export function ReceiptForm({ inv, nextNumber, today, certStatus }: { inv: Inv; nextNumber: string; today: string; certStatus: string }) {
  const [state, action] = useActionState(recordReceiptAction, undefined);
  const [amt, setAmt] = useState(inv.cashLeft);
  const [whtEdited, setWhtEdited] = useState<string | null>(null);
  const auto = receiptWht(inv, { cashLeft: inv.cashLeft, whtLeft: inv.whtLeft }, amt || "0");
  const wht = whtEdited ?? auto;
  const leftAfter = Math.max(0, Number(inv.cashLeft) + Number(inv.whtLeft) - Number(amt || 0) - Number(wht || 0));
  return (
    <form action={action} className="flex flex-col gap-3 border-2 border-ink bg-white p-4" key={inv.id}>
      <input type="hidden" name="invoiceId" value={inv.id} />
      <span className="label">RECORD RECEIPT</span>
      <span className="display text-[28px] leading-none">
        {inv.number} · {inv.venue}
      </span>
      <span className="text-[12px] text-muted">
        Expected ฿{fmt(inv.netExpected)} · received so far ฿{fmt(inv.received)}
      </span>
      <Field label="AMOUNT RECEIVED">
        <Input name="amount" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))} className="font-mono" required />
      </Field>
      <Field label="VENUE WHT DEDUCTED (3%)" hint={whtEdited === null ? "Pro-rata; the rest of the WHT when this settles the invoice" : undefined}>
        <Input name="whtDeducted" inputMode="decimal" value={wht} onChange={(e) => setWhtEdited(e.target.value.replace(/[^\d.]/g, ""))} className="font-mono" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="DATE">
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
      <Notice tone={leftAfter > 0 ? "warn" : "ok"}>
        {leftAfter > 0
          ? `Part payment. Invoice stays open with ฿${fmt(leftAfter)} left (incl. WHT) after this receipt.`
          : "Invoice stays open with ฿0.00 left after this receipt → marked Paid."}
      </Notice>
      {state?.error && <Notice tone="brand">{state.error}</Notice>}
      {state?.ok && <Notice tone="ok">{state.ok}</Notice>}
      <SubmitButton display size="lg" pendingLabel="Recording…">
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
