"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Photo, type Tone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { followersShort } from "@/lib/money";
import { decideApplicationAction, type DecideOpts } from "@/server/actions/founder-people";
import type { AppDetail } from "@/server/queries/founder";
import { FEE_LABEL, FEES, JOIN_STATUS, LIST_LABEL, OFFER_LABEL, OFFERS, fmtStamp } from "@/components/admin/people/labels";

type Decision = "approve" | "waitlist" | "decline" | "block";
const UNDO_SECONDS = 6;

const QUEUED: Record<Decision, { label: string; tone: string }> = {
  approve: { label: "✓ Approving · onboarding invite goes out", tone: "bg-ok-soft text-ok-ink" },
  waitlist: { label: "Waitlisting · adding to the Reserve list", tone: "bg-chip text-ink" },
  decline: { label: "Declining · polite “not right now” email", tone: "bg-brand-soft text-brand" },
  block: { label: "Linking to the blacklisted person · account blocked", tone: "bg-brand text-white" },
};

const field = "h-10 w-full border border-edge bg-white px-2.5 text-[13px] outline-none focus:border-ink";

export function ApplicationDetail({ d }: { d: AppDetail }) {
  const a = d.app;
  const router = useRouter();
  const [photo, setPhoto] = useState(0);
  const [checked, setChecked] = useState({ handle: false, followers: false });
  const [note, setNote] = useState(a.internalNote ?? "");
  const [list, setList] = useState<"kol" | "main" | "ff">("kol");
  const [type, setType] = useState([a.type, a.subtype].filter(Boolean).join(" · "));
  const [tier, setTier] = useState("standard_bottle|standard");
  const [pic, setPic] = useState(a.picUserId ?? "");
  const [link, setLink] = useState<string>(d.duplicates[0]?.id ?? "");
  const [queued, setQueued] = useState<{ decision: Decision; opts: DecideOpts } | null>(null);
  const [left, setLeft] = useState(UNDO_SECONDS);
  const [busy, setBusy] = useState<Decision | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pendingRef = useRef<{ decision: Decision; opts: DecideOpts } | null>(null);
  const timers = useRef<{ tick?: ReturnType<typeof setInterval>; fire?: ReturnType<typeof setTimeout> }>({});

  const clearTimers = () => {
    clearInterval(timers.current.tick);
    clearTimeout(timers.current.fire);
  };
  const commit = async (q: { decision: Decision; opts: DecideOpts }) => {
    clearTimers();
    pendingRef.current = null;
    setBusy(q.decision);
    setQueued(null);
    const r = await decideApplicationAction(a.id, q.decision, q.opts);
    setBusy(null);
    if ("error" in r) setErr(r.error);
    else router.refresh();
  };

  // leaving the page (or picking another applicant) while the undo window is open commits right away
  useEffect(() => {
    const t = timers.current;
    return () => {
      clearInterval(t.tick);
      clearTimeout(t.fire);
      if (pendingRef.current) void decideApplicationAction(a.id, pendingRef.current.decision, pendingRef.current.opts);
    };
  }, [a.id]);

  function queue(decision: Decision) {
    setErr(null);
    const [offer, fee] = tier.split("|");
    const [t, ...sub] = type.split("·").map((s) => s.trim());
    const opts: DecideOpts = {
      note: note.trim() || null,
      picUserId: pic || null,
      type: t || null,
      subtype: sub.join(" · ") || null,
      list,
      defaultOffer: offer as DecideOpts["defaultOffer"],
      defaultFeeTier: fee as DecideOpts["defaultFeeTier"],
      linkPersonId: decision === "approve" || decision === "waitlist" ? link || null : null,
    };
    const q = { decision, opts };
    pendingRef.current = q;
    setLeft(UNDO_SECONDS);
    setQueued(q);
    clearTimers();
    timers.current.tick = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000);
    timers.current.fire = setTimeout(() => void commit(q), UNDO_SECONDS * 1000);
  }
  function undo() {
    clearTimers();
    pendingRef.current = null;
    setQueued(null);
  }

  const st = JOIN_STATUS[a.status];
  const held = a.status === "held" || d.blacklistMatches.length > 0;
  const open = a.status === "pending" || a.status === "held" || a.status === "waitlisted";
  const photos = d.photos;
  const facts: [string, string][] = [
    ["AGE", a.age ? String(a.age) : "—"],
    ["AREA", a.area ?? "—"],
    ["NIGHTS", a.nightsPreferred ?? "—"],
    ["TYPE", [a.type, a.subtype].filter(Boolean).join(" · ") || "—"],
    ["TIKTOK", a.tiktok ?? "—"],
    ["PHONE", a.phone ?? "—"],
    ["EMAIL", d.email ?? "—"],
    ["PAST WORK", a.pastWork ?? "—"],
    ["SOURCE", a.referral ? `Referred · ${a.referral}` : "Self sign-up"],
  ];
  const chips: { l: string; tone: Tone }[] = [];
  if (d.duplicates.length) for (const p of d.duplicates) chips.push({ l: `POSSIBLE DUP · @${p.igHandle}`, tone: "warnSoft" });
  else chips.push({ l: "✓ NO DUPLICATE", tone: "okSoft" });
  if (d.blacklistMatches.length)
    chips.push({
      l: `✕ MATCHES BLACKLIST${d.matchedOn.length ? ` · ${d.matchedOn.map((m) => m.toUpperCase()).join(" + ")}` : ""}`,
      tone: "brand",
    });
  else chips.push({ l: "✓ NO BLACKLIST MATCH", tone: "okSoft" });
  chips.push(a.declared20 ? { l: "✓ 20+ DECLARED", tone: "okSoft" } : { l: "✕ NOT 20+", tone: "brand" });
  chips.push({ l: `${photos.length} PHOTOS`, tone: "neutral" });
  if (a.referral) chips.push({ l: `REFERRAL · ${a.referral.toUpperCase()}`, tone: "neutral" });
  if (a.pdpaAcceptedAt) chips.push({ l: "PDPA ✓", tone: "neutral" });

  return (
    <div className="grid border-2 border-ink bg-white lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
      {/* media column */}
      <div className="flex flex-col gap-1.5 border-line p-4 max-lg:border-b lg:border-r">
        <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-2">
          <a href={d.screenshot ?? undefined} target="_blank" rel="noreferrer" className="relative block border-2 border-ink">
            <Photo src={d.screenshot} ratio="9/16" className="w-full" />
            <span className="absolute bottom-1 left-1 bg-white px-1 font-mono text-[9px] font-semibold">1 · IG PROFILE</span>
          </a>
          <div className="flex flex-col gap-1.5 text-[12px]">
            <span className="font-mono text-[10px] font-medium text-muted">CHECK AGAINST SCREENSHOT</span>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" className="accent-ok" checked={checked.handle} onChange={(e) => setChecked((c) => ({ ...c, handle: e.target.checked }))} />
              <span>
                Handle <b>@{a.igHandle}</b> {checked.handle && <span className="text-ok-ink">✓</span>}
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" className="accent-ok" checked={checked.followers} onChange={(e) => setChecked((c) => ({ ...c, followers: e.target.checked }))} />
              <span>
                Followers <b>{followersShort(a.followers)}</b> {checked.followers && <span className="text-ok-ink">✓</span>}
              </span>
            </label>
            <span className="text-muted">Screenshot uploaded {d.screenshotAt ? fmtStamp(d.screenshotAt) : "—"}</span>
            <a href={`https://instagram.com/${a.igHandle}`} target="_blank" rel="noreferrer" className="mt-auto font-mono text-[11px] font-semibold text-brand">
              OPEN INSTAGRAM ↗
            </a>
          </div>
        </div>
        <div className="relative">
          <Photo src={photos[photo]} ratio="3/4" className="w-full" />
          <span className="absolute bottom-2 left-2 bg-white/85 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
            {photos.length ? `PHOTO ${photo + 1} OF ${photos.length}` : "NO PHOTOS"}
          </span>
          {photos.length > 1 && (
            <>
              <button type="button" aria-label="Previous photo" onClick={() => setPhoto((p) => (p - 1 + photos.length) % photos.length)} className="absolute left-0 top-1/2 h-10 w-8 -translate-y-1/2 bg-white/80 text-[18px]">
                ‹
              </button>
              <button type="button" aria-label="Next photo" onClick={() => setPhoto((p) => (p + 1) % photos.length)} className="absolute right-0 top-1/2 h-10 w-8 -translate-y-1/2 bg-white/80 text-[18px]">
                ›
              </button>
            </>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {photos.map((u, i) => (
            <button key={i} type="button" onClick={() => setPhoto(i)} className={cn(i === photo && "outline-2 outline-offset-[-2px] outline-ink")} aria-label={`Photo ${i + 1}`}>
              <Photo src={u} ratio="1" className="w-full" />
            </button>
          ))}
        </div>
      </div>

      {/* details column */}
      <div className="flex min-w-0 flex-col gap-3.5 p-[18px]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="display text-[44px] uppercase leading-[1.05] xl:text-[52px]">{a.nickname}</div>
            <div className="font-mono text-[12px] font-medium text-muted">
              @{a.igHandle} · applied {fmtStamp(a.createdAt)}
            </div>
          </div>
          <Badge tone={st.tone} className="px-2.5 py-[5px]">
            {st.label}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-3">
          {facts.map(([l, v]) => (
            <div key={l} className="flex min-w-0 flex-col gap-px bg-white px-2.5 py-[9px]">
              <span className="font-mono text-[10px] font-medium text-muted">{l}</span>
              <span className="truncate text-[13px] font-semibold" title={v}>
                {v}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <Badge key={c.l} tone={c.tone}>
              {c.l}
            </Badge>
          ))}
        </div>

        {d.blacklistMatches.length > 0 && (
          <div className="border-2 border-brand px-3 py-2.5 text-[13px]">
            <span className="font-mono text-[10px] font-semibold text-brand">MATCHES BLACKLISTED</span>
            {d.blacklistMatches.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2">
                <span>
                  <b className="display text-[20px] uppercase">{m.nickname}</b> <span className="font-mono text-[11px] text-muted">@{m.igHandle}</span>
                </span>
                <Link href={`/admin/people/${m.id}`} className="font-mono text-[11px] font-semibold text-brand">
                  PROFILE →
                </Link>
              </div>
            ))}
          </div>
        )}

        {queued || busy ? (
          <div className={cn("flex items-center justify-between gap-3 px-3.5 py-3.5 text-[14px] font-bold", QUEUED[queued?.decision ?? busy ?? "approve"].tone)}>
            <span>{queued ? `${QUEUED[queued.decision].label} in ${left}s` : "Saving…"}</span>
            {queued && !busy && (
              <button type="button" onClick={undo} className="p-2 font-mono text-[11px] font-semibold">
                UNDO
              </button>
            )}
          </div>
        ) : open ? (
          <div className="flex flex-col gap-2.5 border-t border-line pt-3.5">
            {held ? (
              <>
                <span className="display text-[22px] leading-tight">HELD · POSSIBLE BLACKLIST MATCH</span>
                <p className="text-[13px] text-muted">
                  Checked on IG handle, phone, email and ID number. Reject sends the polite email; Link + block ties the account to the blacklisted person and disables it; Approve anyway
                  only if it&apos;s clearly someone else.
                </p>
                <input className={field} placeholder="Internal note (KOL never sees this)" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => queue("decline")} className="h-[50px] bg-brand text-[14px] font-semibold text-white">
                    Reject
                  </button>
                  <button type="button" onClick={() => queue("block")} className="h-[50px] border-[1.5px] border-ink bg-white text-[14px] font-semibold">
                    Link + block
                  </button>
                  <button
                    type="button"
                    onClick={() => window.confirm("Approve even though they match a blacklisted person?") && queue("approve")}
                    className="h-[50px] border-[1.5px] border-edge bg-white text-[14px]"
                  >
                    Approve anyway
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="display text-[22px] leading-tight">IF APPROVED</span>
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                  <Setup label="LIST">
                    <select className={field} value={list} onChange={(e) => setList(e.target.value as "kol")}>
                      {(["kol", "main", "ff"] as const).map((l) => (
                        <option key={l} value={l}>
                          {LIST_LABEL[l]}
                        </option>
                      ))}
                    </select>
                  </Setup>
                  <Setup label="TYPE · SUBTYPE">
                    <input className={field} value={type} onChange={(e) => setType(e.target.value)} placeholder="DJ · House" />
                  </Setup>
                  <Setup label="DEFAULT TIER">
                    <select className={field} value={tier} onChange={(e) => setTier(e.target.value)}>
                      {OFFERS.flatMap((o) =>
                        FEES.map((f) => (
                          <option key={`${o}|${f}`} value={`${o}|${f}`}>
                            {OFFER_LABEL[o].replace(" Bottle", "")} · {FEE_LABEL[f]}
                          </option>
                        )),
                      )}
                    </select>
                  </Setup>
                  <Setup label="PIC">
                    <select className={field} value={pic} onChange={(e) => setPic(e.target.value)}>
                      <option value="">No PIC yet</option>
                      {d.pics.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Setup>
                </div>
                {d.duplicates.length > 0 && (
                  <Setup label="POSSIBLE DUPLICATE — LINK OR ADD NEW?">
                    <select className={field} value={link} onChange={(e) => setLink(e.target.value)}>
                      {d.duplicates.map((p) => (
                        <option key={p.id} value={p.id}>
                          Link to {p.nickname} · @{p.igHandle} (already in roster)
                        </option>
                      ))}
                      <option value="">Approve as a new person</option>
                    </select>
                  </Setup>
                )}
                <input className={field} placeholder="Internal note (KOL never sees this)" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="grid grid-cols-[2fr_1fr_1fr] gap-2">
                  <button type="button" onClick={() => queue("approve")} className="display h-[50px] bg-brand text-[16px] text-white xl:text-[18px]">
                    APPROVE → ONBOARDING
                  </button>
                  {a.status === "waitlisted" ? (
                    <span className="flex h-[50px] items-center justify-center bg-chip text-center text-[12px] text-muted">On Reserve</span>
                  ) : (
                    <button type="button" onClick={() => queue("waitlist")} className="h-[50px] border-[1.5px] border-ink bg-white text-[14px] font-semibold">
                      Waitlist · Reserve
                    </button>
                  )}
                  <button type="button" onClick={() => queue("decline")} className="h-[50px] border-[1.5px] border-edge bg-white text-[14px] font-semibold">
                    Decline
                  </button>
                </div>
                <span className="text-[12px] text-muted">Decline sends a polite “not right now” email — no reason shown. They can re-apply after 90 days.</span>
              </>
            )}
            {err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
          </div>
        ) : (
          <DecidedBar d={d} />
        )}
        {!open && err && <span className="text-[13px] font-semibold text-brand">{err}</span>}
      </div>
    </div>
  );
}

