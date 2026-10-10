"use client";
import { useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { baht, toSatang, fromSatang } from "@/lib/money";
import { fmtNight } from "@/lib/time";
import { Badge, Field, Input, Label, Notice, buttonClass, type Tone } from "@/components/ui";
import { Sheet, SubmitButton } from "@/components/ui/client";
import { holdPayoutAction, markPaidAction, releasePayoutAction } from "@/server/actions/money";
import type { PayRunRow } from "@/server/domain/payouts";

const FORM = { pnd3: "ภ.ง.ด.3", pnd53: "ภ.ง.ด.53" } as const;
const money2 = (v: string) => baht(v, { decimals: true });

function statusOf(r: PayRunRow): { label: string; tone: Tone; sub?: string | null } {
  if (toSatang(r.gross) < 0) return { label: "COMES OFF NEXT PAYOUT", tone: "warnSoft", sub: r.note };
  switch (r.status) {
    case "paid":
      return { label: r.certNumbers.length ? "PAID · 50 ทวิ ISSUED" : "PAID", tone: "okSoft", sub: r.certNumbers.join(", ") || null };
    case "blocked":
      return { label: `BLOCKED · ${r.reason ?? "DETAILS MISSING"}`, tone: "brandSoft" };
    case "on_hold":
      return { label: "ON HOLD", tone: "warnSoft", sub: r.reason };
    case "disputed":
      return { label: "ON HOLD · DISPUTED", tone: "warnSoft", sub: "Decide the dispute first" };
    case "part_paid":
      return { label: `PART PAID · ${money2(r.remNet)} LEFT`, tone: r.reason ? "brandSoft" : "warnSoft", sub: r.reason };
    default:
      return { label: `${r.kind === "adjustment" ? "TOP-UP" : "READY"} · ${FORM[r.form]}`, tone: "neutral", sub: r.kind === "adjustment" ? r.note : null };
  }
}

const isReady = (r: PayRunRow) => (r.status === "due" || r.status === "part_paid") && !r.reason && toSatang(r.gross) > 0;

/** Net actually transferred for a selection, after netting open overpayments per person. */
function transferFor(rows: PayRunRow[]) {
  const byPerson = new Map<string, { net: number; off: number }>();
  for (const r of rows) {
    const p = byPerson.get(r.personId) ?? { net: 0, off: toSatang(r.netOff) };
    p.net += toSatang(r.remNet);
    byPerson.set(r.personId, p);
  }
  let t = 0;
  for (const p of byPerson.values()) t += Math.max(0, p.net + p.off);
  return t;
}

export function PayRun({ rows, compact = false, kicker, today }: { rows: PayRunRow[]; compact?: boolean; kicker?: string; today: string }) {
  const ready = rows.filter(isReady);
  // due today or earlier are ticked by default
  const [sel, setSel] = useState<Set<string>>(() => new Set(ready.filter((r) => r.payBy <= today).map((r) => r.id)));
  const [open, setOpen] = useState(false);
  const selected = ready.filter((r) => sel.has(r.id));
  const blocked = rows.filter((r) => r.status === "blocked" || (r.status === "part_paid" && r.reason));
  const held = rows.filter((r) => r.status === "on_hold" || r.status === "disputed");
  const readyNet = transferFor(ready);
  const readyWht = ready.reduce((s, r) => s + toSatang(r.remGross) - toSatang(r.remNet), 0);
  const ordered = useMemo(() => {
    const rank = (r: PayRunRow) =>
      toSatang(r.gross) < 0 ? 1 : isReady(r) ? 0 : r.status === "blocked" || r.status === "part_paid" ? 2 : r.status === "paid" ? 4 : 3;
    return [...rows].sort((a, b) => rank(a) - rank(b) || b.night.localeCompare(a.night) || a.nickname.localeCompare(b.nickname));
  }, [rows]);
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const exportHref = `/admin/money/payrun/export${selected.length && selected.length !== ready.length ? `?ids=${selected.map((r) => r.id).join(",")}` : ""}`;

  const stats = [
    { l: "READY", v: `${ready.length} · ${compact ? baht(fromSatang(readyNet)) : money2(fromSatang(readyNet))}`, sub: "net to transfer" },
    { l: "WHT 3% WITHHELD", v: money2(fromSatang(readyWht)), sub: "one 50 ทวิ per payment" },
    { l: "BLOCKED", v: String(blocked.length), sub: "missing details", tone: blocked.length ? "text-brand" : "" },
    { l: "ON HOLD", v: String(held.length), sub: "founder hold · disputed" },
  ];

  const actions = (
    <div className={cn("flex gap-2", compact && "grid grid-cols-[90px_1fr]")}>
      <a href={exportHref} className={buttonClass("outlineInk", { size: compact ? "md" : "md" })}>
        {compact ? "CSV" : "Export transfer list (CSV)"}
      </a>
      <button type="button" disabled={!selected.length} onClick={() => setOpen(true)} className={cn(buttonClass("brand", { display: true }), "text-[18px]")}>
        MARK {selected.length} PAID…
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-4 lg:gap-[18px]">
      {!compact ? (
        <div className="flex items-end justify-between gap-4">
          <div>
            {kicker && <Label size={12}>{kicker}</Label>}
            <div className="display text-[56px] leading-none">PAY RUN</div>
          </div>
          {actions}
        </div>
      ) : (
        <div>
          {kicker && <Label size={11}>{kicker}</Label>}
          <div className="display text-[48px] leading-none">PAY RUN</div>
        </div>
      )}
      <div className={cn("grid gap-px border border-line bg-line", compact ? "grid-cols-2" : "grid-cols-4")}>
        {stats.map((s) => (
          <div key={s.l} className={cn("min-w-0 bg-white", compact ? "p-3" : "p-4")}>
            <Label size={compact ? 10 : 11}>{s.l}</Label>
            <div className={cn("display truncate", s.tone)} style={{ fontSize: compact ? 24 : 36, lineHeight: 1.1 }}>
              {s.v}
            </div>
            <div className="text-[12px] text-muted">{s.sub}</div>
          </div>
        ))}
      </div>

      {!rows.length ? (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">
          No payouts open. Payouts are built when a night locks (04:00, or check-out + 30 min).
        </div>
      ) : compact ? (
        <div className="flex flex-col gap-2">
          {ordered.map((r) => (
            <PhoneRow key={r.id} r={r} selectable={isReady(r)} on={sel.has(r.id)} onToggle={() => toggle(r.id)} />
          ))}
        </div>
      ) : (
        <div className="border border-line bg-white">
          <div className="grid items-center gap-2.5 border-b border-line px-4 py-2.5 label" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
            <span />
            <span>KOL</span>
            <span>VENUE · NIGHT</span>
            <span className="text-right">GROSS</span>
            <span className="text-right">WHT 3%</span>
            <span className="text-right">NET</span>
            <span>BANK / PROMPTPAY</span>
            <span>STATUS</span>
            <span />
          </div>
          {ordered.map((r) => (
            <DeskRow key={r.id} r={r} selectable={isReady(r)} on={sel.has(r.id)} onToggle={() => toggle(r.id)} />
          ))}
        </div>
      )}

      {compact ? (
        <div className="sticky bottom-[72px] z-20 -mx-4 border-t border-line bg-paper px-4 py-3">{actions}</div>
      ) : (
        <div className="text-[12px] text-muted">
          Payment is blocked while legal name, tax ID, address, bank account / PromptPay, ID copy or book bank copy is missing, the book bank name
          doesn&apos;t match the legal name, or the KOL isn&apos;t verified 20+. Mark paid asks for transfer ref and slip; several payments per payout
          allowed. An overpayment from a corrected night comes off the person&apos;s next payout.
        </div>
      )}

      <MarkPaidSheet open={open} onClose={() => setOpen(false)} rows={selected} today={today} />
    </div>
  );
}

const COLS = "40px minmax(0,1fr) minmax(0,1fr) 90px 90px 110px minmax(0,1.1fr) 170px 64px";

function Tick({ on, enabled, onClick, paid }: { on: boolean; enabled: boolean; onClick: () => void; paid?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!enabled}
      aria-pressed={on}
      className="flex h-[22px] w-[22px] items-center justify-center p-0 text-[12px] text-white"
      style={{
        border: `1.5px solid ${paid ? "#1F9D55" : enabled ? "#141111" : "#E2DCD7"}`,
        background: paid ? "#1F9D55" : on && enabled ? "#141111" : "#fff",
      }}
    >
      {on || paid ? "✓" : ""}
    </button>
  );
}

