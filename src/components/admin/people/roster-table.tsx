"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Field, Label, Notice, Photo, Select, Textarea } from "@/components/ui";
import { Sheet } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { followersShort } from "@/lib/money";
import { diffDays } from "@/lib/time";
import { bulkUpdatePeople, mergePeopleAction, type BulkPatch } from "@/server/actions/founder-people";
import type { DupPair, RosterRow } from "@/server/queries/founder";
import { EDITABLE_STATUSES, FEE_LABEL, FEES, LIST_LABEL, LIST_ORDER, OFFER_LABEL, OFFERS, STATUS_LABEL, STATUS_TONE, listsLabel, payeeSummary, shortDate } from "./labels";

const COLS = "22px 40px minmax(0,1.4fr) minmax(0,1fr) minmax(0,1.1fr) 70px 100px 96px 70px 120px";

type Pic = { id: string; name: string };

export function RosterTable({ rows, night, pics, dups }: { rows: RosterRow[]; night: string; pics: Pic[]; dups: DupPair[] }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [mergeOpen, setMergeOpen] = useState(false);
  const allOn = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selectedRows = rows.filter((r) => sel.has(r.id));

  return (
    <>
      {sel.size > 0 && <BulkBar ids={[...sel]} pics={pics} onDone={() => setSel(new Set())} onMerge={sel.size === 2 ? () => setMergeOpen(true) : undefined} />}
      <div className="overflow-x-auto">
        <div className="min-w-[960px]">
          <div className="label grid items-center gap-3 border-b border-line px-4 py-2.5" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
            <input
              type="checkbox"
              aria-label="Select all on this page"
              checked={allOn}
              onChange={() => setSel(allOn ? new Set() : new Set(rows.map((r) => r.id)))}
              className="h-4 w-4 accent-ink"
            />
            <span />
            <span>PERSON</span>
            <span>LISTS</span>
            <span>TYPE</span>
            <span className="text-right">FOLLOW.</span>
            <span>STATUS</span>
            <span>LAST NIGHT</span>
            <span>PIC</span>
            <span>PAYEE</span>
          </div>
          {rows.map((p) => {
            const pay = payeeSummary(p.missing);
            const rest = p.last_night ? diffDays(night, p.last_night) : null;
            return (
              <div
                key={p.id}
                className={cn("grid items-center gap-3 border-b border-hair px-4 py-[9px] text-[13px] last:border-b-0", sel.has(p.id) && "bg-brand-tint")}
                style={{ gridTemplateColumns: COLS }}
              >
                <input type="checkbox" aria-label={`Select ${p.nickname}`} checked={sel.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 accent-ink" />
                <Link href={`/admin/people/${p.id}`}>
                  <Photo src={p.photo} className="h-10 w-10" dim={p.status === "blacklisted"} />
                </Link>
                <Link href={`/admin/people/${p.id}`} className="flex min-w-0 flex-col gap-px hover:text-brand">
                  <span className="display truncate text-[18px] uppercase leading-[1.05]">{p.nickname}</span>
                  <span className="truncate font-mono text-[11px] font-medium text-muted">@{p.ig_handle}</span>
                </Link>
                <span className="truncate">{listsLabel(p.lists)}</span>
                <span className="truncate text-body2">{[p.type, p.subtype].filter(Boolean).join(" · ") || "—"}</span>
                <span className="text-right font-mono text-[12px] font-medium">{followersShort(p.followers)}</span>
                <span>
                  <Badge tone={STATUS_TONE[p.status] ?? "neutral"}>{STATUS_LABEL[p.status] ?? p.status}</Badge>
                </span>
                <span className="font-mono text-[12px] font-medium">
                  {shortDate(p.last_night)}
                  {rest !== null && <span className="text-muted"> · {rest}d</span>}
                </span>
                <span className="truncate">{p.pic ?? "—"}</span>
                <span className={cn("truncate text-[12px]", pay.ok ? "text-ok-ink" : "text-brand")}>{pay.label}</span>
              </div>
            );
          })}
        </div>
      </div>
      <MergeSheet
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        dups={dups}
        selected={selectedRows.length === 2 ? selectedRows : null}
        onMerged={() => {
          setSel(new Set());
          setMergeOpen(false);
        }}
      />
    </>
  );
}

/* ───────── bulk bar ───────── */

type Kind = "status" | "tier" | "add" | "remove" | "pic";

function BulkBar({ ids, pics, onDone, onMerge }: { ids: string[]; pics: Pic[]; onDone: () => void; onMerge?: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("status");
  const [status, setStatus] = useState<string>("active");
  const [offer, setOffer] = useState<string>("standard_bottle");
  const [fee, setFee] = useState<string>("standard");
  const [list, setList] = useState<string>("kol");
  const [pic, setPic] = useState<string>(pics[0]?.id ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const s = "h-9 border border-edge bg-white px-2 text-[13px]";

  function apply() {
    const patch: BulkPatch =
      kind === "status"
        ? { status: status as BulkPatch["status"] }
        : kind === "tier"
          ? { defaultOffer: offer as BulkPatch["defaultOffer"], defaultFeeTier: fee as BulkPatch["defaultFeeTier"] }
          : kind === "add"
            ? { addLists: [list as "kol"] }
            : kind === "remove"
              ? { removeLists: [list as "kol"] }
              : { picUserId: pic || null };
    setMsg(null);
    start(async () => {
      const r = await bulkUpdatePeople(ids, patch);
      if ("error" in r) setMsg({ ok: false, t: r.error });
      else {
        setMsg({ ok: true, t: `Updated ${r.updated}${r.skipped ? ` · ${r.skipped} blacklisted skipped` : ""}` });
        router.refresh();
        onDone();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-ink px-4 py-2.5 text-white">
      <span className="font-mono text-[11px] font-semibold">{ids.length} SELECTED</span>
      <select className={cn(s, "text-ink")} value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label="Bulk action">
        <option value="status">Set status</option>
        <option value="tier">Set tier</option>
        <option value="add">Add to list</option>
        <option value="remove">Remove from list</option>
        <option value="pic">Set PIC</option>
      </select>
      {kind === "status" && (
        <select className={cn(s, "text-ink")} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          {EDITABLE_STATUSES.map((x) => (
            <option key={x} value={x}>
              {STATUS_LABEL[x]}
            </option>
          ))}
        </select>
      )}
      {kind === "tier" && (
        <>
          <select className={cn(s, "text-ink")} value={offer} onChange={(e) => setOffer(e.target.value)} aria-label="Default offer">
            {OFFERS.map((x) => (
              <option key={x} value={x}>
                {OFFER_LABEL[x]}
              </option>
            ))}
          </select>
          <select className={cn(s, "text-ink")} value={fee} onChange={(e) => setFee(e.target.value)} aria-label="Fee tier">
            {FEES.map((x) => (
              <option key={x} value={x}>
                {FEE_LABEL[x]}
              </option>
            ))}
          </select>
        </>
      )}
      {(kind === "add" || kind === "remove") && (
        <select className={cn(s, "text-ink")} value={list} onChange={(e) => setList(e.target.value)} aria-label="List">
          {LIST_ORDER.map((x) => (
            <option key={x} value={x}>
              {LIST_LABEL[x]}
            </option>
          ))}
        </select>
      )}
      {kind === "pic" && (
        <select className={cn(s, "text-ink")} value={pic} onChange={(e) => setPic(e.target.value)} aria-label="PIC">
          {pics.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
          <option value="">No PIC</option>
        </select>
      )}
      <button type="button" disabled={pending} onClick={apply} className="h-9 bg-brand px-3.5 text-[13px] font-semibold disabled:opacity-50">
        {pending ? "…" : `Apply to ${ids.length}`}
      </button>
      {onMerge && (
        <button type="button" onClick={onMerge} className="h-9 border border-white/60 px-3.5 text-[13px] font-semibold">
          Merge these 2…
        </button>
      )}
      <button type="button" onClick={onDone} className="ml-auto font-mono text-[11px] font-semibold opacity-80">
        CLEAR
      </button>
      {msg && <span className={cn("w-full text-[12px] font-semibold", msg.ok ? "text-ok-soft" : "text-warn")}>{msg.t}</span>}
    </div>
  );
}

/* ───────── merge duplicates ───────── */

type Mini = { id: string; nickname: string; ig_handle: string };

export function MergeSheet({
  open,
  onClose,
  dups,
  selected,
  onMerged,
}: {
  open: boolean;
  onClose: () => void;
  dups: DupPair[];
  selected: Mini[] | null;
  onMerged?: () => void;
}) {
  const router = useRouter();
  const pairs = useMemo(() => {
    const ps: { a: Mini; b: Mini; why: string }[] = [];
    if (selected && selected.length === 2) ps.push({ a: selected[0], b: selected[1], why: "selected in the roster" });
    for (const d of dups) if (!ps.some((p) => (p.a.id === d.a.id && p.b.id === d.b.id) || (p.a.id === d.b.id && p.b.id === d.a.id))) ps.push(d);
    return ps;
  }, [dups, selected]);
  const [idx, setIdx] = useState(0);
  const [keep, setKeep] = useState<"a" | "b">("a");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pair = pairs[Math.min(idx, pairs.length - 1)];

  return (
    <Sheet open={open} onClose={onClose} title="MERGE DUPLICATES">
      {!pair ? (
        <div className="flex flex-col gap-2 text-[14px]">
          <p>No likely duplicates found (same phone, same email or a near-identical handle).</p>
          <p className="text-muted">To merge any two people, tick both rows in the roster and choose “Merge these 2…”.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {pairs.length > 1 && (
            <Field label={`PAIR ${Math.min(idx, pairs.length - 1) + 1} OF ${pairs.length}`}>
              <Select value={String(idx)} onChange={(e) => (setIdx(Number(e.target.value)), setKeep("a"))}>
                {pairs.map((p, i) => (
                  <option key={i} value={i}>
                    {p.a.nickname} @{p.a.ig_handle} ↔ {p.b.nickname} @{p.b.ig_handle} · {p.why}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Label size={10}>KEEP WHICH RECORD? THE OTHER MOVES INTO IT</Label>
          <div className="grid grid-cols-2 gap-2">
            {(["a", "b"] as const).map((k) => {
              const p = pair[k];
              const on = keep === k;
              return (
                <button
                  type="button"
                  key={k}
                  onClick={() => setKeep(k)}
                  className={cn("flex flex-col items-start gap-0.5 border-[1.5px] p-3 text-left", on ? "border-ink bg-white" : "border-line bg-paper text-muted")}
                >
                  <span className="font-mono text-[10px] font-semibold">{on ? "KEEP" : "MERGE INTO OTHER"}</span>
                  <span className="display text-[20px] uppercase leading-tight">{p.nickname}</span>
                  <span className="font-mono text-[11px]">@{p.ig_handle}</span>
                </button>
              );
            })}
          </div>
          <Notice tone="neutral">
            Bookings, photos, rates, shortlist items, applications, incidents, consents, blocks, payouts and certificates move to the kept person. Lists are combined. The duplicate is marked
            merged — never deleted.
          </Notice>
          <Field label="REASON (REQUIRED · LOGGED)">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Same person — old handle before rename" />
          </Field>
          {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
          <Button
            display
            size="lg"
            disabled={pending || reason.trim().length < 3}
            onClick={() => {
              setErr(null);
              const keepId = keep === "a" ? pair.a.id : pair.b.id;
              const dupId = keep === "a" ? pair.b.id : pair.a.id;
              start(async () => {
                const r = await mergePeopleAction(keepId, dupId, reason);
                if ("error" in r) setErr(r.error);
                else {
                  setReason("");
                  onMerged?.();
                  router.push(`/admin/people/${keepId}`);
                  router.refresh();
                }
              });
            }}
          >
            {pending ? "MERGING…" : "MERGE"}
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/** Header button: opens the merge sheet with suggested pairs. */
export function MergeDuplicatesButton({ dups }: { dups: DupPair[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-11 border-[1.5px] border-ink bg-white px-4 text-[14px] font-semibold">
        Merge duplicates ({dups.length})
      </button>
      <MergeSheet open={open} onClose={() => setOpen(false)} dups={dups} selected={null} />
    </>
  );
}
