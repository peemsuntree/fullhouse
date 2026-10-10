import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { joinApplications, people, users } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { Badge, Empty, Facts, Photo, type Tone } from "@/components/ui";
import { BackLink, Screen } from "@/components/admin/mobile/ui";
import { ApplicationDecide } from "@/components/admin/mobile/application-decide";
import { followersShort } from "@/lib/money";
import { cn } from "@/lib/cn";

export const metadata = { title: "Applications" };

type Flags = { duplicatePersonIds?: string[]; blacklistPersonIds?: string[]; matchedOn?: string[] };

/** M4 · Applications — review one at a time. */
export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const wanted = id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;

  const d = await withAuth(async (tx) => {
    const open = await tx
      .select({ id: joinApplications.id, createdAt: joinApplications.createdAt, status: joinApplications.status })
      .from(joinApplications)
      .where(inArray(joinApplications.status, ["pending", "held"]))
      .orderBy(asc(joinApplications.createdAt));
    const pending = open.filter((a) => a.status === "pending");
    const currentId = wanted ?? pending[0]?.id ?? open[0]?.id ?? null;
    if (!currentId) return null;
    const [a] = await tx
      .select({
        app: joinApplications,
        email: users.email,
      })
      .from(joinApplications)
      .leftJoin(users, eq(users.id, joinApplications.userId))
      .where(eq(joinApplications.id, currentId));
    if (!a) return null;
    const f = (a.app.matchFlags as Flags) ?? {};
    const related = [...(f.duplicatePersonIds ?? []), ...(f.blacklistPersonIds ?? [])];
    const matches = await tx
      .select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle, status: people.status })
      .from(people)
      .where(
        and(
          isNull(people.deletedAt),
          related.length ? or(eq(people.igHandle, a.app.igHandle), inArray(people.id, related)) : eq(people.igHandle, a.app.igHandle),
        ),
      );
    const decider = a.app.decidedBy
      ? (await tx.select({ name: users.name }).from(users).where(eq(users.id, a.app.decidedBy)))[0]?.name ?? null
      : null;
    // the review queue: pending ones (+ this one, if it was just decided)
    const queue = pending.some((p) => p.id === a.app.id) ? pending : [...pending, { id: a.app.id, createdAt: a.app.createdAt, status: a.app.status }].sort((x, y) => +x.createdAt - +y.createdAt);
    const pos = queue.findIndex((q) => q.id === a.app.id);
    const after = queue.slice(pos + 1).find((q) => q.status === "pending") ?? queue.find((q) => q.status === "pending" && q.id !== a.app.id);
    return { a: a.app, email: a.email, f, matches, decider, pos, total: queue.length, nextId: after?.id ?? null };
  });

  if (!d)
    return (
      <Screen>
        <BackLink href="/admin/m/inbox">INBOX</BackLink>
        <h1 className="display text-[40px]">Applications</h1>
        <Empty title="No applications">Nobody is waiting for a decision.</Empty>
      </Screen>
    );

  const { a, f, matches } = d;
  const shot = fileUrl(a.igScreenshotFileId);
  const photos = (a.photoFileIds ?? []).slice(0, 4).map((x) => fileUrl(x));
  const dup = matches.filter((m) => m.status !== "blacklisted" && (m.igHandle === a.igHandle || (f.duplicatePersonIds ?? []).includes(m.id)));
  const bl = matches.filter((m) => m.status === "blacklisted" && (f.blacklistPersonIds ?? []).includes(m.id));
  const chips: { t: string; tone: Tone }[] = [
    dup.length ? { t: `POSSIBLE DUP · @${dup[0].igHandle}`, tone: "warnSoft" } : { t: "✓ NO DUP", tone: "okSoft" },
    bl.length ? { t: `BLACKLIST MATCH · ${bl[0].nickname}${f.matchedOn?.length ? ` (${f.matchedOn.join(", ")})` : ""}`, tone: "brand" } : { t: "✓ NO BLACKLIST", tone: "okSoft" },
    a.declared20 ? { t: "✓ 20+", tone: "okSoft" } : { t: "20+ NOT DECLARED", tone: "brandSoft" },
  ];
  if (a.referral) chips.push({ t: `REFERRAL · ${a.referral.toUpperCase()}`, tone: "neutral" });

  const decided = a.status === "approved" || a.status === "waitlisted" || a.status === "declined";
  const bar =
    a.status === "approved"
      ? { cls: "bg-ok-soft text-ok-ink", t: "✓ Approved · onboarding invite sent" }
      : a.status === "waitlisted"
        ? { cls: "bg-chip text-ink", t: "Waitlisted · added to Reserve" }
        : a.status === "declined"
          ? { cls: "bg-brand-soft text-brand", t: `Declined · ${bl.length ? "account blocked" : "polite email sent"}` }
          : null;

  return (
    <Screen>
      <BackLink href="/admin/m/inbox">INBOX</BackLink>
      <div className="flex items-end justify-between">
        <h1 className="display text-[40px]">Applications</h1>
        <span className="font-mono text-[13px] font-semibold">
          {d.pos + 1} / {d.total}
        </span>
      </div>

      <div className="flex gap-2">
        <div className="w-[110px] shrink-0">
          <Photo src={shot} ratio="9/16" className="border-2 border-ink" />
          <div className="mt-1 font-mono text-[9px] font-semibold text-muted">1 · IG PROFILE</div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <Photo key={i} src={photos[i]} ratio="1/1" label={photos[i] ? undefined : "no photo"} />
          ))}
        </div>
      </div>

      <div>
        <h2 className="display text-[44px]">{a.nickname}</h2>
        <div className="mt-1 font-mono text-[12px] font-medium text-muted">
          {[`@${a.igHandle}`, a.type, a.subtype, a.followers ? followersShort(a.followers) : null].filter(Boolean).join(" · ")}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <Badge key={c.t} tone={c.tone} size={10}>
            {c.t}
          </Badge>
        ))}
        {a.status === "held" && (
          <Badge tone="outlineBrand" size={10}>
            HELD
          </Badge>
        )}
      </div>

      <Facts
        items={[
          { l: "Age", v: a.age ?? "—" },
          { l: "Area", v: a.area ?? "—" },
          { l: "Nights", v: a.nightsPreferred ?? "—" },
          { l: "TikTok", v: a.tiktok ?? "—" },
          { l: "Past work", v: <span className="block max-w-[220px] whitespace-pre-line">{a.pastWork ?? "—"}</span> },
          { l: "Phone", v: a.phone ?? "—" },
          { l: "Email", v: d.email ?? "—" },
        ]}
      />

      {bar && (
        <div className={cn("px-3.5 py-3 text-[14px] font-semibold", bar.cls)}>
          {bar.t}
          {d.decider && <span className="font-normal"> · by {d.decider}</span>}
        </div>
      )}

      <ApplicationDecide
        appId={a.id}
        nickname={a.nickname}
        held={a.status === "held"}
        decided={decided}
        nextHref={d.nextId ? `/admin/m/applications?id=${d.nextId}` : null}
      />
    </Screen>
  );
}