function RowActions({ r }: { r: PayRunRow }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  if (r.status === "disputed")
    return (
      <a href="/admin/m/inbox" className="font-mono text-[11px] font-semibold text-brand">
        DECIDE
      </a>
    );
  if (r.status === "paid" || toSatang(r.gross) < 0) return <span />;
  const run = (fn: () => Promise<{ error?: string } | undefined>) =>
    start(async () => {
      setErr(null);
      const res = await fn();
      if (res?.error) setErr(res.error);
      else router.refresh();
    });
  return (
    <span className="flex flex-col items-end">
      {r.status === "on_hold" ? (
        <button disabled={pending} className="font-mono text-[11px] font-semibold text-ink underline" onClick={() => run(() => releasePayoutAction(r.id))}>
          RELEASE
        </button>
      ) : (
        <button
          disabled={pending}
          className="font-mono text-[11px] font-semibold text-muted hover:text-ink"
          onClick={() => {
            const reason = window.prompt(`Hold ${r.nickname}'s payout for ${fmtNight(r.night)}? Reason (logged):`);
            if (reason) run(() => holdPayoutAction(r.id, reason));
          }}
        >
          HOLD
        </button>
      )}
      {err && <span className="text-[11px] text-brand">{err}</span>}
    </span>
  );
}

