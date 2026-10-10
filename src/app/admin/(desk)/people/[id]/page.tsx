import Link from "next/link";
import { notFound } from "next/navigation";
import { Page } from "@/components/shell/app-shell";
import { Badge, Notice } from "@/components/ui";
import { EditPersonButton, ProfilePhotos } from "@/components/admin/people/profile-client";
import { ReasonAction } from "@/components/admin/people/reason-action";
import {
  BlocksCard,
  BookingsTable,
  ConsentsCard,
  HistoryList,
  IncidentsCard,
  PayeeCard,
  RatesCard,
  RatingsCard,
  RotationCard,
} from "@/components/admin/people/profile-sections";
import { FEE_LABEL, LIST_LABEL, LIST_ORDER, OFFER_LABEL, STATUS_LABEL, STATUS_TONE, fmtStamp, listsLabel, shortDate } from "@/components/admin/people/labels";
import { requireUser } from "@/server/auth";
import { personProfile } from "@/server/queries/founder";
import type { PersonEdit } from "@/server/actions/founder-people";
import { followersShort } from "@/lib/money";
import { bkkToday, diffDays } from "@/lib/time";
import { cn } from "@/lib/cn";

const TABS = [
  ["overview", "Overview"],
  ["rotation", "Rotation"],
  ["ratings", "Ratings"],
  ["incidents", "Incidents"],
  ["rates", "Rates"],
  ["payee", "Payee"],
  ["bookings", "Bookings"],
  ["history", "History"],
] as const;
type Tab = (typeof TABS)[number][0];

