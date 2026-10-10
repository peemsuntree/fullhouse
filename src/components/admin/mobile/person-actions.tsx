"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { blacklistFromPhone, liftBlacklistFromPhone, viewPayeeDocs } from "@/server/actions/founder-mobile";
import { Label } from "@/components/ui";
import { cn } from "@/lib/cn";

/** M6: View ID / book bank (logged) + Blacklist… / Lift blacklist… panels. */
export function PersonActions({
  personId,
  nickname,
  blacklisted,
  futureCount,
}: {
  personId: string;
  nickname: string;
  blacklisted: boolean;
  futureCount: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [docs, setDocs] = useState<{ idCopy: string | null; bankBook: string | null } | null>(null);
  const [panel, setPanel] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const view = () =>
    start(async () => {
      setErr(null);
      const r = await viewPayeeDocs(personId);
      if ("error" in r) setErr(r.error);
      else setDocs(r);
    });

  const submit = () =>
    start(async () => {
      setErr(null);
      const r = blacklisted ? await liftBlacklistFromPhone(personId, reason) : await blacklistFromPhone(personId, reason);
      if (r && "error" in r) {
        setErr(r.error);
        return;
      }
      const cancelled = r && "cancelled" in r ? r.cancelled : 0;
      setDone(
        blacklisted
          ? `Blacklist lifted · ${nickname} is Inactive`
          : `Blacklisted · ${cancelled} future booking${cancelled === 1 ? "" : "s"} cancelled, venues told`,
      );
      setPanel(false);
      setReason("");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={view}
        disabled={pending}
        className="flex h-12 items-center justify-center border-[1.5px] border-ink bg-white text-[15px] font-semibold text-ink disabled:opacity-40"
      >
        {pending && !panel ? "…" : "View ID / book bank (logged)"}
      </button>
      {docs && (
        <div className="grid grid-cols-2 gap-px border border-line bg-line">
          {(
            [
              ["ID copy", docs.idCopy],
              ["Book bank", docs.bankBook],
            ] as const
          ).map(([l, href]) => (
            <div key={l} className="bg-white px-3 py-2.5">
              <Label size={10}>{l}</Label>
              {href ? (
                <a href={href} target="_blank" rel="noreferrer" className="mt-0.5 block font-mono text-[12px] font-semibold text-brand">
                  OPEN ↗
                </a>
              ) : (
                <div className="mt-0.5 font-mono text-[12px] text-faint">not uploaded</div>
              )}
            </div>
          ))}
          <div className="col-span-2 bg-white px-3 py-1.5 font-mono text-[10px] text-muted">View logged · links expire in 5 min</div>
        </div>
      )}

      {done && <div className="bg-ok-soft px-3.5 py-2.5 text-[13px] font-semibold text-ok-ink">✓ {done}</div>}

      {!panel ? (
        <button
          type="button"
          onClick={() => {
            setPanel(true);
            setDone(null);
          }}
          className={cn(
            "flex h-12 items-center justify-center border-[1.5px] bg-white text-[15px] font-semibold",
            blacklisted ? "border-ink text-ink" : "border-brand text-brand",
          )}
        >
          {blacklisted ? "Lift blacklist…" : "Blacklist…"}
        </button>
      ) : (
        <div className={cn("flex flex-col gap-2.5 border-2 bg-white p-3.5", blacklisted ? "border-ink" : "border-brand")}>
          <div className={cn("display text-[22px]", !blacklisted && "text-brand")}>{blacklisted ? `Lift blacklist on ${nickname}?` : `Blacklist ${nickname}?`}</div>
          <p className="text-[13px] leading-snug text-body2">
            {blacklisted
              ? `${nickname} goes back to Inactive. Set them active again from the roster when they can be booked.`
              : `Cancels ${futureCount} future booking${futureCount === 1 ? "" : "s"} and tells their venues ${nickname} is unavailable. Venues never see the reason.`}
          </p>
          <label className="flex flex-col gap-1.5">
            <Label size={10}>Reason (required · founders only)</Label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              className="min-h-[80px] w-full border-[1.5px] border-edge bg-white px-3 py-2 text-[15px] outline-none focus:border-ink"
            />
          </label>
          {err && <div className="text-[13px] font-semibold text-brand">{err}</div>}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setPanel(false);
                setErr(null);
              }}
              className="flex h-12 items-center justify-center border-[1.5px] border-edge bg-white text-[15px] font-semibold text-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={pending || reason.trim().length < 3}
              className={cn("flex h-12 items-center justify-center text-[15px] font-semibold text-white disabled:opacity-40", blacklisted ? "bg-ink" : "bg-brand")}
            >
              {pending ? "…" : blacklisted ? "Lift" : "Blacklist"}
            </button>
          </div>
        </div>
      )}
      {err && !panel && <div className="text-[13px] font-semibold text-brand">{err}</div>}
    </div>
  );
}