function DeskRow({ r, selectable, on, onToggle }: { r: PayRunRow; selectable: boolean; on: boolean; onToggle: () => void }) {
  const s = statusOf(r);
  const blocked = r.status === "blocked";
  return (
    <div
      className="grid items-center gap-2.5 border-b border-hair px-4 py-[11px] text-[13px] last:border-b-0"
      style={{ gridTemplateColumns: COLS, background: blocked ? "#FFF8F8" : "#fff" }}
    >
      <Tick on={on} enabled={selectable} onClick={onToggle} paid={r.status === "paid"} />
      <div className="flex min-w-0 flex-col">
        <span className="display truncate text-[18px] uppercase">{r.nickname}</span>
        <span className={cn("truncate font-mono text-[11px] font-medium", r.legalName ? "text-muted" : "text-brand")}>{r.legalName ?? "— missing"}</span>
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="truncate">{r.venues}</span>
        <span className="font-mono text-[11px] font-medium text-muted">
          {fmtNight(r.night).toUpperCase()}
          {r.kind === "adjustment" ? " · ADJ." : ""}
        </span>
      </div>
      <span className="text-right font-mono text-[12px] font-medium">{money2(r.gross)}</span>
      <span className="text-right font-mono text-[12px] font-medium text-muted">{money2(r.wht)}</span>
      <span className="flex flex-col items-end">
        <span className="font-mono text-[13px] font-semibold">{money2(r.status === "part_paid" ? r.remNet : r.net)}</span>
        {isReady(r) && toSatang(r.netOff) < 0 && <span className="font-mono text-[10.5px] font-semibold text-brand">{baht(r.netOff, { decimals: true })} owed</span>}
      </span>
      <span className={cn("truncate font-mono text-[12px] font-medium", blocked && r.bank === "—" ? "text-brand" : "text-ink")}>{r.bank}</span>
      <span className="flex min-w-0 flex-col items-start gap-0.5">
        <Badge tone={s.tone} size={10.5} className="max-w-full truncate">
          {s.label}
        </Badge>
        {s.sub && <span className="max-w-full truncate text-[11px] text-muted">{s.sub}</span>}
      </span>
      <RowActions r={r} />
    </div>
  );
}

