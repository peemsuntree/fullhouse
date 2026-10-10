"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, Input, Notice, Select, Textarea, buttonClass } from "@/components/ui";
import { SubmitButton, Toggle } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { addHolidayAction, inviteStaffAction, removeHolidayAction, saveSettingsAction, setStaffAction } from "@/server/actions/money";

export type SettingsValues = {
  companyNameTh: string;
  companyNameEn: string;
  taxId: string;
  branch: string;
  addressTh: string;
  addressEn: string;
  bankForVenues: string;
  vatRegistered: boolean;
  whtRatePct: string;
  whtThreshold: string;
  incomeLine: number;
  payDayOffset: number;
  nightCutoffHour: number;
  nightLockHour: number;
  lockAfterCheckoutMinutes: number;
  lateMinutes: number;
  defaultTermsDays: number;
  lowMarginPct: string;
  kolNoticeVersion: string;
  supportPhone: string;
};

/** F14 — company + tax and time rules (one SAVE). */
export function SettingsForm({ v, missing }: { v: SettingsValues; missing: string[] }) {
  const [state, action] = useActionState(saveSettingsAction, undefined);
  const [vat, setVat] = useState(v.vatRegistered);
  return (
    <form action={action} className="flex flex-col gap-[18px]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          {missing.length > 0 && <Notice tone="brand">Documents can&apos;t be issued until these are filled in: {missing.join(", ")}.</Notice>}
          {state?.error && <Notice tone="brand">{state.error}</Notice>}
          {state?.ok && <Notice tone="ok">{state.ok}</Notice>}
        </div>
        <SubmitButton display className="text-[18px]" pendingLabel="SAVING…">
          SAVE
        </SubmitButton>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-2.5 border border-line bg-white p-4">
          <span className="display text-[22px]">COMPANY</span>
          <Field label="COMPANY NAME (TH)">
            <Input name="companyNameTh" defaultValue={v.companyNameTh} />
          </Field>
          <Field label="COMPANY NAME (EN)">
            <Input name="companyNameEn" defaultValue={v.companyNameEn} />
          </Field>
          <div className="grid grid-cols-[1fr_120px] gap-2">
            <Field label="TAX ID (13 DIGITS)">
              <Input name="taxId" defaultValue={v.taxId} inputMode="numeric" className="font-mono" />
            </Field>
            <Field label="BRANCH">
              <Input name="branch" defaultValue={v.branch} />
            </Field>
          </div>
          <Field label="ADDRESS (TH)">
            <Textarea name="addressTh" defaultValue={v.addressTh} rows={2} />
          </Field>
          <Field label="ADDRESS (EN)">
            <Textarea name="addressEn" defaultValue={v.addressEn} rows={2} />
          </Field>
          <Field label="BANK FOR VENUE PAYMENTS">
            <Input name="bankForVenues" defaultValue={v.bankForVenues} />
          </Field>
          <div className="flex items-center justify-between pt-1.5">
            <div className="flex flex-col">
              <span className="text-[14px] font-semibold">VAT registered</span>
              <span className="text-[12px] text-muted">{vat ? "On: VAT 7% added; documents titled tax invoice" : "Off: documents titled ใบแจ้งหนี้ / ใบเสร็จรับเงิน"}</span>
            </div>
            <Toggle on={vat} onChange={setVat} name="vatRegistered" />
          </div>
        </div>
        <div className="flex flex-col gap-2.5 border border-line bg-white p-4">
          <span className="display text-[22px]">TAX + TIME RULES</span>
          <Rule l="WHT rate on KOL payments (%)" name="whtRatePct" v={v.whtRatePct} hint="3% · every payment" />
          <Rule l="WHT minimum (฿, 0 = none)" name="whtThreshold" v={v.whtThreshold} />
          <Rule l="50 ทวิ income line (1–6)" name="incomeLine" v={v.incomeLine} />
          <Rule l="Pay day (days after the night)" name="payDayOffset" v={v.payDayOffset} hint="moved past holidays" />
          <Rule l="Night cut-off (hour)" name="nightCutoffHour" v={v.nightCutoffHour} hint="before → previous night" />
          <Rule l="Night lock (hour, next morning)" name="nightLockHour" v={v.nightLockHour} />
          <Rule l="…or check-out + (minutes)" name="lockAfterCheckoutMinutes" v={v.lockAfterCheckoutMinutes} />
          <Rule l="Late flag (minutes after check-in)" name="lateMinutes" v={v.lateMinutes} />
          <Rule l="Default venue terms (days)" name="defaultTermsDays" v={v.defaultTermsDays} />
          <Rule l="Low margin alert (%)" name="lowMarginPct" v={v.lowMarginPct} />
          <Rule l="KOL Notice version" name="kolNoticeVersion" v={v.kolNoticeVersion} text />
          <Rule l="Support phone (KOL briefs)" name="supportPhone" v={v.supportPhone} text />
        </div>
      </div>
    </form>
  );
}

