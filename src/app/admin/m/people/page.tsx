import Link from "next/link";
import { and, asc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { bookings, people, personPhotos, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { Badge, Empty, Label, Photo } from "@/components/ui";
import { Screen } from "@/components/admin/mobile/ui";
import { followersShort } from "@/lib/money";
import { businessNight } from "@/lib/time";

export const metadata = { title: "People" };

/** M6 · People search. No query → who's booked tonight. */
export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: raw } = await searchParams;
  const q = (raw ?? "").trim().replace(/^@/, "").slice(0, 60);
  const tonight = businessNight();

  const rows = await withAuth(async (tx) => {
    const base = {
      id: people.id,
      nickname: people.nickname,
      igHandle: people.igHandle,
      type: people.type,
      followers: people.followers,
      status: people.status,
    };
    const list = q
      ? (
          await tx
            .select(base)
            .from(people)
            .where(
              and(
                isNull(people.deletedAt),
                isNull(people.mergedIntoId),
                or(ilike(people.nickname, `%${q.replace(/[%_\\]/g, "\\$&")}%`), ilike(people.igHandle, `%${q.toLowerCase().replace(/[%_\\]/g, "\\$&")}%`)),
              ),
            )
            .orderBy(asc(people.nickname))
            .limit(40)
        ).map((p) => ({ ...p, where: null as string | null }))
      : (
          await tx
            .select({ ...base, where: venues.name })
            .from(bookings)
            .innerJoin(people, eq(people.id, bookings.personId))
            .innerJoin(venues, eq(venues.id, bookings.venueId))
            .where(and(eq(bookings.night, tonight), inArray(bookings.status, ["requested", "confirmed", "attended", "disputed", "no_show", "no_entry"])))
            .orderBy(asc(venues.name), asc(people.nickname))
        ).map((p) => ({ ...p, where: p.where as string | null }));
    const ids = list.map((p) => p.id);
    const photos = ids.length
      ? await tx
          .select({ personId: personPhotos.personId, fileId: personPhotos.fileId, position: personPhotos.position })
          .from(personPhotos)
          .where(and(inArray(personPhotos.personId, ids), isNull(personPhotos.deletedAt)))
          .orderBy(asc(personPhotos.position))
      : [];
    return list.map((p) => ({ ...p, photo: fileUrl(photos.find((x) => x.personId === p.id)?.fileId) }));
  });

  return (
    <Screen>
      <h1 className="display mt-1 text-[48px]">People</h1>
      <form action="/admin/m/people" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Nickname or @handle"
          autoComplete="off"
          className="h-12 min-w-0 flex-1 border-[1.5px] border-ink bg-white px-3.5 text-[15px] outline-none placeholder:text-faint"
        />
        <button className="h-12 bg-ink px-4 text-[15px] font-semibold text-white">Search</button>
      </form>
      <Label>{q ? `${rows.length} result${rows.length === 1 ? "" : "s"} for “${q}”` : "Booked tonight"}</Label>
      {rows.length === 0 ? (
        <Empty title={q ? "Nobody found" : "Nobody booked tonight"}>{q ? "Try part of the nickname or IG handle." : "Search the roster above."}</Empty>
      ) : (
        <div className="border border-line bg-white">
          {rows.map((p) => (
            <Link key={p.id} href={`/admin/m/people/${p.id}`} className="flex items-center gap-3 border-b border-hair px-3 py-2.5 last:border-b-0">
              <Photo src={p.photo} ratio="3/4" className="w-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{p.nickname}</div>
                <div className="truncate font-mono text-[11px] text-muted">
                  {[`@${p.igHandle}`, p.type, p.followers ? followersShort(p.followers) : null, p.where].filter(Boolean).join(" · ")}
                </div>
              </div>
              {p.status === "blacklisted" ? (
                <Badge tone="brand" size={9}>
                  BLACKLISTED
                </Badge>
              ) : (
                <span className="text-[16px] text-faint">›</span>
              )}
            </Link>
          ))}
        </div>
      )}
    </Screen>
  );
}
