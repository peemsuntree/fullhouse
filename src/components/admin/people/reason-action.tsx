"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Textarea, buttonClass, type ButtonVariant } from "@/components/ui";
import { Sheet } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { anonymiseAction, blacklistAction, liftBlacklistAction, liftVenueBlockAction } from "@/server/actions/founder-people";

type Kind = "blacklist" | "lift" | "liftBlock" | "anonymise";

const COPY: Record<Kind, { title: (n: string) => string; body: string; cta: string; placeholder: string }> = {
  blacklist: {
    title: (n) => `BLACKLIST ${n.toUpperCase()}?`,
    body: "Blocked at every venue. Cancels their future bookings, drops them from open shortlists and tells the affected venues and PICs they're no longer available. Venues and PICs see “Not allowed” — never the reason. Earned pay stays payable unless you hold the payout.",
    cta: "BLACKLIST",
    placeholder: "What happened — founders only",
  },
  lift: {
    title: (n) => `LIFT BLACKLIST · ${n.toUpperCase()}`,
    body: "They go back to Inactive. Set them Active again from the profile when they're ready to be shortlisted.",
    cta: "LIFT BLACKLIST",
    placeholder: "Why the ban ends",
  },
  anonymise: {
    title: (n) => `DELETE ${n.toUpperCase()}'S PROFILE?`,
    body: "PDPA deletion request. Removes the name, handle, photos, contact details, ID copy and bank details, and closes their account. Bookings, payouts, payments and 50 ทวิ certificates (with the legal name, tax ID and address) stay as the law requires. This can't be undone.",
    cta: "ANONYMISE",
    placeholder: "e.g. Deletion request by email, 10 Oct",
  },
  liftBlock: {
    title: (n) => `LIFT BLOCK · ${n.toUpperCase()}`,
    body: "They can appear on this venue's shortlists again.",
    cta: "LIFT BLOCK",
    placeholder: "e.g. Venue asked to see them again",
  },
};

/** Button → sheet with a required reason (logged) → founder action. */
export function ReasonAction({
  kind,
  id,
  name,
  label,
  variant = "outline",
  size = "sm",
  className,
  block,
}: {
  kind: Kind;
  id: string;
  name: string;
  label: React.ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  className?: string;
  block?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const c = COPY[kind];

  return (
    <>
      <button type="button" onClick={() => (setOpen(true), setErr(null), setDone(null))} className={cn(buttonClass(variant, { size, block }), className)}>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={kind === "blacklist" || kind === "anonymise" ? "FOUNDERS ONLY" : "LIFT"}>
        <div className="flex flex-col gap-3">
          <div className="display text-[28px] leading-tight">{c.title(name)}</div>
          <p className="text-[14px] leading-snug text-body2">{c.body}</p>
          <Field label="REASON (REQUIRED · LOGGED)">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={c.placeholder} autoFocus />
          </Field>
          {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
          {done && <span className="text-[13px] font-semibold text-ok-ink">{done}</span>}
          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={kind === "blacklist" || kind === "anonymise" ? "brand" : "ink"}
              display
              disabled={pending || reason.trim().length < 3}
              onClick={() =>
                start(async () => {
                  setErr(null);
                  const r =
                    kind === "blacklist"
                      ? await blacklistAction(id, reason)
                      : kind === "lift"
                        ? await liftBlacklistAction(id, reason)
                        : kind === "anonymise"
                          ? await anonymiseAction(id, reason)
                          : await liftVenueBlockAction(id, reason);
                  if ("error" in r) setErr(r.error);
                  else {
                    setReason("");
                    setOpen(false);
                    router.refresh();
                  }
                })
              }
            >
              {pending ? "…" : c.cta}
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
