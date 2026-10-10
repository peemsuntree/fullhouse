import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { changeLog, contentPosts, groupGuests, incidents, users } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Facts, Label } from "@/components/ui";
import { BookingActions } from "@/components/admin/board/booking-actions";
import { STATUS_META, type BookingStatus } from "@/components/admin/board/status";
import { withAuth } from "@/server/auth";
import { isNightLocked, loadBooking } from "@/server/domain/bookings";
import { nightTimes } from "@/server/domain/nights";
import { RuleError } from "@/server/domain/errors";
import { bkkToday, fmtNight, fmtTime } from "@/lib/time";
import { baht, marginPct, sub } from "@/lib/money";
import { cn } from "@/lib/cn";

export const metadata = { title: "Booking" };

const MARK: Record<string, string> = { attended: "Attended", no_show: "No-show", no_entry: "No entry" };
const NOENTRY: Record<string, string> = { face: "Face / look", dress: "Dress code", drunk: "Drunk", id: "ID", other: "Other" };

function when(d: Date | null | undefined) {
  if (!d) return null;
  return `${fmtNight(bkkToday(d), "en", { dow: false })} ${fmtTime(d)}`;
}

function val(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}

export default async function BookingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const data = await withAuth(async (tx) => {
    let r;
    try {
      r = await loadBooking(tx, id);
    } catch (e) {
      if (e instanceof RuleError) return null;
      throw e;
    }
    const locked = await isNightLocked(tx, r.n, r.v);
    const log = await tx
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tableName, "bookings"), eq(changeLog.recordId, id)))
      .orderBy(desc(changeLog.at), desc(changeLog.id))
      .limit(80);
    const posts = await tx
      .select()
      .from(contentPosts)
      .where(and(eq(contentPosts.bookingId, id), isNull(contentPosts.deletedAt)));
    const guests = await tx.select().from(groupGuests).where(eq(groupGuests.bookingId, id)).orderBy(asc(groupGuests.position));
    const inc = await tx
      .select()
      .from(incidents)
      .where(and(eq(incidents.bookingId, id), isNull(incidents.deletedAt)));
    const b = r.b;
    const ids = [
      b.picUserId,
      b.requestedBy,
      b.confirmedBy,
      b.cancelledBy,
      b.arrivalBy,
      b.exitBy,
      b.picMarkBy,
      b.venueMarkBy,
      b.disputeResolvedBy,
      b.ratedBy,
      ...log.map((l) => l.byUserId),
    ].filter(Boolean) as string[];
    const us = ids.length
      ? await tx.select({ id: users.id, name: users.name, role: users.role }).from(users).where(inArray(users.id, [...new Set(ids)]))
      : [];
    return { ...r, locked, log, posts, guests, inc, names: new Map(us.map((u) => [u.id, u.name])) };
  });
  if (!data) notFound();

  const { b, v, n, p, locked, log, posts, guests, inc, names } = data;
  const nm = (x: string | null) => (x ? (names.get(x) ?? "—") : "—");
  const t = nightTimes(n, v);
  const st = STATUS_META[b.status as BookingStatus];
  const lists = p.lists as string[];
  const kind = lists.includes("ff") && !lists.includes("kol") && !lists.includes("main") ? "F&F" : "KOL";
  const pct = b.venuePrice ? marginPct(b.venuePrice, b.netPay) : null;

  return (
    <Page>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Label>
            <Link href={`/admin/bookings?week=${b.night}&cell=${v.id}_${b.night}`} className="hover:text-ink">
              BOOKINGS
            </Link>{" "}
            / {v.name.toUpperCase()} · {fmtNight(b.night, "en").toUpperCase()}
          </Label>
          <h1 className="display text-[44px] leading-[1.05] lg:text-[56px]">
            {p.nickname} <span className="text-faint">· {kind}</span>
          </h1>
          <div className="font-mono text-[12px] text-muted">
            @{p.igHandle} ·{" "}
            <Link href={`/admin/people/${p.id}`} className="text-brand">
              PROFILE →
            </Link>
          </div>
        </div>
        <div className="flex flex-col items-start gap-1 lg:items-end">
          <span className={cn("px-3 py-1.5 font-mono text-[13px] font-semibold", st?.badge)}>{st?.label ?? b.status}</span>
          <span className="font-mono text-[11px] text-muted">{locked ? "NIGHT LOCKED" : "NIGHT OPEN"}</span>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Facts
            items={[
              { l: "Venue", v: <Link href={`/admin/venues/${v.id}`} className="hover:text-brand">{v.name}</Link> },
              { l: "Night", v: `${fmtNight(b.night, "en", { year: true })} · ${t.checkIn}–${t.checkOut}` },
              { l: "Source", v: b.source === "shortlist" ? "Shortlist pick" : b.source === "application" ? "KOL applied" : "Added by staff" },
              { l: "Pax", v: String(b.pax) },
              { l: "Offer · fee tier", v: [b.offer?.replace("_", " "), b.feeTier].filter(Boolean).join(" · ") || "—" },
              { l: "Venue price", v: baht(b.venuePrice) },
              { l: "Net pay", v: baht(b.netPay) },
              { l: "Margin", v: b.venuePrice ? `${baht(sub(b.venuePrice, b.netPay))} · ${pct}%` : "—", tone: "ok" },
              { l: "PIC", v: nm(b.picUserId) },
            ]}
          />
          <Facts
            items={[
              { l: "Requested", v: b.requestedAt ? `${when(b.requestedAt)} · ${nm(b.requestedBy)}` : "—" },
              { l: "KOL accepted in app", v: when(b.kolAcceptedAt) ?? "—" },
              { l: "Confirmed", v: b.confirmedAt ? `${when(b.confirmedAt)} · ${nm(b.confirmedBy)}` : "—" },
              ...(b.cancelledAt ? [{ l: "Cancelled", v: `${when(b.cancelledAt)} · ${nm(b.cancelledBy)}`, tone: "brand" as const }] : []),
              ...(b.statusReason ? [{ l: "Reason", v: b.statusReason }] : []),
            ]}
          />
        </div>

        <div className="flex flex-col gap-4">
          <Facts
            items={[
              { l: "PIC mark", v: b.picMark ? `${MARK[b.picMark]} · ${when(b.picMarkAt)} · ${nm(b.picMarkBy)}` : "—" },
              { l: "Venue mark", v: b.venueMark ? `${MARK[b.venueMark]} · ${when(b.venueMarkAt)} · ${nm(b.venueMarkBy)}` : "—" },
              { l: "Arrived", v: b.arrivalAt ? `${fmtTime(b.arrivalAt)}${b.late ? " · LATE" : ""}` : "—", tone: b.late ? "warn" : undefined },
              { l: "Left", v: b.exitAt ? `${fmtTime(b.exitAt)}${b.leftEarly ? " · EARLY" : ""}` : "—", tone: b.leftEarly ? "warn" : undefined },
              ...(b.noEntryReason
                ? [{ l: "No entry", v: `${NOENTRY[b.noEntryReason]}${b.noEntryNote ? ` — ${b.noEntryNote}` : ""}`, tone: "brand" as const }]
                : []),
              ...(b.reportedForBlacklist ? [{ l: "Reported for blacklist", v: "Yes", tone: "brand" as const }] : []),
              ...(b.disputeResolvedAt
                ? [{ l: "Dispute decided", v: `${when(b.disputeResolvedAt)} · ${nm(b.disputeResolvedBy)} — ${b.disputeReason ?? ""}` }]
                : []),
            ]}
          />
          <Facts
            items={[
              { l: "Venue rating", v: b.venueRating ? `${"★".repeat(b.venueRating)}${"☆".repeat(5 - b.venueRating)}` : "—" },
              { l: "Comment", v: b.venueComment ?? "—" },
              {
                l: "Content",
                v: posts.length ? (
                  <span className="flex flex-col items-end">
                    {posts.map((c) => (
                      <a key={c.id} href={c.url} target="_blank" rel="noreferrer" className="text-brand">
                        {c.platform ?? "link"} ↗
                      </a>
                    ))}
                  </span>
                ) : (
                  "—"
                ),
              },
              { l: "Group guests", v: guests.length ? guests.map((g) => g.nickname ?? g.igHandle ?? "guest").join(", ") : "—" },
              ...inc.map((i) => ({ l: `Incident · ${i.kind}`, v: i.note, tone: "warn" as const })),
            ]}
          />
        </div>

        <div className="border-2 border-ink bg-white p-4">
          <div className="display mb-3 text-[22px]">FOUNDER ACTIONS</div>
          <BookingActions id={b.id} status={b.status} locked={locked} />
        </div>
      </div>

      <div className="border border-line bg-white">
        <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
          <span className="display text-[22px]">HISTORY</span>
          <span className="font-mono text-[11px] text-muted">CHANGE LOG · NEVER EDITED</span>
        </div>
        {!log.length && <div className="px-4 py-4 text-[13px] text-muted">No changes recorded.</div>}
        {log.map((l) => (
          <div key={l.id} className="grid grid-cols-[120px_110px_minmax(0,1fr)] gap-3 border-b border-hair px-4 py-2 text-[12px] last:border-b-0 lg:grid-cols-[140px_130px_160px_minmax(0,1fr)_minmax(0,1fr)]">
            <span className="font-mono">{when(l.at)}</span>
            <span className="truncate">{l.byUserId ? nm(l.byUserId) : "system"}</span>
            <span className="font-mono text-muted">{l.op === "update" ? l.field : l.op}</span>
            <span className="truncate font-mono max-lg:col-span-3">
              {l.op === "update" ? (
                <>
                  <span className="text-faint">{val(l.before)}</span> → <b>{val(l.after)}</b>
                </>
              ) : (
                <span className="text-muted">{l.op === "insert" ? "created" : "deleted"}</span>
              )}
            </span>
            <span className="truncate text-muted max-lg:col-span-3">{l.reason ?? ""}</span>
          </div>
        ))}
      </div>
    </Page>
  );
}
