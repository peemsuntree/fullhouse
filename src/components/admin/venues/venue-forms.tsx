"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { baht } from "@/lib/money";
import { fmtNight } from "@/lib/time";
import {
  addContact,
  createVenue,
  inviteVenueUser,
  removeContact,
  revokeVenueInvite,
  saveVenuePattern,
  setMainContact,
  setVenueStage,
  setVenueUserActive,
  updateVenue,
} from "@/server/actions/founder-venues";
import { DOW, STAGES, type VenueField } from "./fields";
import { Drawer, DrawerClose } from "@/components/ui/client";

const input = "h-10 w-full border-[1.5px] border-edge bg-white px-2.5 text-[14px] outline-none focus:border-ink";
const lbl = "font-mono text-[10px] font-medium uppercase text-muted";

type Result = { error: string } | Record<string, unknown>;

function useAction() {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<Result>, onOk?: (r: Record<string, unknown>) => void) => {
    setErr(null);
    start(async () => {
      try {
        const r = await fn();
        if ("error" in r && typeof r.error === "string") setErr(r.error);
        else {
          onOk?.(r as Record<string, unknown>);
          router.refresh();
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  };
  return { pending, err, run, setErr };
}

/* ───────── add venue ───────── */

export function AddVenueButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [stage, setStage] = useState("lead");
  const { pending, err, run, setErr } = useAction();
  const router = useRouter();
  const close = () => {
    setOpen(false);
    setErr(null);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="display h-11 bg-brand px-[18px] text-[18px] text-white">
        + ADD VENUE
      </button>
      <Drawer open={open} bare width={480} onClose={close}>
        <form
          className="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => createVenue(name, area, stage),
              (r) => router.push(`/admin/venues/${r.id}`),
            );
          }}
        >
          <div className="flex items-start justify-between gap-3 border-b border-line p-4">
            <div>
              <div className="label">NEW VENUE</div>
              <div className="display text-[40px]">ADD VENUE</div>
            </div>
            <DrawerClose />
          </div>
          <div className="flex flex-col gap-3.5 p-4">
            <label className="flex flex-col gap-1">
              <span className={lbl}>Name</span>
              <input className={input} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </label>
            <label className="flex flex-col gap-1">
              <span className={lbl}>Area</span>
              <input className={input} value={area} onChange={(e) => setArea(e.target.value)} placeholder="Thonglor" />
            </label>
            <label className="flex flex-col gap-1">
              <span className={lbl}>Stage</span>
              <select className={input} value={stage} onChange={(e) => setStage(e.target.value)}>
                {STAGES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
            <button disabled={pending || !name.trim()} className="display mt-1 h-[48px] bg-brand text-[20px] text-white disabled:opacity-40">
              {pending ? "…" : "ADD VENUE →"}
            </button>
          </div>
        </form>
      </Drawer>
    </>
  );
}

/* ───────── stage select ───────── */

