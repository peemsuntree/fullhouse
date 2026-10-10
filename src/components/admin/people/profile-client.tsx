"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Notice, Photo, Select, Textarea } from "@/components/ui";
import { ActionButton, Sheet, Toggle } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { approveBankDetailsAction, revealPayeeAction, updatePersonAction, type PersonEdit, type RevealedPayee } from "@/server/actions/founder-people";
import { EDITABLE_STATUSES, FEE_LABEL, FEES, LIST_LABEL, LIST_ORDER, OFFER_LABEL, OFFERS, STATUS_LABEL } from "./labels";

/* ───────── photos ───────── */

export function ProfilePhotos({ photos, dim }: { photos: { id: string; url: string | null }[]; dim?: boolean }) {
  const [i, setI] = useState(0);
  const cur = photos[i];
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Photo src={cur?.url} ratio="3/4" className="w-full" dim={dim} />
        <span className="absolute bottom-2 left-2 bg-white/85 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
          {photos.length ? `PHOTO ${i + 1} OF ${photos.length}` : "NO PHOTOS"}
        </span>
      </div>
      {photos.length > 1 && (
        <div className="grid grid-cols-4 gap-1">
          {photos.map((p, k) => (
            <button key={p.id} type="button" onClick={() => setI(k)} className={cn("outline-offset-[-2px]", k === i && "outline-2 outline-ink")} aria-label={`Photo ${k + 1}`}>
              <Photo src={p.url} ratio="1" className="w-full" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────── edit person ───────── */

export function EditPersonButton({ id, initial, pics, types }: { id: string; initial: PersonEdit; pics: { id: string; name: string }[]; types: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<PersonEdit>(initial);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof PersonEdit>(k: K, val: PersonEdit[K]) => setV((x) => ({ ...x, [k]: val }));
  const blacklisted = initial.status === "blacklisted";
  const txt = (k: keyof PersonEdit) => ({
    value: (v[k] as string | null) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, (e.target.value || null) as never),
  });

  return (
    <>
      <button type="button" onClick={() => (setV(initial), setOpen(true), setErr(null))} className="h-10 bg-ink px-[18px] text-[14px] font-semibold text-white">
        Edit
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="EDIT PERSON" edge="ink">
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="NICKNAME">
              <Input value={v.nickname} onChange={(e) => set("nickname", e.target.value)} />
            </Field>
            <Field label="IG HANDLE">
              <Input value={v.igHandle} onChange={(e) => set("igHandle", e.target.value)} />
            </Field>
          </div>
          <Field label="LISTS">
            <div className="grid grid-cols-4 gap-1.5">
              {LIST_ORDER.map((l) => {
                const on = v.lists.includes(l);
                return (
                  <button
                    type="button"
                    key={l}
                    onClick={() => set("lists", on ? v.lists.filter((x) => x !== l) : [...v.lists, l])}
                    className={cn("h-10 border text-[13px] font-semibold", on ? "border-ink bg-ink text-white" : "border-edge bg-white")}
                  >
                    {LIST_LABEL[l]}
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="STATUS" hint={blacklisted ? "Blacklisted — lift the blacklist first" : undefined}>
              <Select value={v.status} disabled={blacklisted} onChange={(e) => set("status", e.target.value as PersonEdit["status"])}>
                {blacklisted && <option value="blacklisted">Blacklisted</option>}
                {EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="PIC">
              <Select value={v.picUserId ?? ""} onChange={(e) => set("picUserId", e.target.value || null)}>
                <option value="">No PIC</option>
                {pics.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="DEFAULT OFFER">
              <Select value={v.defaultOffer} onChange={(e) => set("defaultOffer", e.target.value as PersonEdit["defaultOffer"])}>
                {OFFERS.map((o) => (
                  <option key={o} value={o}>
                    {OFFER_LABEL[o]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="FEE TIER">
              <Select value={v.defaultFeeTier} onChange={(e) => set("defaultFeeTier", e.target.value as PersonEdit["defaultFeeTier"])}>
                {FEES.map((o) => (
                  <option key={o} value={o}>
                    {FEE_LABEL[o]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="TYPE">
              <Input {...txt("type")} list="fh-edit-types" />
              <datalist id="fh-edit-types">
                {types.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
            <Field label="SUBTYPE">
              <Input {...txt("subtype")} />
            </Field>
            <Field label="FOLLOWERS">
              <Input
                inputMode="numeric"
                value={v.followers ?? ""}
                onChange={(e) => set("followers", e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, "")))}
              />
            </Field>
            <Field label="GENDER">
              <Select value={v.gender ?? ""} onChange={(e) => set("gender", e.target.value || null)}>
                <option value="">—</option>
                <option value="F">F</option>
                <option value="M">M</option>
                <option value="X">Other</option>
              </Select>
            </Field>
            <Field label="TIKTOK">
              <Input {...txt("tiktok")} />
            </Field>
            <Field label="AREA">
              <Input {...txt("area")} />
            </Field>
            <Field label="PHONE">
              <Input {...txt("phone")} inputMode="tel" />
            </Field>
            <Field label="EMAIL">
              <Input {...txt("email")} type="email" />
            </Field>
            <Field label="BIRTH YEAR">
              <Input
                inputMode="numeric"
                value={v.birthYear ?? ""}
                onChange={(e) => set("birthYear", e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, "").slice(0, 4)))}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="label" style={{ fontSize: 10 }}>
                VERIFIED 20+
              </span>
              <div className="flex h-12 items-center gap-2.5">
                <Toggle on={v.verified20} onChange={(x) => set("verified20", x)} />
                <span className="text-[13px]">{v.verified20 ? "Verified (ID checked)" : "Not verified"}</span>
              </div>
            </div>
          </div>
          <Field label="REMARKS">
            <Textarea value={v.remarks ?? ""} onChange={(e) => set("remarks", e.target.value || null)} />
          </Field>
          <Field label="REASON (OPTIONAL · SHOWN IN HISTORY)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Followers re-checked" />
          </Field>
          {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
          <Button
            display
            size="lg"
            variant="ink"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setErr(null);
                const r = await updatePersonAction(id, v, reason);
                if ("error" in r) setErr(r.error);
                else {
                  setOpen(false);
                  setReason("");
                  router.refresh();
                }
              })
            }
          >
            {pending ? "SAVING…" : "SAVE"}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/* ───────── payee: view (logged) ───────── */

export function PayeeReveal({ personId, hasPayee }: { personId: string; hasPayee: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<RevealedPayee | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!hasPayee) return <span className="text-[12px] text-muted">No ID or bank details submitted yet.</span>;
  if (!data)
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setErr(null);
              const r = await revealPayeeAction(personId);
              if ("error" in r) setErr(r.error);
              else {
                setData(r);
                router.refresh();
              }
            })
          }
          className="self-start text-[12px] font-semibold text-brand underline-offset-2 hover:underline"
        >
          {pending ? "Opening…" : "View ID / bank (logged)"}
        </button>
        {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
      </div>
    );
  const rows: [string, string | null][] = [
    ["Payee type", data.payeeType === "company" ? "Company · ภ.ง.ด.53" : "Individual · ภ.ง.ด.3"],
    ["Legal name", data.legalName],
    ["Tax ID", data.taxId],
    ["Address", data.address],
    ["Bank", data.bank],
    ["Account name", data.accountName],
    ["Account no.", data.accountNo],
    ["PromptPay", data.promptPay],
    ["Phone", data.phone],
    ["Email", data.email],
  ];
  return (
    <div className="flex flex-col gap-2">
      <Notice tone="warn">This view was logged in the access log under your name. Close it when you&apos;re done.</Notice>
      <div className="border border-line">
        {rows.map(([l, v]) => (
          <div key={l} className="flex justify-between gap-3 border-b border-hair px-3 py-2 text-[13px] last:border-b-0">
            <span className="text-muted">{l}</span>
            <span className="text-right font-mono font-medium">{v || "—"}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <DocLink label="ID COPY" url={data.idCopyUrl} />
        <DocLink label="BOOK BANK" url={data.bankBookUrl} />
      </div>
      <button type="button" onClick={() => setData(null)} className="self-start font-mono text-[11px] font-semibold text-muted hover:text-ink">
        HIDE
      </button>
    </div>
  );
}

function DocLink({ label, url }: { label: string; url: string | null }) {
  if (!url)
    return (
      <div className="flex flex-col gap-1">
        <span className="font-mono text-[10px] font-medium text-muted">{label}</span>
        <div className="stripes flex aspect-[4/3] items-center justify-center text-[12px] text-brand">Missing</div>
      </div>
    );
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flex flex-col gap-1">
      <span className="font-mono text-[10px] font-medium text-muted">{label} ↗</span>
      <Photo src={url} ratio="4/3" className="w-full border border-line" />
    </a>
  );
}

export function ApproveBankButton({ personId }: { personId: string }) {
  return (
    <ActionButton action={() => approveBankDetailsAction(personId)} variant="ok" size="sm" confirm="Approve the new bank details? Payouts can go to this account from now on.">
      Approve bank details
    </ActionButton>
  );
}
