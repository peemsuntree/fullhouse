import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Badge, Photo } from "@/components/ui";
import { BlacklistSomeone, HeldActions } from "@/components/admin/blacklist/blacklist-client";
import { ReasonAction } from "@/components/admin/people/reason-action";
import { ago, listsLabel } from "@/components/admin/people/labels";
import { requireUser } from "@/server/auth";
import { blacklistData } from "@/server/queries/founder";

const COLS = "44px minmax(0,1fr) 80px minmax(0,2fr) 90px 110px 160px 100px";
const FIELDS = [
  ["IG", "IG HANDLE"],
  ["phone", "PHONE"],
  ["email", "EMAIL"],
  ["ID number", "ID NO."],
] as const;

/** F15 · Blacklist — founders only, reason required. Held sign-ups that match. */
export default async function BlacklistPage() {
  await requireUser({ roles: ["founder"] });
  const d = await blacklistData();
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-[44px] leading-none lg:text-[56px]">
            BLACKLIST <span className="text-brand">{d.people.length}</span>
          </h1>
          <p className="text-[14px] text-muted">Blocked at every venue. Venues and PICs see “Not allowed” — never the reason.</p>
        </div>
        <BlacklistSomeone />
      </div>

      <div className="overflow-x-auto border border-line bg-white">
        <div className="min-w-[980px]">
          <div className="label grid gap-3 border-b border-line px-4 py-2.5" style={{ gridTemplateColumns: COLS, fontSize: 10.5 }}>
            <span />
            <span>PERSON</span>
            <span>LIST</span>
            <span>REASON (FOUNDERS ONLY)</span>
            <span>BY</span>
            <span>DATE</span>
            <span>EFFECT</span>
            <span />
          </div>
          {d.people.length === 0 && <div className="px-4 py-5 text-[13px] text-muted">No one is blacklisted.</div>}
          {d.people.map((b) => (
            <div key={b.id} className="grid items-center gap-3 border-b border-hair px-4 py-3 text-[13px] last:border-b-0" style={{ gridTemplateColumns: COLS }}>
              <Link href={`/admin/people/${b.id}`}>
                <Photo src={b.photo} className="h-10 w-10" />
              </Link>
              <Link href={`/admin/people/${b.id}`} className="flex min-w-0 flex-col hover:text-brand">
                <span className="display text-[18px] uppercase leading-tight">{b.nickname}</span>
                <span className="truncate font-mono text-[11px] font-medium text-muted">@{b.ig_handle}</span>
              </Link>
              <span>{listsLabel(b.lists)}</span>
              <span>{b.reason ?? "—"}</span>
              <span>{b.byName}</span>
              <span className="font-mono text-[12px] font-medium">{b.at?.toUpperCase() ?? "—"}</span>
              <span className="text-[12px] text-muted">
                {b.cancelled} booking{b.cancelled === 1 ? "" : "s"} cancelled · {b.held ? `${b.held} payout held` : "0 payout held"}
              </span>
              <ReasonAction kind="lift" id={b.id} name={b.nickname} label="Lift…" variant="outlineInk" className="h-9 border" />
            </div>
          ))}
        </div>
      </div>

      <div className="border-2 border-brand bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3.5">
          <span className="display text-[24px] leading-none">HELD SIGN-UPS · POSSIBLE MATCHES</span>
          <span className="font-mono text-[11px] font-medium text-muted">CHECKED ON IG HANDLE · PHONE · EMAIL · ID NUMBER</span>
        </div>
        {d.held.length === 0 && <div className="px-4 py-5 text-[13px] text-muted">No held sign-ups.</div>}
        {d.held.map((h) => (
          <div
            key={h.id}
            className="grid items-center gap-4 border-b border-hair px-4 py-3.5 text-[13px] last:border-b-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_330px]"
          >
            <Link href={`/admin/applications?tab=held&id=${h.id}`} className="flex flex-col gap-0.5 hover:text-brand">
              <span className="font-mono text-[10px] font-medium text-muted">NEW SIGN-UP</span>
              <span className="display text-[20px] uppercase leading-tight">{h.nickname}</span>
              <span className="font-mono text-[11px] font-medium text-muted">
                @{h.igHandle} · signed up {ago(h.createdAt)}
              </span>
            </Link>
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[10px] font-medium text-brand">MATCHES BLACKLISTED</span>
              {h.matches.length ? (
                h.matches.map((m) => (
                  <Link key={m.id} href={`/admin/people/${m.id}`} className="display text-[20px] uppercase leading-tight hover:text-brand">
                    {m.nickname}
                  </Link>
                ))
              ) : (
                <span className="text-muted">—</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {FIELDS.map(([k, l]) => {
                const hit = h.matchedOn.includes(k);
                return (
                  <Badge key={k} tone={hit ? "brand" : "neutral"}>
                    {l} {hit ? "✓" : "✕"}
                  </Badge>
                );
              })}
            </div>
            <HeldActions appId={h.id} nickname={h.nickname} />
          </div>
        ))}
      </div>
    </Page>
  );
}
