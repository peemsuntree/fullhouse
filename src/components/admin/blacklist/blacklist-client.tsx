"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Photo, Textarea } from "@/components/ui";
import { ActionButton, Sheet } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { followersShort } from "@/lib/money";
import { blacklistAction, decideApplicationAction, searchPeopleAction } from "@/server/actions/founder-people";
import type { PersonHit } from "@/server/queries/founder";
import { listsLabel } from "@/components/admin/people/labels";

/** Held sign-up decisions (F15): Reject / Link + block / Approve anyway. */
export function HeldActions({ appId, nickname }: { appId: string; nickname: string }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      <ActionButton action={() => decideApplicationAction(appId, "decline")} size="sm" className="h-[38px]" confirm={`Reject ${nickname}? They get the polite “not right now” email.`}>
        Reject
      </ActionButton>
      <ActionButton
        action={() => decideApplicationAction(appId, "block")}
        variant="outlineInk"
        size="sm"
        className="h-[38px] border"
        confirm={`Link ${nickname}'s account to the blacklisted person and block it?`}
      >
        Link + block
      </ActionButton>
      <ActionButton
        action={() => decideApplicationAction(appId, "approve")}
        variant="outline"
        size="sm"
        className="h-[38px] border font-normal"
        confirm={`Approve ${nickname} anyway? Only if it's clearly a different person.`}
      >
        Approve
      </ActionButton>
    </div>
  );
}

/** "+ BLACKLIST SOMEONE" → search the roster → reason → blacklist. */
export function BlacklistSomeone() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PersonHit[]>([]);
  const [pick, setPick] = useState<PersonHit | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open || pick) return;
    const s = q.trim();
    if (!s) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await searchPeopleAction(s, true);
      if (live) setHits(r);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, open, pick]);

  const shown = q.trim() ? hits : [];
  const close = () => {
    setOpen(false);
    setPick(null);
    setQ("");
    setReason("");
    setErr(null);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="display h-11 bg-brand px-[18px] text-[18px] text-white">
        + BLACKLIST SOMEONE
      </button>
      <Sheet open={open} onClose={close} title="FOUNDERS ONLY">
        {!pick ? (
          <div className="flex flex-col gap-3">
            <div className="display text-[28px] leading-tight">WHO?</div>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nickname, IG, phone"
              className="h-12 w-full border-[1.5px] border-edge px-3.5 text-[15px] outline-none focus:border-ink"
            />
            <div className="flex flex-col">
              {q.trim() && shown.length === 0 && <span className="py-2 text-[13px] text-muted">No one found (already blacklisted people are hidden).</span>}
              {shown.map((h) => (
                <button key={h.id} type="button" onClick={() => setPick(h)} className="flex items-center gap-3 border-b border-hair py-2 text-left hover:bg-paper">
                  <Photo src={h.photo} className="h-10 w-10 shrink-0" />
                  <span className="flex min-w-0 flex-col">
                    <span className="display text-[18px] uppercase leading-tight">{h.nickname}</span>
                    <span className="truncate font-mono text-[11px] text-muted">
                      @{h.ig_handle} · {listsLabel(h.lists)} · {followersShort(h.followers)} · {h.status}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <Photo src={pick.photo} className="h-14 w-14 shrink-0" />
              <div className="min-w-0">
                <div className="display text-[28px] uppercase leading-tight">BLACKLIST {pick.nickname}?</div>
                <div className="font-mono text-[11px] text-muted">@{pick.ig_handle}</div>
              </div>
            </div>
            <p className="text-[14px] leading-snug text-body2">
              Blocked at every venue. Cancels their future bookings and tells the affected venues and PICs they&apos;re unavailable. Venues never see the reason.
            </p>
            <Field label="REASON (REQUIRED · LOGGED)">
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What happened — founders only" />
            </Field>
            {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <Button variant="outline" onClick={() => setPick(null)}>
                Back
              </Button>
              <Button
                display
                disabled={pending || reason.trim().length < 3}
                onClick={() =>
                  start(async () => {
                    setErr(null);
                    const r = await blacklistAction(pick.id, reason);
                    if ("error" in r) setErr(r.error);
                    else {
                      close();
                      router.refresh();
                    }
                  })
                }
                className={cn(pending && "opacity-60")}
              >
                {pending ? "…" : "BLACKLIST"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
