"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  issueInvoiceAction,
  issuePeriodAction,
  prepaidInvoiceAction,
  reconcileAction,
  saveDraftAction,
  voidInvoiceAction,
} from "@/server/actions/money";

type Props = {
  state: string;
  mode: string;
  venueId: string;
  start: string;
  end: string;
  invoiceId: string | null;
  invoiceStatus: string | null;
  budgetInvoiceId: string | null;
  budgetStatus: string | null;
  nextNumber: string;
  canIssue: boolean;
};

const CREDIT_WORD: Record<string, string> = { refund: "Refund owed", carry_over: "Carry over", kept: "Kept" };
const thb = (v: string) => `฿${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
function reconciledMsg(r: unknown) {
  const x = r as { over?: string; credit?: { kind: string; amount: string } | null } | undefined;
  if (x?.credit) return `Reconciled · ${CREDIT_WORD[x.credit.kind] ?? x.credit.kind} ${thb(x.credit.amount)}`;
  if (x?.over && Number(x.over) > 0) return `Reconciled · over ${thb(x.over)} · overage draft`;
  return "Reconciled";
}

/** Buttons under the F8 review panel. */
export function BillingActions(p: Props) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<unknown>, ok?: (r: unknown) => string | null) =>
    start(async () => {
      setErr(null);
      setMsg(null);
      const r = (await fn()) as { error?: string } | undefined;
      if (r && typeof r === "object" && "error" in r && r.error) setErr(r.error);
      else {
        setMsg(ok?.(r) ?? null);
        router.refresh();
      }
    });
  const big = cn(buttonClass("brand", { display: true }), "h-[50px] text-[18px]");
  const out = cn(buttonClass("outlineInk"), "h-[50px] text-[14px]");
  let main: React.ReactNode = null;
  let side: React.ReactNode = null;

  const preview = (id: string) => (
    <a href={`/docs/invoice/${id}`} target="_blank" className={out}>
      Preview PDF
    </a>
  );
  const prepaidFlow = p.mode === "prepaid_weekly" && (p.budgetInvoiceId || p.state === "issue_budget");
  if (prepaidFlow) {
    if (p.state === "issue_budget" || (p.budgetInvoiceId && p.budgetStatus === "draft")) {
      main = (
        <button disabled={pending || !p.canIssue} className={big} onClick={() => run(() => prepaidInvoiceAction(p.venueId, p.start), (r) => `Issued ${(r as { number: string }).number}`)}>
          ISSUE BUDGET {p.nextNumber}
        </button>
      );
    } else if (p.state === "reconcile" && p.budgetInvoiceId) {
      main = (
        <button disabled={pending} className={big} onClick={() => run(() => reconcileAction(p.budgetInvoiceId!), reconciledMsg)}>
          RECONCILE WEEK
        </button>
      );
    }
    if (p.invoiceId && p.invoiceStatus === "draft") {
      main = (
        <button disabled={pending || !p.canIssue} className={big} onClick={() => run(() => issueInvoiceAction(p.invoiceId!), (r) => `Issued ${(r as { number: string }).number}`)}>
          ISSUE OVERAGE {p.nextNumber}
        </button>
      );
      side = preview(p.invoiceId);
    } else if (p.budgetInvoiceId) side = preview(p.budgetInvoiceId);
  } else if (p.invoiceId && p.invoiceStatus !== "draft") {
    side = preview(p.invoiceId);
    if (p.invoiceStatus === "issued")
      main = (
        <button
          disabled={pending}
          className={out}
          onClick={() => {
            const reason = window.prompt("Void this invoice? Reason (logged):");
            if (reason) run(() => voidInvoiceAction(p.invoiceId!, reason), () => "Voided");
          }}
        >
          Void invoice…
        </button>
      );
  } else if (p.state === "review" || p.state === "draft") {
    // nothing on an invoice is edited by hand — preview it, then issue
    side = p.invoiceId ? (
      preview(p.invoiceId)
    ) : (
      <button
        disabled={pending}
        className={out}
        onClick={() => {
          const tab = window.open("", "_blank");
          run(
            async () => {
              const r = await saveDraftAction(p.venueId, p.start, p.end);
              if (r && "id" in r && r.id && tab) tab.location.href = `/docs/invoice/${r.id}`;
              else tab?.close();
              return r;
            },
            () => null,
          );
        }}
      >
        Preview PDF
      </button>
    );
    main = (
      <button disabled={pending || !p.canIssue} className={big} onClick={() => run(() => issuePeriodAction(p.venueId, p.start, p.end), (r) => `Issued ${(r as { number: string }).number}`)}>
        ISSUE {p.nextNumber}
      </button>
    );
  }
  if (!main && !side && !err && !msg) return null;
  return (
    <div className="flex flex-col gap-2 px-4 pb-4">
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        {side ?? <span />}
        {main ?? <span />}
      </div>
      {err && <div className="bg-brand-soft px-3 py-2 text-[12px] font-semibold text-brand">{err}</div>}
      {msg && <div className="bg-ok-soft px-3 py-2 text-[12px] font-semibold text-ok-ink">{msg}</div>}
    </div>
  );
}
