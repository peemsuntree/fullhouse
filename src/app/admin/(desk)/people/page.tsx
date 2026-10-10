import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { Photo } from "@/components/ui";
import { RosterFilters } from "@/components/admin/people/roster-filters";
import { MergeDuplicatesButton, RosterTable } from "@/components/admin/people/roster-table";
import { AddPersonButton } from "@/components/admin/people/add-person";
import { ago } from "@/components/admin/people/labels";
import { requireUser } from "@/server/auth";
import { ROSTER_PAGE, rosterData, type MatchFlags } from "@/server/queries/founder";
import { cn } from "@/lib/cn";

/** F2 · Roster — search, filters, bulk-safe edits, merge duplicates, sign-ups strip. */
export default async function RosterPage(props: PageProps<"/admin/people">) {
  await requireUser({ roles: ["founder"] });
  const sp = await props.searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const d = await rosterData({
    q: s("q"),
    list: s("list"),
    type: s("type"),
    status: s("status"),
    rest: s("rest") ? Number(s("rest")) : undefined,
    pic: s("pic"),
    payee: s("payee"),
    page: s("page") ? Number(s("page")) : 1,
  });
  const list = s("list") ?? "";
  const keep = (patch: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") p.set(k, v);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, String(v));
    }
    const q = p.toString();
    return q ? `/admin/people?${q}` : "/admin/people";
  };
  const tabs = [
    { v: "", l: "All", n: d.counts.total_all },
    { v: "main", l: "Main", n: d.counts.main },
    { v: "kol", l: "KOL", n: d.counts.kol },
    { v: "ff", l: "F&F", n: d.counts.ff },
    { v: "reserve", l: "Reserve", n: d.counts.reserve },
  ];
  const pages = Math.max(1, Math.ceil(d.total / ROSTER_PAGE));

  return (
    <Page>
      <PageHeader
        title={
          <>
            ROSTER <span className="text-faint">{d.counts.total_all}</span>
          </>
        }
        right={
          <div className="flex gap-2">
            <MergeDuplicatesButton dups={d.dups} />
            <AddPersonButton pics={d.pics} types={d.types} />
          </div>
        }
      />

      <div className="flex overflow-x-auto border-b-2 border-ink">
        {tabs.map((t) => (
          <Link
            key={t.v}
            href={keep({ list: t.v || null, page: null })}
            className={cn("shrink-0 px-4 py-2.5 text-[14px] font-semibold", list === t.v ? "bg-ink text-white" : "text-ink hover:bg-white")}
          >
            {t.l} <span className="font-mono text-[11px] font-medium opacity-70">{t.n}</span>
          </Link>
        ))}
        <Link href="/admin/applications" className="shrink-0 px-4 py-2.5 text-[14px] font-semibold text-brand hover:bg-white">
          Sign-ups <span className="font-mono text-[11px] font-medium opacity-70">{d.signups.length}</span>
        </Link>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 border border-line bg-white">
          <RosterFilters types={d.types} pics={d.pics} />
          {d.rows.length === 0 ? (
            <div className="px-4 py-8 text-center text-[14px] text-muted">No one matches these filters.</div>
          ) : (
            <RosterTable rows={d.rows} night={d.night} pics={d.pics} dups={d.dups} />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[11px] font-medium text-muted">
            <span>
              SHOWING {d.rows.length ? (d.page - 1) * ROSTER_PAGE + 1 : 0}–{(d.page - 1) * ROSTER_PAGE + d.rows.length} OF {d.total}
            </span>
            {pages > 1 && (
              <span className="flex gap-1">
                {d.page > 1 && (
                  <Link href={keep({ page: d.page - 1 })} className="px-2 py-1 hover:text-ink">
                    ‹
                  </Link>
                )}
                {Array.from({ length: pages }, (_, i) => i + 1)
                  .filter((n) => n === 1 || n === pages || Math.abs(n - d.page) <= 2)
                  .map((n) => (
                    <Link key={n} href={keep({ page: n })} className={cn("px-2 py-1", n === d.page ? "bg-ink text-white" : "hover:text-ink")}>
                      {n}
                    </Link>
                  ))}
                {d.page < pages && (
                  <Link href={keep({ page: d.page + 1 })} className="px-2 py-1 hover:text-ink">
                    ›
                  </Link>
                )}
              </span>
            )}
          </div>
        </div>

        <SignupsStrip signups={d.signups} />
      </div>
    </Page>
  );
}

function SignupsStrip({ signups }: { signups: Awaited<ReturnType<typeof rosterData>>["signups"] }) {
  return (
    <div className="flex flex-col border-2 border-brand bg-white">
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3.5">
        <span className="display text-[24px] leading-none">SIGN-UPS · {signups.length}</span>
        <span className="font-mono text-[11px] font-medium text-muted">SELF SIGN-UP</span>
      </div>
      {signups.length === 0 && <div className="px-4 py-4 text-[13px] text-muted">No sign-ups waiting.</div>}
      {signups.slice(0, 6).map((a) => {
        const f = (a.matchFlags ?? {}) as MatchFlags;
        const held = a.status === "held" || (f.blacklistPersonIds?.length ?? 0) > 0;
        const dup = (f.duplicatePersonIds?.length ?? 0) > 0;
        const note = held ? "Matches a blacklisted person — see Blacklist" : dup ? "Possible duplicate of someone in the roster" : "No match. New person.";
        return (
          <div key={a.id} className="flex flex-col gap-2 border-b border-hair px-4 py-3.5 last:border-b-0">
            <div className="flex items-center gap-2.5">
              <Photo className="h-10 w-10 shrink-0" />
              <div className="flex min-w-0 flex-col gap-px">
                <span className="display text-[18px] uppercase leading-tight">{a.nickname}</span>
                <span className="truncate font-mono text-[11px] font-medium text-muted">
                  @{a.igHandle} · {ago(a.createdAt)}
                </span>
              </div>
            </div>
            <span className={cn("text-[12px]", held ? "text-brand" : dup ? "text-warn-ink" : "text-muted")}>{note}</span>
            <div className="grid grid-cols-2 gap-1.5">
              <Link href={`/admin/applications?${held ? "tab=held&" : ""}id=${a.id}`} className="flex h-9 items-center justify-center bg-ink text-[13px] font-semibold text-white">
                Review
              </Link>
              <Link
                href={held ? "/admin/blacklist" : `/admin/applications?id=${a.id}`}
                className="flex h-9 items-center justify-center border border-edge bg-white text-[13px]"
              >
                {held ? "Blacklist" : dup ? "Link to roster" : "Approve + add"}
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