function Setup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-mono text-[10px] font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

function DecidedBar({ d }: { d: AppDetail }) {
  const a = d.app;
  const by = d.decidedByName ? ` by ${d.decidedByName}` : "";
  const when = a.decidedAt ? ` · ${fmtStamp(a.decidedAt)}` : "";
  const info =
    a.status === "approved"
      ? { l: `✓ Approved${by}${when} · onboarding invite sent · added to roster`, c: "bg-ok-soft text-ok-ink" }
      : a.status === "declined" && d.accountStatus === "disabled"
        ? { l: `Linked to a blacklisted person + blocked${by}${when}`, c: "bg-brand text-white" }
        : { l: `Declined${by}${when} · “not right now” email sent${a.reapplyAfter ? ` · can re-apply after ${a.reapplyAfter}` : ""}`, c: "bg-chip text-ink" };
  return (
    <div className="flex flex-col gap-2">
      <div className={cn("flex flex-wrap items-center justify-between gap-2 px-3.5 py-3.5 text-[14px] font-bold", info.c)}>
        <span>{info.l}</span>
        {a.personId && (
          <Link href={`/admin/people/${a.personId}`} className="font-mono text-[11px] font-semibold underline-offset-2 hover:underline">
            PROFILE →
          </Link>
        )}
      </div>
      {a.internalNote && <div className="text-[13px] text-muted">Note: {a.internalNote}</div>}
    </div>
  );
}
