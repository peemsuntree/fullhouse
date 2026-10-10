"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { decideApplication } from "@/server/actions/founder-mobile";
import { cn } from "@/lib/cn";
import { StickyBar } from "./sticky-bar";

type Decision = "approve" | "waitlist" | "decline" | "block";

/** M4 sticky bar: Decline · Waitlist · APPROVE (held sign-ups: Reject · Link + block) + NEXT APPLICANT. */
export function ApplicationDecide({
  appId,
  nickname,
  held,
  decided,
  nextHref,
}: {
  appId: string;
  nickname: string;
  held: boolean;
  decided: boolean;
  nextHref: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const go = (d: Decision, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setErr(null);
    setBusy(d);
    start(async () => {
      const r = await decideApplication(appId, d);
      if (r && "error" in r) setErr(r.error);
      router.refresh();
      setBusy(null);
    });
  };
  const label = (d: Decision, text: string) => (pending && busy === d ? "…" : text);
  const base = "flex h-[52px] items-center justify-center text-[15px] font-semibold disabled:opacity-40";

  return (
    <StickyBar>
      {err && <div className="mb-2 text-[13px] font-semibold text-brand">{err}</div>}
      {!decided &&
        (held ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={pending} onClick={() => go("decline", `Decline ${nickname}? They can re-apply after 90 days.`)} className={cn(base, "border-[1.5px] border-edge bg-white text-muted")}>
              {label("decline", "Reject")}
            </button>
            <button type="button" disabled={pending} onClick={() => go("block", `Link ${nickname} to the blacklisted person and disable the account?`)} className={cn(base, "display bg-brand text-[18px] text-white")}>
              {label("block", "Link + block")}
            </button>
          </div>
        ) : (
          <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1.4fr" }}>
            <button type="button" disabled={pending} onClick={() => go("decline", `Decline ${nickname}? A polite email goes out; they can re-apply after 90 days.`)} className={cn(base, "border-[1.5px] border-edge bg-white text-muted")}>
              {label("decline", "Decline")}
            </button>
            <button type="button" disabled={pending} onClick={() => go("waitlist")} className={cn(base, "border-[1.5px] border-ink bg-white text-ink")}>
              {label("waitlist", "Waitlist")}
            </button>
            <button type="button" disabled={pending} onClick={() => go("approve")} className={cn(base, "display bg-brand text-[20px] text-white")}>
              {label("approve", "Approve")}
            </button>
          </div>
        ))}
      {nextHref ? (
        <Link href={nextHref} className={cn("mt-2 flex items-center justify-center font-mono text-[12px] font-semibold", decided ? "h-[52px] bg-ink text-white" : "h-8 text-ink")}>
          NEXT APPLICANT →
        </Link>
      ) : (
        decided && (
          <Link href="/admin/m/inbox" className="mt-2 flex h-[52px] items-center justify-center bg-ink font-mono text-[12px] font-semibold text-white">
            ALL DONE · BACK TO INBOX
          </Link>
        )
      )}
    </StickyBar>
  );
}
