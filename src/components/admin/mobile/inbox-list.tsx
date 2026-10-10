"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { InboxItem } from "@/server/queries/inbox";
import {
  allowLowMargin,
  askPicAboutMargin,
  decideApplication,
  holdPayout,
  nudgeVenues,
  remindPayee,
  undoHoldPayout,
} from "@/server/actions/founder-mobile";
import { Badge, Empty, type Tone } from "@/components/ui";
import { baht, followersShort } from "@/lib/money";
import { fmtNight, fmtTime } from "@/lib/time";
import { cn } from "@/lib/cn";
import { ago, markLabel } from "./format";

type Result = { label: string; undo?: () => Promise<unknown> };
type Act = { label: string; run?: () => Promise<Result>; href?: string; confirm?: string };

const HIDE_KEY = "fh-m-inbox-hidden";
const HIDE_DAYS = 7;

function readHidden(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDE_KEY) ?? "{}") as Record<string, number>;
    const now = Date.now();
    return Object.fromEntries(Object.entries(raw).filter(([, exp]) => exp > now));
  } catch {
    return {};
  }
}
function writeHidden(h: Record<string, number>) {
  try {
    localStorage.setItem(HIDE_KEY, JSON.stringify(h));
  } catch {
    /* private mode — dismissals last for this visit only */
  }
}

/** Throws the domain error message so the card can show it. */
async function must<T>(p: Promise<T | { error: string }>): Promise<T> {
  const r = await p;
  if (r && typeof r === "object" && "error" in r && typeof r.error === "string") throw new Error(r.error);
  return r as T;
}

const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function describe(i: InboxItem, hide: (key: string) => void): { tag: string; tone: Tone; edge: string; title: string; sub: string; left: Act; right: Act } {
  switch (i.kind) {
    case "dispute":
      return {
        tag: "DISPUTE",
        tone: "warnSoft",
        edge: "#F2B544",
        title: `${i.nickname} @ ${i.venueName}`,
        sub: `PIC: ${title(markLabel(i.picMark))} ${fmtTime(i.picMarkAt)} · Venue: ${title(markLabel(i.venueMark))}${i.venueMarkAt ? ` ${fmtTime(i.venueMarkAt)}` : ""}. Out of invoice + payout until you decide.`,
        left: { label: "Attended", href: `/admin/m/disputes/${i.bookingId}?outcome=attended` },
        right: { label: "No-show", href: `/admin/m/disputes/${i.bookingId}?outcome=no_show` },
      };
    case "application": {
      const checks = [
        i.duplicate ? "Possible duplicate" : "No duplicate",
        i.blacklistMatch ? "blacklist match" : "no blacklist match",
        i.declared20 ? "20+ declared" : "20+ not declared",
      ].join(", ");
      return {
        tag: "APPLICATION",
        tone: "brandSoft",
        edge: "#F3B9BD",
        title: [i.nickname, i.type, i.followers ? followersShort(i.followers) : null].filter(Boolean).join(" · "),
        sub: `${checks}. ${i.photoCount} photo${i.photoCount === 1 ? "" : "s"}${i.hasScreenshot ? " + IG screenshot" : ""}.`,
        left: {
          label: "Approve",
          run: async () => {
            await must(decideApplication(i.appId, "approve"));
            return { label: "Approved · onboarding invite sent" };
          },
        },
        right: { label: "Review", href: `/admin/m/applications?id=${i.appId}` },
      };
    }
    case "held": {
      const m = i.matched[0];
      return {
        tag: "HELD SIGN-UP",
        tone: "brand",
        edge: "#D6121F",
        title: m ? `${i.nickname} matches blacklisted ${m.nickname}` : `${i.nickname} · blacklist match`,
        sub: i.matchedOn.length ? `Same ${i.matchedOn.join(" and ")}. @${i.igHandle}` : `@${i.igHandle} matched a blacklisted person.`,
        left: {
          label: "Reject",
          confirm: `Decline ${i.nickname}'s sign-up? They can re-apply after 90 days.`,
          run: async () => {
            await must(decideApplication(i.appId, "decline", "Held sign-up rejected (blacklist match)"));
            return { label: "Rejected · can re-apply after 90 days" };
          },
        },
        right: {
          label: "Link + block",
          confirm: `Link ${i.nickname} to ${m?.nickname ?? "the blacklisted person"} and disable the account?`,
          run: async () => {
            await must(decideApplication(i.appId, "block", `Linked to blacklisted ${m?.nickname ?? "person"}`));
            return { label: `Linked to ${m?.nickname ?? "blacklisted person"} · account blocked` };
          },
        },
      };
    }
    case "low_margin": {
      const pic = i.picName ?? "PIC";
      return {
        tag: "LOW MARGIN",
        tone: "warnSoft",
        edge: "#F2B544",
        title: `${pic} → ${i.venueName} · ${i.nickname}`,
        sub: `${fmtNight(i.night)} · venue ${baht(i.venuePrice)} / net ${baht(i.netPay)} · margin ${i.pct}% (under ${i.threshold}%). ${
          i.shortlistStatus === "draft" ? "Shortlist not yet published." : "Published — the venue hasn't picked yet."
        }`,
        left: {
          label: "Allow",
          run: async () => {
            await must(allowLowMargin(i.itemId));
            hide(i.key);
            return { label: `Allowed · ${pic} told` };
          },
        },
        right: {
          label: `Ask ${pic}`,
          run: async () => {
            await must(askPicAboutMargin(i.itemId));
            return { label: `Asked ${pic} to re-check the price` };
          },
        },
      };
    }
    case "payout_blocked":
      return {
        tag: "PAYOUT BLOCKED",
        tone: "neutral",
        edge: "#CFC7C1",
        title: `${i.nickname} · ${baht(i.net, { decimals: true })} net`,
        sub: `${fmtNight(i.night)} · ${i.blockReason ?? "Payee details missing"}.`,
        left: {
          label: "Remind again",
          run: async () => {
            await must(remindPayee(i.payoutId));
            return { label: `Reminder sent to ${i.nickname}` };
          },
        },
        right: {
          label: "Hold",
          run: async () => {
            await must(holdPayout(i.payoutId));
            return { label: "Payout on hold", undo: () => must(undoHoldPayout(i.payoutId)) };
          },
        },
      };
    case "slots": {
      const n = i.venues.length;
      return {
        tag: "SLOTS",
        tone: "neutral",
        edge: "#CFC7C1",
        title: `${fmtNight(i.night)} · ${n} venue${n === 1 ? "" : "s"} without slots`,
        sub: `${i.venues.map((v) => v.name).join(", ")}.`,
        left: {
          label: "Nudge venues",
          run: async () => {
            const r = await must(nudgeVenues(i.night, i.venues.map((v) => v.id)));
            hide(i.key);
            return {
              label: r.venueUsers
                ? `Nudged ${n} venue${n === 1 ? "" : "s"}${r.pics ? " + PIC" : ""}`
                : `No venue logins yet · PIC asked to chase`,
            };
          },
        },
        right: { label: "Enter for them", href: n === 1 ? `/admin/venues/${i.venues[0].id}` : "/admin/venues" },
      };
    }
  }
}