function Rule({ l, name, v, hint, text }: { l: string; name: string; v: string | number; hint?: string; text?: boolean }) {
  return (
    <label className="flex items-center justify-between gap-3 border-b border-hair pb-2 text-[13px]">
      <span className="flex flex-col">
        <span className="text-muted">{l}</span>
        {hint && <span className="text-[11px] text-faint">{hint}</span>}
      </span>
      <input
        name={name}
        defaultValue={String(v)}
        inputMode={text ? "text" : "decimal"}
        className="h-9 w-24 border border-edge px-2 text-right font-mono text-[12px] font-semibold outline-none focus:border-ink"
      />
    </label>
  );
}

export function HolidayAdd() {
  const [state, action] = useActionState(addHolidayAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <Input type="date" name="date" required className="h-10 w-40" />
      <Input name="name" placeholder="Name" required className="h-10 w-44" />
      <SubmitButton size="sm" variant="ink">
        + ADD
      </SubmitButton>
      {state?.error && <span className="text-[12px] text-brand">{state.error}</span>}
    </form>
  );
}

export function HolidayChip({ date, label, name }: { date: string; label: string; name: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="inline-flex items-center gap-1.5 border border-edge px-2 py-1 font-mono text-[11px] font-medium" title={name}>
      {label}
      <button
        type="button"
        disabled={pending}
        className="text-faint hover:text-brand"
        onClick={() =>
          start(async () => {
            await removeHolidayAction(date);
            router.refresh();
          })
        }
        aria-label={`Remove ${name}`}
      >
        ✕
      </button>
    </span>
  );
}

export function InviteStaff() {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(inviteStaffAction, undefined);
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => setOpen((o) => !o)} className="self-end font-mono text-[12px] font-semibold text-brand">
        + INVITE
      </button>
      {open && (
        <form action={action} className="flex flex-col gap-2 border-t border-hair pt-2">
          <Input name="email" type="email" placeholder="email" required className="h-10" />
          <Input name="name" placeholder="name" className="h-10" />
          <Select name="role" defaultValue="pic" className="h-10">
            <option value="pic">PIC</option>
            <option value="founder">Founder</option>
            <option value="founder_pic">Founder + PIC</option>
            <option value="accountant">Accountant (view + CSV)</option>
          </Select>
          <SubmitButton size="sm" variant="ink">
            Send invite
          </SubmitButton>
          {state?.error && <span className="text-[12px] text-brand">{state.error}</span>}
          {state?.ok && <span className="break-all text-[12px] text-ok-ink">{state.ok}</span>}
        </form>
      )}
    </div>
  );
}

export function StaffMenu({ id, role, alsoPic, status, self }: { id: string; role: string; alsoPic: boolean; status: string; self: boolean }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const run = (c: "also_pic_on" | "also_pic_off" | "disable" | "enable") =>
    start(async () => {
      const r = await setStaffAction(id, c);
      setErr(r?.error ?? null);
      router.refresh();
    });
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span className="flex gap-2 font-mono text-[10.5px] font-semibold">
        {role === "founder" && (
          <button disabled={pending} className="text-muted hover:text-ink" onClick={() => run(alsoPic ? "also_pic_off" : "also_pic_on")} type="button">
            {alsoPic ? "− PIC" : "+ PIC"}
          </button>
        )}
        {!self &&
          (status === "disabled" ? (
            <button disabled={pending} className="text-ok-ink" onClick={() => run("enable")} type="button">
              ENABLE
            </button>
          ) : (
            <button disabled={pending} className="text-muted hover:text-brand" onClick={() => window.confirm("Disable this user? They can't sign in until enabled.") && run("disable")} type="button">
              DISABLE
            </button>
          ))}
      </span>
      {err && <span className="text-[11px] text-brand">{err}</span>}
    </span>
  );
}

export const tabClass = (on: boolean) => cn("px-4 py-2.5 text-[14px] font-semibold", on ? "bg-ink text-white" : "text-ink");
export { buttonClass };
