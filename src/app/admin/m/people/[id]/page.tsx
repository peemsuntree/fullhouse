import { notFound } from "next/navigation";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { bookings, incidents, people, personPhotos, users, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { Badge, Facts, Photo, Stats } from "@/components/ui";
import { BackLink, Screen } from "@/components/admin/mobile/ui";
import { PersonActions } from "@/components/admin/mobile/person-actions";
import { baht, followersShort } from "@/lib/money";
import { addDays, bkkToday, fmtNight, monthLabel } from "@/lib/time";

export const metadata = { title: "Person" };

const MISSING: Record<string, string> = {
  legal_name: "legal name",
  tax_id: "tax ID",
  address: "address",
  bank_account: "bank account",
  bank_book: "book bank copy",
  id_copy: "ID copy",
  verified_20: "20+ check",
  needs_review: "bank change to review",
};

/** M6 · Person quick view — status, payee, blacklist. */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const today = bkkToday();

  const d = await withAuth(async (tx) => {
    const [p] = await tx
      .select({
        id: people.id,
        nickname: people.nickname,
        igHandle: people.igHandle,
        type: people.type,
        followers: people.followers,
        status: people.status,
        lists: people.lists,
        picName: users.name,
        blacklistReason: people.blacklistReason,
        blacklistedAt: people.blacklistedAt,
        mergedIntoId: people.mergedIntoId,
      })
      .from(people)
      .leftJoin(users, eq(users.id, people.picUserId))
      .where(and(eq(people.id, id), isNull(people.deletedAt)));
    if (!p) return null;
    const [photo] = await tx
      .select({ fileId: personPhotos.fileId })
      .from(personPhotos)
      .where(and(eq(personPhotos.personId, id), isNull(personPhotos.deletedAt)))
      .orderBy(asc(personPhotos.position))
      .limit(1);
    const [st] = await tx
      .select({
        nights: sql<number>`count(*) filter (where ${bookings.status} = 'attended' and ${bookings.night} >= ${addDays(today, -90)})::int`,
        rating: sql<string | null>`round(avg(${bookings.venueRating}) filter (where ${bookings.status} = 'attended'), 1)::text`,
        avgMargin: sql<string | null>`round(avg(${bookings.venuePrice} - coalesce(${bookings.netPay}, 0)) filter (where ${bookings.status} = 'attended' and ${bookings.night} >= ${addDays(today, -90)} and ${bookings.venuePrice} > 0), 0)::text`,
      })
      .from(bookings)
      .where(eq(bookings.personId, id));
    const [last] = await tx
      .select({ night: bookings.night, venue: venues.name })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(and(eq(bookings.personId, id), eq(bookings.status, "attended")))
      .orderBy(desc(bookings.night))
      .limit(1);
    const future = await tx
      .select({ night: bookings.night, venue: venues.name, status: bookings.status })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(and(eq(bookings.personId, id), gte(bookings.night, today), inArray(bookings.status, ["requested", "confirmed"])))
      .orderBy(asc(bookings.night));
    const [ready] = await tx.execute<{ missing: string[] | null }>(sql`select missing from payee_readiness where person_id = ${id}`);
    const inc = await tx
      .select({ kind: incidents.kind, night: incidents.night, at: incidents.createdAt })
      .from(incidents)
      .where(and(eq(incidents.personId, id), isNull(incidents.deletedAt)))
      .orderBy(desc(incidents.createdAt));
    return { p, photo, st, last, future, ready, inc };
  });
  if (!d) notFound();
  const { p, photo, st, last, future, ready, inc } = d;

  const blacklisted = p.status === "blacklisted";
  const missing = ready?.missing ?? [];
  const latestInc = inc[0];
  const incMonth = latestInc ? monthLabel(Number((latestInc.night ?? bkkToday(latestInc.at)).slice(5, 7))) : null;

  return (
    <Screen>
      <BackLink href="/admin/m/people">PEOPLE</BackLink>

      <div className="flex gap-3.5">
        <Photo src={fileUrl(photo?.fileId)} ratio="3/4" className="w-[120px] shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="display break-words text-[44px]">{p.nickname}</h1>
          <div className="mt-1 font-mono text-[12px] font-medium text-muted">
            {[`@${p.igHandle}`, p.type, p.followers ? followersShort(p.followers) : null].filter(Boolean).join(" · ")}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Badge tone={blacklisted ? "brand" : p.status === "active" || p.status === "confirmed" ? "okSoft" : "neutral"} size={10}>
              {p.status.toUpperCase()}
            </Badge>
            {p.lists.length > 0 && (
              <Badge tone="outline" size={10}>
                {p.lists.map((l) => (l === "ff" ? "F&F" : l.toUpperCase())).join(" · ")}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {blacklisted && (
        <div className="border-2 border-brand bg-white px-3.5 py-2.5 text-[13px]">
          <span className="font-semibold text-brand">Blacklisted</span>
          {p.blacklistedAt && <span className="text-muted"> · {fmtNight(bkkToday(p.blacklistedAt), "en", { year: true })}</span>}
          {p.blacklistReason && <div className="mt-0.5 text-body2">“{p.blacklistReason}”</div>}
        </div>
      )}

      <Stats
        size={26}
        items={[
          { l: "NIGHTS 90D", v: st?.nights ?? 0 },
          { l: "RATING", v: st?.rating ?? "—" },
          { l: "AVG MARGIN", v: st?.avgMargin ? baht(st.avgMargin) : "—" },
        ]}
      />

      <Facts
        items={[
          { l: "PIC", v: p.picName ?? "—" },
          { l: "Last night", v: last ? `${last.venue} · ${fmtNight(last.night)}` : "Never" },
          {
            l: "Next booking",
            v: future[0] ? `${future[0].venue} · ${fmtNight(future[0].night)}${future[0].status === "requested" ? " (requested)" : ""}` : "—",
          },
          {
            l: "Payee",
            v: missing.length ? `Missing ${missing.map((m) => MISSING[m] ?? m).join(", ")}` : "✓ Ready to pay",
            tone: missing.length ? "warn" : "ok",
          },
          {
            l: "Incidents",
            v: inc.length ? `${inc.length} · ${latestInc.kind}, ${incMonth}` : "None",
            tone: inc.length ? "warn" : undefined,
          },
        ]}
      />

      <PersonActions personId={p.id} nickname={p.nickname} blacklisted={blacklisted} futureCount={future.length} />
    </Screen>
  );
}