function Card({ item, hide }: { item: InboxItem; hide: (key: string) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const d = describe(item, hide);

  const run = (a: Act) => {
    if (!a.run) return;
    if (a.confirm && !window.confirm(a.confirm)) return;
    setErr(null);
    start(async () => {
      try {
        setResult(await a.run!());
        router.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  };
  const undo = () => {
    if (!result?.undo) return;
    start(async () => {
      try {
        await result.undo!();
        setResult(null);
        router.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't undo");
      }
    });
  };

  const btn = (a: Act, primary: boolean) => {
    const cls = cn(
      "flex h-11 items-center justify-center px-2 text-[14px] font-semibold disabled:opacity-40",
      primary ? "bg-ink text-white" : "border-[1.5px] border-ink bg-white text-ink",
    );
    return a.href ? (
      <Link href={a.href} className={cls}>
        {a.label}
      </Link>
    ) : (
      <button type="button" className={cls} disabled={pending} onClick={() => run(a)}>
        {pending ? "…" : a.label}
      </button>
    );
  };

  return (
    <div className="border border-line bg-white" style={{ borderLeft: `4px solid ${d.edge}` }}>
      <div className="px-3.5 pb-3 pt-3">
        <div className="flex items-center justify-between gap-2">
          <Badge tone={d.tone} size={10}>
            {d.tag}
          </Badge>
          <span className="font-mono text-[10px] font-medium text-faint">{ago(item.at)}</span>
        </div>
        <div className="mt-2 text-[15px] font-bold leading-snug">{d.title}</div>
        <div className="mt-0.5 text-[12px] leading-snug text-muted">{d.sub}</div>
        {!result && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {btn(d.left, true)}
            {btn(d.right, false)}
          </div>
        )}
        {err && <div className="mt-2 text-[12px] font-semibold text-brand">{err}</div>}
      </div>
      {result && (
        <div className="flex items-center justify-between gap-3 bg-ok-soft px-3.5 py-2.5 text-[13px] font-semibold text-ok-ink">
          <span>✓ {result.label}</span>
          {result.undo && (
            <button type="button" onClick={undo} disabled={pending} className="font-mono text-[11px] font-semibold text-ink underline underline-offset-2">
              {pending ? "…" : "UNDO"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** M2 cards. The list is a snapshot so result bars stay put after the server data changes. */
export function InboxList({ items: initial }: { items: InboxItem[] }) {
  const [items] = useState(initial);
  const [hidden, setHidden] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const [justHidden, setJustHidden] = useState<Set<string>>(new Set());

  useEffect(() => {
    // localStorage is only readable after mount
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(readHidden());
    setReady(true);
  }, []);

  const hide = (key: string) => {
    const next = { ...readHidden(), [key]: Date.now() + HIDE_DAYS * 86_400_000 };
    writeHidden(next);
    setJustHidden((s) => new Set(s).add(key));
  };
  const restore = () => {
    writeHidden({});
    setHidden({});
  };

  // cards hidden on an earlier visit stay hidden; ones hidden now keep their result bar
  const shown = items.filter((i) => !hidden[i.key] || justHidden.has(i.key));
  const hiddenCount = ready ? items.length - shown.length : 0;

  return (
    <div className="flex flex-col gap-2.5">
      {shown.length === 0 && <Empty title="Inbox zero">Nothing is waiting on a founder.</Empty>}
      {shown.map((i) => (
        <Card key={i.key} item={i} hide={hide} />
      ))}
      {hiddenCount > 0 && (
        <button type="button" onClick={restore} className="self-start font-mono text-[11px] font-semibold text-muted underline underline-offset-2">
          SHOW {hiddenCount} DISMISSED
        </button>
      )}
    </div>
  );
}
