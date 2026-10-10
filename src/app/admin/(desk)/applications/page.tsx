import Link from "next/link";
import { Page } from "@/components/shell/app-shell";
import { Badge, Empty, Label, Photo } from "@/components/ui";
import { ApplicationDetail } from "@/components/admin/applications/application-detail";
import { JOIN_STATUS, ago } from "@/components/admin/people/labels";
import { requireUser } from "@/server/auth";
import { JOIN_TABS, applicationsData, type JoinTab, type MatchFlags } from "@/server/queries/founder";
import { followersShort } from "@/lib/money";
import { cn } from "@/lib/cn";

const TAB_LABEL: Record<JoinTab, string> = { pending: "Pending", held: "Held", waitlisted: "Waitlisted", declined: "Declined", approved: "Approved" };

/** F16 · Applications to join — list on the left, detail on the right (?id=). */
export default async function ApplicationsPage(props: PageProps<"/admin/applications">) {
  await requireUser({ roles: ["founder"] });
  const sp = await props.searchParams;
  const id = typeof sp.id === "string" ? sp.id : null;
  let tab: JoinTab = JOIN_TABS.includes(sp.tab as JoinTab) ? (sp.tab as JoinTab) : "pending";
  let d = await applicationsData(tab, id);
  // a link to one application lands on its own tab
  if (d.detail && d.detail.app.status !== tab && !sp.tab) {
    tab = d.detail.app.status;
    d = await applicationsData(tab, id);
  }
  const toReview = d.counts.pending + d.counts.held;

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Label size={12}>SELF SIGN-UPS · NO APP ACCESS UNTIL APPROVED</Label>
          <h1 className="display text-[44px] leading-[1.1] lg:text-[56px]">
            APPLICATIONS <span className="text-brand">{toReview}</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {JOIN_TABS.map((t) => (
            <Link
              key={t}
              href={`/admin/applications?tab=${t}`}
              className={cn("border px-3.5 py-2 text-[13px] font-semibold", tab === t ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink")}
            >
              {TAB_LABEL[t]} <span className={cn("font-mono text-[11px]", t === "held" && d.counts.held && tab !== t ? "text-brand" : "opacity-70")}>{d.counts[t]}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
        <div className="border border-line bg-white max-lg:max-h-[320px] max-lg:overflow-y-auto">
          {d.list.length === 0 && <div className="px-4 py-5 text-[13px] text-muted">Nothing {TAB_LABEL[tab].toLowerCase()}.</div>}
          {d.list.map((j) => {
            const on = j.id === d.selectedId;
            const f = (j.matchFlags ?? {}) as MatchFlags;
            const s =
              j.status === "pending" && f.duplicatePersonIds?.length
                ? { label: "CHECK DUP", tone: "warnSoft" as const }
                : JOIN_STATUS[j.status];
            return (
              <Link
                key={j.id}
                href={`/admin/applications?tab=${tab}&id=${j.id}`}
                scroll={false}
                className={cn("flex items-center gap-3 border-b border-l-4 border-b-hair px-3.5 py-3 last:border-b-0", on ? "border-l-brand bg-brand-soft" : "border-l-transparent hover:bg-paper")}
              >
                <Photo src={j.photo} className="h-11 w-11 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="display text-[20px] uppercase leading-[1.1]">{j.nickname}</span>
                  <span className="truncate font-mono text-[11px] font-medium text-muted">
                    @{j.igHandle} · {[j.type, j.subtype].filter(Boolean).join(" · ") || "—"} · {followersShort(j.followers)}
                  </span>
                  <span className="font-mono text-[10px] text-faint">{ago(j.decidedAt ?? j.createdAt)}</span>
                </div>
                <Badge tone={s.tone} size={10} className="shrink-0 px-1.5 py-[3px]">
                  {s.label}
                </Badge>
              </Link>
            );
          })}
        </div>

        {d.detail ? (
          <ApplicationDetail key={d.detail.app.id + d.detail.app.status} d={d.detail} />
        ) : (
          <Empty title="No application selected">Pick someone on the left.</Empty>
        )}
      </div>
    </Page>
  );
}