export function StageSelect({ venueId, stage, compact }: { venueId: string; stage: string; compact?: boolean }) {
  const [v, setV] = useState(stage);
  const { pending, err, run } = useAction();
  return (
    <span className="inline-flex flex-col gap-0.5">
      <select
        value={v}
        disabled={pending}
        aria-label="Pipeline stage"
        onChange={(e) => {
          const next = e.target.value;
          setV(next);
          run(() => setVenueStage(venueId, next));
        }}
        className={cn(
          "border-[1.5px] border-edge bg-white font-semibold outline-none focus:border-ink",
          compact ? "h-8 px-1.5 text-[12px]" : "h-10 px-2.5 text-[14px]",
        )}
      >
        {STAGES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      {err && <span className="text-[11px] font-semibold text-brand">{err}</span>}
    </span>
  );
}

/* ───────── profile sections ───────── */

export type FieldValue = string | number | boolean | number[] | null;

function show(f: VenueField, v: FieldValue, picOptions: { value: string; label: string }[]): string {
  if (v === null || v === undefined || v === "") return "—";
  switch (f.kind) {
    case "bool":
      return v ? "Yes" : "No";
    case "days":
      return (v as number[]).length ? (v as number[]).map((d) => DOW[d]).join(", ") : "—";
    case "money":
      return baht(String(v));
    case "time":
      return String(v).slice(0, 5);
    case "date":
      return fmtNight(String(v), "en", { dow: false, year: true });
    case "select":
      return (f.key === "picUserId" ? picOptions : (f.options ?? [])).find((o) => o.value === v)?.label ?? String(v);
    default:
      return String(v);
  }
}

export function VenueSectionForm({
  venueId,
  title,
  fields,
  values,
  picOptions = [],
  missing = [],
}: {
  venueId: string;
  title: string;
  fields: VenueField[];
  values: Record<string, FieldValue>;
  picOptions?: { value: string; label: string }[];
  missing?: string[];
}) {
  const [edit, setEdit] = useState(false);
  const [days, setDays] = useState<number[]>((values.openNights as number[]) ?? []);
  const { pending, err, run } = useAction();
  return (
    <div className="border border-line bg-white">
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
        <span className="display text-[22px]">{title}</span>
        <button type="button" onClick={() => setEdit((x) => !x)} className="font-mono text-[12px] font-semibold text-brand">
          {edit ? "CANCEL" : "EDIT"}
        </button>
      </div>
      {!edit ? (
        <div className="px-4 py-1">
          {fields.map((f) => (
            <div key={f.key} className="flex justify-between gap-3 border-b border-hair py-2 text-[13px] last:border-b-0">
              <span className="text-muted">{f.label}</span>
              <span className={cn("max-w-[65%] whitespace-pre-line text-right font-semibold", missing.includes(f.key) && "text-brand")}>
                {missing.includes(f.key) && !values[f.key] ? "Missing" : show(f, values[f.key], picOptions)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <form
          className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            for (const f of fields) fd.append("_keys", f.key);
            run(
              () => updateVenue(venueId, fd),
              () => setEdit(false),
            );
          }}
        >
          {fields.map((f) => (
            <label key={f.key} className={cn("flex flex-col gap-1", (f.wide || f.kind === "textarea") && "sm:col-span-2")}>
              <span className={lbl}>
                {f.label}
                {f.required ? " *" : ""}
              </span>
              {f.kind === "textarea" ? (
                <textarea name={f.key} defaultValue={(values[f.key] as string) ?? ""} rows={2} className={cn(input, "h-auto py-2")} />
              ) : f.kind === "select" ? (
                <select name={f.key} defaultValue={(values[f.key] as string) ?? ""} className={input}>
                  {f.key === "picUserId" && <option value="">No PIC</option>}
                  {(f.key === "picUserId" ? picOptions : (f.options ?? [])).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.kind === "bool" ? (
                <select name={f.key} defaultValue={values[f.key] ? "1" : "0"} className={input}>
                  <option value="1">Yes</option>
                  <option value="0">No</option>
                </select>
              ) : f.kind === "days" ? (
                <div className="flex flex-wrap gap-1">
                  {DOW.map((d, i) => (
                    <label key={d} className={cn("flex h-9 cursor-pointer items-center border px-3 text-[13px] font-semibold", days.includes(i) ? "border-ink bg-ink text-white" : "border-edge bg-white")}>
                      <input
                        type="checkbox"
                        name={f.key}
                        value={i}
                        checked={days.includes(i)}
                        onChange={(e) => setDays((x) => (e.target.checked ? [...x, i] : x.filter((y) => y !== i)))}
                        className="sr-only"
                      />
                      {d}
                    </label>
                  ))}
                </div>
              ) : (
                <input
                  name={f.key}
                  type={f.kind === "date" ? "date" : f.kind === "time" ? "time" : "text"}
                  inputMode={f.kind === "int" || f.kind === "money" ? "numeric" : undefined}
                  defaultValue={values[f.key] === null || values[f.key] === undefined ? "" : f.kind === "time" ? String(values[f.key]).slice(0, 5) : f.kind === "money" ? String(Math.round(Number(values[f.key]))) : String(values[f.key])}
                  className={input}
                />
              )}
              {f.hint && <span className="text-[11px] text-muted">{f.hint}</span>}
            </label>
          ))}
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className={lbl}>Reason (optional)</span>
            <input name="_reason" className={input} />
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button disabled={pending} className="h-10 bg-ink px-5 text-[13px] font-semibold text-white disabled:opacity-50">
              {pending ? "…" : "Save"}
            </button>
            {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
          </div>
        </form>
      )}
    </div>
  );
}

/* ───────── contacts ───────── */

type Contact = { id: string; name: string; nickname: string | null; role: string | null; phone: string | null; lineId: string | null; email: string | null; isMain: boolean; isDecisionMaker: boolean };

export function ContactsPanel({ venueId, contacts }: { venueId: string; contacts: Contact[] }) {
  const [adding, setAdding] = useState(false);
  const [c, setC] = useState({ name: "", nickname: "", role: "", phone: "", lineId: "", email: "", isMain: false, isDecisionMaker: false });
  const { pending, err, run } = useAction();
  return (
    <div className="border border-line bg-white">
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
        <span className="display text-[22px]">CONTACTS</span>
        <button type="button" onClick={() => setAdding((x) => !x)} className="font-mono text-[12px] font-semibold text-brand">
          {adding ? "CANCEL" : "+ ADD"}
        </button>
      </div>
      {!contacts.length && !adding && <div className="px-4 py-4 text-[13px] text-muted">No contacts yet.</div>}
      {contacts.map((x) => (
        <div key={x.id} className="flex items-start justify-between gap-3 border-b border-hair px-4 py-2.5 text-[13px] last:border-b-0">
          <div className="min-w-0">
            <div>
              <b>{x.name}</b>
              {x.nickname ? ` (${x.nickname})` : ""} · {x.role ?? "—"}
            </div>
            <div className="font-mono text-[11px] text-muted">{[x.phone, x.lineId && `LINE ${x.lineId}`, x.email].filter(Boolean).join(" · ") || "—"}</div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="font-mono text-[10.5px] font-semibold text-muted">
              {[x.isMain && "MAIN", x.isDecisionMaker && "DECIDES"].filter(Boolean).join(" · ")}
            </span>
            <span className="flex gap-2 font-mono text-[10.5px]">
              {!x.isMain && (
                <button type="button" disabled={pending} onClick={() => run(() => setMainContact(venueId, x.id))} className="text-ink hover:text-brand">
                  MAKE MAIN
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() => window.confirm(`Remove ${x.name}?`) && run(() => removeContact(venueId, x.id))}
                className="text-muted hover:text-brand"
              >
                REMOVE
              </button>
            </span>
          </div>
        </div>
      ))}
      {adding && (
        <form
          className="grid grid-cols-2 gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => addContact(venueId, c),
              () => {
                setAdding(false);
                setC({ name: "", nickname: "", role: "", phone: "", lineId: "", email: "", isMain: false, isDecisionMaker: false });
              },
            );
          }}
        >
          {(["name", "nickname", "role", "phone", "lineId", "email"] as const).map((k) => (
            <label key={k} className="flex flex-col gap-1">
              <span className={lbl}>{k === "lineId" ? "LINE ID" : k}</span>
              <input className={input} value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
            </label>
          ))}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={c.isMain} onChange={(e) => setC({ ...c, isMain: e.target.checked })} /> Main contact
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={c.isDecisionMaker} onChange={(e) => setC({ ...c, isDecisionMaker: e.target.checked })} /> Decision maker
          </label>
          <div className="col-span-2 flex items-center gap-3">
            <button disabled={pending} className="h-10 bg-ink px-5 text-[13px] font-semibold text-white disabled:opacity-50">
              {pending ? "…" : "Add contact"}
            </button>
            {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
          </div>
        </form>
      )}
      {err && !adding && <div className="px-4 pb-3 text-[12px] font-semibold text-brand">{err}</div>}
    </div>
  );
}

/* ───────── venue users ───────── */

type VUser = { id: string; name: string; email: string; venueRole: string | null; status: string; lastSignInAt: string | null; inviteId: string | null };
type VInvite = { id: string; email: string; name: string | null; venueRole: string | null; expiresAt: string };
const ROLE: Record<string, string> = { owner: "OWNER", manager: "MANAGER", front_of_house: "FRONT OF HOUSE" };

export function VenueUsersPanel({ venueId, venueName, users, invites }: { venueId: string; venueName: string; users: VUser[]; invites: VInvite[] }) {
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("manager");
  const [link, setLink] = useState<string | null>(null);
  const { pending, err, run } = useAction();
  return (
    <div className="border border-line bg-white">
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
        <span className="display text-[22px]">VENUE USERS</span>
        <button type="button" onClick={() => setAdding((x) => !x)} className="font-mono text-[12px] font-semibold text-brand">
          {adding ? "CANCEL" : "+ INVITE"}
        </button>
      </div>
      {adding && (
        <form
          className="flex flex-col gap-2 border-b border-line p-4"
          onSubmit={(e) => {
            e.preventDefault();
            setLink(null);
            run(
              () => inviteVenueUser(venueId, email, name, role),
              (r) => {
                setLink(String(r.url));
                setEmail("");
                setName("");
              },
            );
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="col-span-2 flex flex-col gap-1">
              <span className={lbl}>Email</span>
              <input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="flex flex-col gap-1">
              <span className={lbl}>Name</span>
              <input className={input} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={lbl}>Role</span>
              <select className={input} value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="owner">Owner</option>
                <option value="manager">Manager</option>
                <option value="front_of_house">Front of house</option>
              </select>
            </label>
          </div>
          <button disabled={pending} className="h-10 bg-ink text-[13px] font-semibold text-white disabled:opacity-50">
            {pending ? "…" : "Create invite link"}
          </button>
          {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
        </form>
      )}
      {link && (
        <div className="flex flex-col gap-1 border-b border-line bg-ok-soft px-4 py-3 text-[12px] text-ok-ink">
          <span className="font-semibold">Invite link · valid 7 days</span>
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="h-9 border border-ok bg-white px-2 font-mono text-[11px] text-ink" />
        </div>
      )}
      {users.map((u) => (
        <div key={u.id} className="flex items-center justify-between gap-3 border-b border-hair px-4 py-2.5 text-[13px]">
          <div className="flex min-w-0 flex-col">
            <b className={cn(u.status === "disabled" && "text-faint line-through")}>{u.name}</b>
            <span className="truncate font-mono text-[11px] text-muted">
              {u.email}
              {u.status === "invited" ? " · invite pending" : u.status === "disabled" ? " · access off" : ""}
            </span>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="border border-edge px-[7px] py-[3px] font-mono text-[10.5px] font-semibold">{ROLE[u.venueRole ?? ""] ?? "—"}</span>
{u.inviteId ? (
              <button type="button" disabled={pending} onClick={() => run(() => revokeVenueInvite(venueId, u.inviteId!))} className="font-mono text-[10px] text-muted hover:text-brand">
                REVOKE INVITE
              </button>
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  (u.status === "disabled" || window.confirm(`Turn off ${u.name}'s access to ${venueName}?`)) &&
                  run(() => setVenueUserActive(venueId, u.id, u.status === "disabled"))
                }
                className="font-mono text-[10px] text-muted hover:text-brand"
              >
                {u.status === "disabled" ? "RESTORE ACCESS" : "REMOVE ACCESS"}
              </button>
            )}
          </div>
        </div>
      ))}
      {invites.map((i) => (
        <div key={i.id} className="flex items-center justify-between gap-3 border-b border-hair px-4 py-2.5 text-[13px]">
          <div className="flex min-w-0 flex-col">
            <b>{i.name ?? i.email.split("@")[0]}</b>
            <span className="truncate font-mono text-[11px] text-muted">invite sent · expires {i.expiresAt}</span>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="border border-edge px-[7px] py-[3px] font-mono text-[10.5px] font-semibold">{ROLE[i.venueRole ?? ""] ?? "—"}</span>
            <button type="button" disabled={pending} onClick={() => run(() => revokeVenueInvite(venueId, i.id))} className="font-mono text-[10px] text-muted hover:text-brand">
              REVOKE
            </button>
          </div>
        </div>
      ))}
      {!users.length && !invites.length && <div className="px-4 py-4 text-[13px] text-muted">No venue users yet.</div>}
      {err && !adding && <div className="px-4 pt-2 text-[12px] font-semibold text-brand">{err}</div>}
      <p className="px-4 py-3 text-[12px] leading-normal text-muted">Venue users see only {venueName} — enforced in the database, not just the screens.</p>
    </div>
  );
}

/* ───────── weekly slot pattern ───────── */

type PatternRow = { dow: number; slots: number; checkIn: string | null; checkOut: string | null };

export function PatternEditor({ venueId, rows, defaultIn, defaultOut }: { venueId: string; rows: PatternRow[]; defaultIn: string; defaultOut: string }) {
  const init = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const r = rows.find((x) => x.dow === d);
    return { dow: d, slots: r ? String(r.slots) : "", checkIn: r?.checkIn?.slice(0, 5) ?? "", checkOut: r?.checkOut?.slice(0, 5) ?? "" };
  });
  const [st, setSt] = useState(init);
  const [msg, setMsg] = useState<string | null>(null);
  const { pending, err, run } = useAction();
  const save = (weeks: number) => {
    setMsg(null);
    run(
      () =>
        saveVenuePattern(
          venueId,
          st.filter((r) => r.slots !== "").map((r) => ({ dow: r.dow, slots: Number(r.slots), checkIn: r.checkIn || null, checkOut: r.checkOut || null })),
          weeks,
        ),
      (r) => setMsg(weeks ? `Saved. ${r.filled} night(s) filled.` : "Pattern saved."),
    );
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-[48px_70px_1fr_1fr] gap-1.5 font-mono text-[10px] text-muted">
        <span>DAY</span>
        <span>SLOTS</span>
        <span>IN ({defaultIn})</span>
        <span>OUT ({defaultOut})</span>
      </div>
      {st.map((r, i) => (
        <div key={r.dow} className="grid grid-cols-[48px_70px_1fr_1fr] items-center gap-1.5">
          <span className="font-mono text-[12px] font-semibold">{DOW[r.dow].toUpperCase()}</span>
          <input
            inputMode="numeric"
            placeholder="—"
            value={r.slots}
            onChange={(e) => setSt(st.map((x, j) => (j === i ? { ...x, slots: e.target.value.replace(/[^\d]/g, "") } : x)))}
            className="h-8 border border-edge px-2 font-mono text-[12px] outline-none focus:border-ink"
          />
          <input
            type="time"
            value={r.checkIn}
            onChange={(e) => setSt(st.map((x, j) => (j === i ? { ...x, checkIn: e.target.value } : x)))}
            className="h-8 border border-edge px-1.5 text-[12px]"
          />
          <input
            type="time"
            value={r.checkOut}
            onChange={(e) => setSt(st.map((x, j) => (j === i ? { ...x, checkOut: e.target.value } : x)))}
            className="h-8 border border-edge px-1.5 text-[12px]"
          />
        </div>
      ))}
      <span className="text-[11px] text-muted">0 = closed. Empty = not set.</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => save(0)} className="h-9 border-[1.5px] border-ink px-3 text-[12px] font-semibold disabled:opacity-50">
          Save pattern
        </button>
        <button type="button" disabled={pending} onClick={() => save(4)} className="h-9 bg-ink px-3 text-[12px] font-semibold text-white disabled:opacity-50">
          {pending ? "…" : "Save + fill next 4 weeks"}
        </button>
      </div>
      {msg && <span className="text-[12px] font-semibold text-ok-ink">{msg}</span>}
      {err && <span className="text-[12px] font-semibold text-brand">{err}</span>}
    </div>
  );
}