/** F3 · Person profile (founders see everything; ID/bank views are logged). */
export default async function PersonPage(props: PageProps<"/admin/people/[id]">) {
  await requireUser({ roles: ["founder"] });
  const { id } = await props.params;
  const sp = await props.searchParams;
  const tab: Tab = TABS.some(([t]) => t === sp.tab) ? (sp.tab as Tab) : "overview";
  const p = await personProfile(id, { history: tab === "history" });
  if (!p) notFound();
  const person = p.person;
  if (person.mergedIntoId) {
    return (
      <Page>
        <Notice tone="neutral">
          {person.nickname} (@{person.igHandle}) was merged into another record.{" "}
          <Link href={`/admin/people/${person.mergedIntoId}`} className="font-semibold underline">
            Open the kept person →
          </Link>
        </Notice>
      </Page>
    );
  }
  const blacklisted = person.status === "blacklisted";
  const edit: PersonEdit = {
    nickname: person.nickname,
    igHandle: person.igHandle,
    lists: person.lists,
    type: person.type,
    subtype: person.subtype,
    gender: person.gender,
    followers: person.followers,
    tiktok: person.tiktok,
    area: person.area,
    phone: person.phone,
    email: person.email,
    birthYear: person.birthYear,
    defaultOffer: person.defaultOffer,
    defaultFeeTier: person.defaultFeeTier,
    status: person.status,
    picUserId: person.picUserId,
    verified20: person.verified20,
    remarks: person.remarks,
  };
  const rest = p.lastAttended ? diffDays(bkkToday(), p.lastAttended) : null;
  const facts: [string, React.ReactNode][] = [
    ["Gender", person.gender ?? "—"],
    ["Lists", listsLabel(person.lists)],
    ["Default offer", OFFER_LABEL[person.defaultOffer]],
    ["Fee tier", FEE_LABEL[person.defaultFeeTier]],
    ["PIC", p.picName ?? "—"],
    ["Phone", person.phone ?? "—"],
    ["Email", person.email ?? "—"],
    ["TikTok", person.tiktok ?? "—"],
    ["Area", person.area ?? "—"],
    ["Birth year", person.birthYear ?? "—"],
    ["Verified 20+", person.verified20 ? "Yes" : <span className="text-brand">No</span>],
    ["Last attended", p.lastAttended ? `${shortDate(p.lastAttended)}${rest !== null ? ` · ${rest}d rest` : ""}` : "Never"],
    ["Joined", fmtStamp(person.createdAt, false)],
    ["Onboarding", `${person.onboardingStatus.replace("_", " ")}${person.onboardingStatus !== "complete" ? ` · step ${person.onboardingStep}/6` : ""}`],
  ];

  return (
    <Page>
      <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
        {/* left column */}
        <div className="flex flex-col gap-3.5">
          <Link href="/admin/people" className="font-mono text-[12px] font-medium text-muted hover:text-ink">
            ← ROSTER
          </Link>
          <div className="max-w-[320px] max-lg:max-w-[260px]">
            <ProfilePhotos photos={p.photos} dim={blacklisted} />
          </div>
          <div className="border border-line bg-white">
            {facts.map(([l, v]) => (
              <div key={l} className="flex justify-between gap-2.5 border-b border-hair px-3.5 py-[9px] text-[13px] last:border-b-0">
                <span className="text-muted">{l}</span>
                <span className="text-right font-semibold">{v}</span>
              </div>
            ))}
          </div>
          {person.remarks && <div className="border border-line bg-white px-3.5 py-2.5 text-[13px] text-body2">{person.remarks}</div>}
          {blacklisted ? (
            <ReasonAction kind="lift" id={person.id} name={person.nickname} label="Lift blacklist…" variant="outlineInk" size="md" />
          ) : (
            <ReasonAction kind="blacklist" id={person.id} name={person.nickname} label="Blacklist…" variant="outlineBrand" size="md" />
          )}
          {!person.deletedAt && (
            <ReasonAction kind="anonymise" id={person.id} name={person.nickname} label="Deletion request · anonymise…" variant="ghost" size="sm" />
          )}
          {p.app && (
            <Link href={`/admin/applications?tab=${p.app.status}&id=${p.app.id}`} className="font-mono text-[11px] font-semibold text-muted hover:text-ink">
              JOIN APPLICATION · {p.app.status.toUpperCase()} →
            </Link>
          )}
        </div>

        {/* right column */}
        <div className="flex min-w-0 flex-col gap-[18px]">
          {blacklisted && (
            <Notice tone="brand">
              <b>Blacklisted</b> {person.blacklistedAt ? `· ${fmtStamp(person.blacklistedAt, false)}` : ""} {p.blacklistedByName ? `· by ${p.blacklistedByName}` : ""} — {person.blacklistReason ?? "no reason recorded"}
            </Notice>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="display text-[52px] uppercase leading-[0.95] lg:text-[72px]">{person.nickname}</h1>
              <div className="font-mono text-[13px] font-medium text-muted">
                <a href={`https://instagram.com/${person.igHandle}`} target="_blank" rel="noreferrer" className="hover:text-brand">
                  @{person.igHandle}
                </a>
                {[person.type, person.subtype].filter(Boolean).length ? ` · ${[person.type, person.subtype].filter(Boolean).join(" · ")}` : ""}
                {person.followers !== null ? ` · ${followersShort(person.followers)}` : ""}
                {person.followersCheckedAt ? ` (checked ${shortDate(person.followersCheckedAt)})` : ""}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS_TONE[person.status]} className="px-2.5 py-[5px]">
                {STATUS_LABEL[person.status].toUpperCase()}
              </Badge>
              {LIST_ORDER.filter((l) => person.lists.includes(l)).map((l) => (
                <Badge key={l} tone="outline" className="px-2.5 py-[5px]">
                  {LIST_LABEL[l].toUpperCase()}
                </Badge>
              ))}
              <EditPersonButton id={person.id} initial={edit} pics={p.pics} types={p.types} />
            </div>
          </div>

          <div className="flex overflow-x-auto border-b-2 border-ink">
            {TABS.map(([t, l]) => (
              <Link
                key={t}
                href={t === "overview" ? `/admin/people/${person.id}` : `/admin/people/${person.id}?tab=${t}`}
                className={cn("shrink-0 px-4 py-2.5 text-[14px] font-semibold", tab === t ? "bg-ink text-white" : "text-ink hover:bg-white")}
              >
                {l}
              </Link>
            ))}
          </div>

          {tab === "overview" && (
            <>
              <div className="grid gap-[18px] xl:grid-cols-2">
                <RotationCard p={p} />
                <RatesCard p={p} />
                <RatingsCard p={p} limit={4} />
                <div className="flex flex-col gap-[18px]">
                  <IncidentsCard p={p} />
                  <PayeeCard p={p} />
                </div>
              </div>
              <div className="grid gap-[18px] xl:grid-cols-2">
                <BlocksCard p={p} />
                <ConsentsCard p={p} />
              </div>
              <BookingsTable p={p} limit={8} />
            </>
          )}
          {tab === "rotation" && <RotationCard p={p} wide />}
          {tab === "ratings" && <RatingsCard p={p} />}
          {tab === "incidents" && (
            <div className="grid gap-[18px] xl:grid-cols-2">
              <IncidentsCard p={p} />
              <BlocksCard p={p} />
            </div>
          )}
          {tab === "rates" && <RatesCard p={p} />}
          {tab === "payee" && (
            <div className="grid gap-[18px] xl:grid-cols-2">
              <PayeeCard p={p} />
              <ConsentsCard p={p} />
            </div>
          )}
          {tab === "bookings" && <BookingsTable p={p} />}
          {tab === "history" && <HistoryList p={p} />}
        </div>
      </div>
    </Page>
  );
}
