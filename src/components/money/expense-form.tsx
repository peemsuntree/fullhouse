"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, Input, Notice, Select, buttonClass } from "@/components/ui";
import { Sheet, SubmitButton } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { addExpenseAction, attachExpenseReceiptAction, removeExpenseAction } from "@/server/actions/money";

export function AddExpense({ categories, today }: { categories: readonly string[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(addExpenseAction, undefined);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(buttonClass("brand", { display: true }), "text-[18px]")}>
        + ADD EXPENSE
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="ADD EXPENSE">
        <form action={action} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="DATE PAID">
              <Input type="date" name="datePaid" defaultValue={today} required />
            </Field>
            <Field label="CATEGORY">
              <Select name="category" required defaultValue="">
                <option value="" disabled>
                  Pick…
                </option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="DESCRIPTION">
            <Input name="description" required placeholder="PIC stipend · Nat · week 41" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="VENDOR">
              <Input name="vendor" />
            </Field>
            <Field label="AMOUNT (฿)">
              <Input name="amount" inputMode="decimal" required className="font-mono" />
            </Field>
          </div>
          <Field label="WHT WITHHELD (฿)" hint="If Full House withheld tax from this payment (3% services)">
            <Input name="whtWithheld" inputMode="decimal" defaultValue="0" className="font-mono" />
          </Field>
          <div className="flex gap-5 text-[14px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="taxInvoice" /> Tax invoice received
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="vatIncluded" /> Amount includes VAT
            </label>
          </div>
          <Field label="RECEIPT (IMAGE OR PDF)">
            <input type="file" name="receipt" accept="image/*,application/pdf" className="text-[13px]" />
          </Field>
          {state?.error && <Notice tone="brand">{state.error}</Notice>}
          {state?.ok && <Notice tone="ok">{state.ok}</Notice>}
          <SubmitButton display size="lg" block pendingLabel="Saving…">
            SAVE EXPENSE
          </SubmitButton>
        </form>
      </Sheet>
    </>
  );
}

export function ExpenseReceipt({ id, href }: { id: string; href: string | null }) {
  const [state, action] = useActionState(attachExpenseReceiptAction, undefined);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="flex items-center gap-2">
      {href ? (
        <a href={href} target="_blank" className="font-mono text-[11px] font-semibold text-ok-ink">
          ✓
        </a>
      ) : (
        <form action={action}>
          <input type="hidden" name="expenseId" value={id} />
          <label className="cursor-pointer font-mono text-[11px] font-semibold text-brand" title={state?.error}>
            MISSING
            <input type="file" name="receipt" accept="image/*,application/pdf" className="hidden" onChange={(e) => e.currentTarget.form?.requestSubmit()} />
          </label>
        </form>
      )}
      <button
        type="button"
        disabled={pending}
        className="font-mono text-[11px] text-faint hover:text-brand"
        title="Remove (kept in the change log)"
        onClick={() => {
          const reason = window.prompt("Remove this expense? Reason (logged):");
          if (reason) start(async () => {
            const r = await removeExpenseAction(id, reason);
            if (r?.error) alert(r.error);
            router.refresh();
          });
        }}
      >
        ✕
      </button>
    </span>
  );
}
