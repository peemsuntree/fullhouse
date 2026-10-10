import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { bookings, contentPosts, incidents, people, settings, users, venues } from "@/db/schema";
import { withAuth } from "@/server/auth";
import { Badge, Label } from "@/components/ui";
import { BackLink, Screen } from "@/components/admin/mobile/ui";
import { DisputeDecide } from "@/components/admin/mobile/dispute-decide";
import { markLabel } from "@/components/admin/mobile/format";
import { baht, num } from "@/lib/money";
import { kolWht } from "@/lib/tax";
import { bkkToday, fmtNight, fmtTime } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata = { title: "Disputed booking" };

const ROLE: Record<string, string> = { front_of_house: "DOOR", manager: "MANAGER", owner: "OWNER" };

/** M3 · Decide a disputed booking. */
export default async function DisputePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ outcome?: string }> }) {
  const { id } = await params;
  const { outcome } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const d = await withAuth(async (tx) => {
    const picU = alias(users, "pic_u");
    const venueU = alias(users, "venue_u");
    const resolver = alias(users, "res_u");
    const [b] = await tx
      .select({
        id: bookings.id,
        status: bookings.status,
        night: bookings.night,
        pax: bookings.pax,
        personId: bookings.personId,
        nickname: people.nickname,
        venueName: venues.name,
        venuePrice: bookings.venuePrice,
        netPay: bookings.netPay,
        picMark: bookings.picMark,
        picMarkAt: bookings.picMarkAt,
        picName: picU.name,
        venueMark: bookings.venueMark,
        venueMarkAt: bookings.venueMarkAt,
        venueMarkerName: venueU.name,
        venueMarkerRole: venueU.venueRole,
        venueMarkerIsStaff: venueU.role,
        arrivalAt: bookings.arrivalAt,
        exitAt: bookings.exitAt,
        noEntryReason: bookings.noEntryReason,
        noEntryNote: bookings.noEntryNote,
        late: bookings.late,
        disputeReason: bookings.disputeReason,
        disputeResolvedAt: bookings.disputeResolvedAt,
        resolverName: resolver.name,
      })
      .from(bookings)
      .innerJoin(people, eq(people.id, bookings.personId))
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .leftJoin(picU, eq(picU.id, bookings.picMarkBy))
      .leftJoin(venueU, eq(venueU.id, bookings.venueMarkBy))
      .leftJoin(resolver, eq(resolver.id, bookings.disputeResolvedBy))
      .where(eq(bookings.id, id));
    if (!b) return null;
    const posts = await tx
      .select({ url: contentPosts.url, platform: contentPosts.platform, postedAt: contentPosts.postedAt })
      .from(contentPosts)
      .where(and(eq(contentPosts.bookingId, id), isNull(contentPosts.deletedAt)))
      .orderBy(desc(contentPosts.postedAt));
    const notes = await tx
      .select({ kind: incidents.kind, note: incidents.note, by: users.name, at: incidents.createdAt })
      .from(incidents)
      .leftJoin(users, eq(users.id, incidents.createdBy))
      .where(and(isNull(incidents.deletedAt), or(eq(incidents.bookingId, id), and(eq(incidents.personId, b.personId), eq(incidents.night, b.night)))))
      .orderBy(desc(incidents.createdAt));
    const [s] = await tx.select({ rate: settings.whtRate, threshold: settings.whtThreshold }).from(settings).where(eq(settings.id, 1));
    return { b, posts, notes, s };
  });
  if (!d) notFound();
  const { b, posts, notes, s } = d;

  const pay = b.netPay ? kolWht(b.netPay, { rate: num(s?.rate ?? "0.03"), threshold: num(s?.threshold ?? "0") }) : null;
  const ratePct = Math.round(num(s?.rate ?? "0.03") * 100);
  const copy = {
    attended:
      (num(b.venuePrice) > 0 ? `${b.venueName} is billed ${baht(b.venuePrice)}` : `${b.venueName} isn't billed (no venue price on this booking)`) +
      (pay && num(pay.gross) > 0
        ? ` · ${b.nickname} is paid ${baht(pay.net, { decimals: num(pay.net) % 1 !== 0 })} net (after ${ratePct}% WHT) in the morning pay run`
        : ` · no pay on this booking`) +
      " · venue and PIC get a LINE note.",
    no_show: `Not billed, not paid · counts as a no-show on ${b.nickname}'s record · venue and PIC get a LINE note.`,
  };
  const initial = outcome === "attended" || outcome === "no_show" ? outcome : null;
  const markTone = (m: string | null) => (m === "attended" ? "text-ok-ink" : m ? "text-brand" : "text-faint");
  const venueWho =
    b.venueMarkerIsStaff === "venue"
      ? `VENUE · ${(b.venueMarkerName ?? "").toUpperCase()}${b.venueMarkerRole ? ` (${ROLE[b.venueMarkerRole]})` : ""}`
      : `VENUE${b.venueMarkerName ? ` · ${b.venueMarkerName.toUpperCase()}` : ""}`;

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <BackLink href="/admin/m/inbox">INBOX</BackLink>
        <Badge tone={b.status === "disputed" ? "warnSoft" : b.status === "attended" ? "okSoft" : "brandSoft"} size={10}>
          {b.status === "disputed" ? "DISPUTED" : `DECIDED · ${markLabel(b.status)}`}
        </Badge>
      </div>

      <div>
        <h1 className="display text-[48px]">{b.nickname}</h1>
        <div className="mt-1 font-mono text-[12px] font-medium text-muted">
          {b.venueName} · {fmtNight(b.night)} · {baht(b.venuePrice)} / {baht(b.netPay)}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border border-line bg-line">
        <div className="bg-white p-3">
          <Label size={10}>PIC · {(b.picName ?? "—").toUpperCase()}</Label>
          <div className={cn("display mt-1 text-[24px]", markTone(b.picMark))}>{markLabel(b.picMark)}</div>
          <div className="mt-0.5 font-mono text-[11px] text-muted">
            {b.picMark ? `${fmtTime(b.picMarkAt ?? b.arrivalAt)} · pax ${b.pax}` : "not marked"}
          </div>
        </div>
        <div className="bg-white p-3">
          <Label size={10}>{venueWho}</Label>
          <div className={cn("display mt-1 text-[24px]", markTone(b.venueMark))}>{markLabel(b.venueMark)}</div>
          <div className="mt-0.5 font-mono text-[11px] text-muted">
            {b.venueMark ? `marked ${fmtTime(b.venueMarkAt)}` : "not marked"}
            {b.noEntryReason ? ` · ${b.noEntryReason}` : ""}
          </div>
        </div>
      </div>

      <div className="border border-line bg-white">
        <div className="border-b border-hair px-3.5 py-2.5">
          <Label size={10}>Evidence</Label>
        </div>
        {posts.map((p, i) => (
          <a key={i} href={p.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-2.5 text-[14px]">
            <span>
              <span className="font-semibold">Content posted</span>
              <span className="text-muted"> · {p.platform ?? "link"}</span>
            </span>
            <span className="font-mono text-[11px] font-semibold text-brand">{p.postedAt ? fmtTime(p.postedAt) : "—"} ↗</span>
          </a>
        ))}
        {notes.map((n, i) => (
          <div key={i} className="border-b border-hair px-3.5 py-2.5 text-[14px]">
            <span className="font-semibold">{n.by ? `${n.by}'s note` : "PIC note"}</span>
            <span className="text-muted"> · {n.kind}</span>
            <div className="mt-0.5 text-[13px] text-body2">{n.note}</div>
          </div>
        ))}
        {b.noEntryNote && (
          <div className="border-b border-hair px-3.5 py-2.5 text-[14px]">
            <span className="font-semibold">Door note</span>
            <div className="mt-0.5 text-[13px] text-body2">{b.noEntryNote}</div>
          </div>
        )}
        <div className="px-3.5 py-2.5 text-[14px]">
          {b.exitAt ? (
            <>
              <span className="font-semibold">Checked out</span>
              <span className="text-muted"> · {fmtTime(b.exitAt)}</span>
            </>
          ) : (
            <span className="text-muted">No check-out recorded</span>
          )}
          {b.late && <span className="text-warn-ink"> · arrived late</span>}
        </div>
      </div>

      {b.status === "disputed" ? (
        <DisputeDecide bookingId={b.id} initial={initial} copy={copy} />
      ) : (
        <div className="border border-line bg-white px-3.5 py-3 text-[14px]">
          <div className="font-semibold">
            Decided {markLabel(b.status).toLowerCase()}
            {b.resolverName ? ` by ${b.resolverName}` : ""}
            {b.disputeResolvedAt ? ` · ${fmtNight(bkkToday(b.disputeResolvedAt))} ${fmtTime(b.disputeResolvedAt)}` : ""}
          </div>
          {b.disputeReason && <div className="mt-1 text-[13px] text-body2">“{b.disputeReason}”</div>}
          <Link href="/admin/m/inbox" className="mt-3 flex h-12 items-center justify-center bg-ink text-[15px] font-semibold text-white">
            Back to inbox
          </Link>
        </div>
      )}
    </Screen>
  );
}