function PhoneRow({ r, selectable, on, onToggle }: { r: PayRunRow; selectable: boolean; on: boolean; onToggle: () => void }) {
  const s = statusOf(r);
  return (
    <div className={cn("flex gap-3 border border-line bg-white p-3", r.status === "blocked" && "bg-brand-tint")} onClick={selectable ? onToggle : undefined}>
      <div className="pt-1">
        <Tick on={on} enabled={selectable} onClick={onToggle} paid={r.status === "paid"} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="display truncate text-[20px] uppercase">{r.nickname}</span>
          <span className="font-mono text-[14px] font-semibold">{money2(r.status === "part_paid" ? r.remNet : r.net)}</span>
        </div>
        <div className="flex justify-between gap-2 font-mono text-[11px] font-medium text-muted">
          <span className="truncate">
            {r.venues} · {fmtNight(r.night).toUpperCase()}
          </span>
          <span>WHT {money2(r.wht)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Badge tone={s.tone} size={10}>
            {s.label}
          </Badge>
          <span className="font-mono text-[11px] font-medium">{r.bank}</span>
        </div>
        {s.sub && <span className="text-[11px] text-muted">{s.sub}</span>}
        {(r.status === "on_hold" || r.status === "due" || r.status === "blocked") && toSatang(r.gross) > 0 && (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <RowActions r={r} />
          </div>
        )}
      </div>
    </div>
  );
}

function MarkPaidSheet({ open, onClose, rows, today }: { open: boolean; onClose: () => void; rows: PayRunRow[]; today: string }) {
  const [state, action] = useActionState(markPaidAction, undefined);
  const router = useRouter();
  const total = transferFor(rows);
  const people = new Set(rows.map((r) => r.personId)).size;
  return (
    <Sheet open={open} onClose={onClose} title={`MARK ${rows.length} PAID`}>
      {state?.ok ? (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">{state.ok}</Notice>
          <button
            type="button"
            className={buttonClass("ink", { block: true })}
            onClick={() => {
              onClose();
              router.refresh();
            }}
          >
            Done
          </button>
        </div>
      ) : (
        <form action={action} className="flex flex-col gap-3">
          {rows.map((r) => (
            <input key={r.id} type="hidden" name="payoutId" value={r.id} />
          ))}
          <div className="text-[13px] text-muted">
            {people} {people === 1 ? "person" : "people"} · transfer <b className="text-ink">{money2(fromSatang(total))}</b> net of 3% WHT. One 50 ทวิ is issued
            per payment with its number fixed now.
          </div>
          <Field label="PAID ON">
            <Input type="date" name="paidAt" defaultValue={today} max={today} required />
          </Field>
          <Field label="TRANSFER REFERENCE" hint="Bank batch or transfer reference">
            <Input name="transferRef" required placeholder="e.g. 2610100045" />
          </Field>
          <Field label="SLIP (IMAGE OR PDF)">
            <input type="file" name="slip" accept="image/*,application/pdf" className="text-[13px]" />
          </Field>
          {rows.length === 1 && (
            <Field label="PART PAYMENT — NET AMOUNT TRANSFERRED (OPTIONAL)" hint={`Leave empty to pay ${money2(rows[0].remNet)} in full. A part payment carries a pro-rata share of the WHT.`}>
              <Input name="amount" inputMode="decimal" placeholder={rows[0].remNet} />
            </Field>
          )}
          {state?.error && <Notice tone="brand">{state.error}</Notice>}
          <SubmitButton display size="lg" block pendingLabel="Recording…">
            MARK PAID · ISSUE 50 ทวิ
          </SubmitButton>
        </form>
      )}
    </Sheet>
  );
}

/** "Run night lock now" — POSTs the founder-only jobs route. */
export function RunTickButton({ className }: { className?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        disabled={pending}
        className="font-mono text-[11px] font-semibold text-ink underline disabled:opacity-40"
        onClick={() =>
          start(async () => {
            setMsg(null);
            const res = await fetch("/admin/money/jobs", { method: "POST" });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) setMsg(j.error ?? "Failed");
            else {
              const nights = j.lock?.nights?.length ?? 0;
              setMsg(`Locked ${j.lock?.locked ?? 0} night${j.lock?.locked === 1 ? "" : "s"} · ${nights} night${nights === 1 ? "" : "s"} of payouts built`);
              router.refresh();
            }
          })
        }
      >
        {pending ? "RUNNING…" : "RUN NIGHT LOCK NOW"}
      </button>
      {msg && <span className="font-mono text-[11px] text-muted">{msg}</span>}
    </span>
  );
}
