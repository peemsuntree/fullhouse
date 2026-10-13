import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { changeLog, invites, users, venueContacts, venueSlotPatterns, venues } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui";
import { ContactsPanel, PatternEditor, StageSelect, VenueSectionForm, VenueUsersPanel, type FieldValue } from "@/components/admin/venues/venue-forms";
import { BILLING, SECTIONS, STAGES } from "@/components/admin/venues/fields";
import { withAuth } from "@/server/auth";
import { addDays, bkkToday, businessNight, fmtNight, fmtTime } from "@/lib/time";
import { baht } from "@/lib/money";
import { cn } from "@/lib/cn";

export const metadata = { title: "Venue" };

function val(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  return s.length > 50 ? s.slice(0, 47) + "…" : s;
}

export default async function VenueProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tonight = businessNight();

  const data = await withAuth(async (tx) => {
    const [v] = await tx.select().from(venues).where(and(eq(venues.id, id), isNull(venues.deletedAt)));
    if (!v) return null;
    const contacts = await tx
      .select()
      .from(venueContacts)
      .where(and(eq(venueContacts.venueId, id), isNull(venueContacts.deletedAt)))
      .orderBy(desc(venueContacts.isMain), asc(venueContacts.createdAt));
    const vusers = await tx
      .select({ id: users.id, name: users.name, email: users.email, venueRole: users.venueRole, status: users.status, lastSignInAt: users.lastSignInAt })
      .from(users)
      .where(and(eq(users.venueId, id), eq(users.role, "venue"), isNull(users.deletedAt)))
      .orderBy(asc(users.createdAt));
    const openInvites = await tx
      .select()
      .from(invites)
      .where(and(eq(invites.venueId, id), isNull(invites.acceptedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())))
      .orderBy(desc(invites.createdAt));
    const pics = await tx
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(and(isNull(users.deletedAt), or(eq(users.role, "pic"), and(eq(users.role, "founder"), eq(users.alsoPic, true)))))
      .orderBy(asc(users.name));
    const pattern = await tx.select().from(venueSlotPatterns).where(eq(venueSlotPatterns.venueId, id));
    const nights = await tx.execute<{ id: string; night: string; open_slots: number | null; closed: boolean; manual: boolean; status: string | null; used: number; items: number }>(sql`
      select n.id, n.night::text as night, n.open_slots, n.closed, n.manual, s.status::text as status,
        (select coalesce(sum(b.pax),0)::int from bookings b where b.venue_night_id = n.id and b.status in ('requested','confirmed','attended','disputed')) as used,
        (select count(*)::int from shortlist_items i where i.shortlist_id = s.id and i.removed_at is null) as items
      from venue_nights n left join shortlists s on s.venue_night_id = n.id
      where n.venue_id = ${id} and n.night between ${tonight} and ${addDays(tonight, 13)}
      order by n.night`);
    const contactIds = contacts.map((c) => c.id);
    const log = await tx
      .select()
      .from(changeLog)
      .where(
        or(
          and(eq(changeLog.tableName, "venues"), eq(changeLog.recordId, id)),
          contactIds.length ? and(eq(changeLog.tableName, "venue_contacts"), inArray(changeLog.recordId, contactIds)) : sql`false`,
        ),
      )
      .orderBy(desc(changeLog.at), desc(changeLog.id))
      .limit(60);
    const names = [...new Set(log.map((l) => l.byUserId).filter(Boolean) as string[])];
    const who = names.length ? await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, names)) : [];
    const [stats] = await tx.execute<{ attended: number; margin: string | null; rating: string | null }>(sql`
      select count(*) filter (where status = 'attended')::int as attended,
        sum(venue_price - net_pay) filter (where status = 'attended') as margin,
        round(avg(venue_rating)::numeric, 1)::text as rating
      from bookings where venue_id = ${id} and night >= ${addDays(tonight, -30)}`);
    return { v, contacts, vusers, openInvites, pics, pattern, nights, log, who: new Map(who.map((w) => [w.id, w.name])), stats };
  });
  if (!data) notFound();
  const { v, contacts, vusers, openInvites, pics, pattern, nights, log, who, stats } = data;

  const missing = [
    !(v.legalName || v.legalNameTh) && "legalName",
    !(v.legalName || v.legalNameTh) && "legalNameTh",
    !v.taxId && "taxId",
    !v.branch && "branch",
    !v.address && "address",
  ].filter(Boolean) as string[];
  const values = v as unknown as Record<string, FieldValue>;
  const picOptions = pics.map((p) => ({ value: p.id, label: `${p.name}${p.role === "founder" ? " (founder)" : ""}` }));
  const pic = pics.find((p) => p.id === v.picUserId)?.name;
  const stageLabel = STAGES.find((s) => s.value === v.stage)?.label ?? v.stage;

  return (
    <Page>
      <PageHeader
        kicker={
          <>
            <Link href="/admin/venues" className="hover:text-ink">
              VENUES
            </Link>{" "}
            / {[stageLabel, v.type, v.area, v.capacity ? `CAP ${v.capacity}` : null].filter(Boolean).join(" · ").toUpperCase()}
          </>
        }
        title={v.name.toUpperCase()}
        sub={
          <>
            <div className="leading-normal">
              {[v.legalName ?? v.legalNameTh, v.taxId && `Tax ID ${v.taxId}`, v.branch && (v.branch === "สำนักงานใหญ่" ? "HQ branch" : `Branch ${v.branch}`)].filter(Boolean).join(" · ") || "Legal details missing"}
              {v.address && <br />}
              {v.address}
            </div>
            {v.nextAction && (
              <div className="mt-1 text-ink">
                <b>Next:</b> {v.nextAction}
                {v.nextActionDate ? ` · ${fmtNight(v.nextActionDate, "en", { dow: false })}` : ""}
              </div>
            )}
          </>
        }
        right={
          <div className="flex flex-col items-start gap-1.5 lg:items-end">
            <span className="label text-[10px]">PIPELINE STAGE</span>
            <StageSelect venueId={v.id} stage={v.stage} />
            {missing.length ? <Badge tone="brandSoft">INVOICING: DETAILS MISSING</Badge> : <Badge tone="okSoft">✓ READY TO INVOICE</Badge>}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-5">
        {[
          ["PIC", pic ?? "—"],
          ["WEEKLY BUDGET", v.weeklyBudget ? baht(v.weeklyBudget) : "—"],
          ["TERMS", `${BILLING.find((b) => b.value === v.billingMode)?.label} · ${v.termsDays}d`],
          ["ATTENDED · 30D", String(stats?.attended ?? 0)],
          ["MARGIN · 30D", stats?.margin ? baht(stats.margin) : "—"],
        ].map(([l, x]) => (
          <div key={l} className="min-w-0 bg-white p-3">
            <div className="label text-[10px]">{l}</div>
            <div className="display mt-1 truncate text-[22px]">{x}</div>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5">
          <VenueSectionForm venueId={v.id} title="DETAILS" fields={SECTIONS.details} values={values} missing={missing} />
          <ContactsPanel venueId={v.id} contacts={contacts} />
        </div>
        <div className="flex flex-col gap-5">
          <VenueSectionForm venueId={v.id} title="TERMS" fields={SECTIONS.terms} values={values} />
          <VenueSectionForm venueId={v.id} title="OPERATIONS" fields={SECTIONS.operations} values={values} picOptions={picOptions} />
        </div>
        <div className="flex flex-col gap-5">
          <VenueUsersPanel
            venueId={v.id}
            venueName={v.name}
            users={vusers.map((u) => ({
              ...u,
              email: u.email ?? "",
              lastSignInAt: u.lastSignInAt ? u.lastSignInAt.toISOString() : null,
              inviteId: u.status === "invited" ? (openInvites.find((i) => i.email.toLowerCase() === (u.email ?? "").toLowerCase())?.id ?? null) : null,
            }))}
            invites={openInvites
              .filter((i) => !vusers.some((u) => (u.email ?? "").toLowerCase() === i.email.toLowerCase()))
              .map((i) => ({ id: i.id, email: i.email, name: i.name, venueRole: i.venueRole, expiresAt: fmtNight(bkkToday(i.expiresAt), "en", { dow: false }) }))}
          />
          <div className="border border-line bg-white">
            <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
              <span className="display text-[22px]">SLOTS</span>
              <span className="font-mono text-[10.5px] text-muted">WEEKLY PATTERN → NIGHTS</span>
            </div>
            <div className="p-4">
              <PatternEditor
                venueId={v.id}
                rows={pattern.map((p) => ({ dow: p.dow, slots: p.slots, checkIn: p.checkIn, checkOut: p.checkOut }))}
                defaultIn={v.defaultCheckIn.slice(0, 5)}
                defaultOut={v.defaultCheckOut.slice(0, 5)}
              />
            </div>
            <div className="border-t border-line">
              <div className="label px-4 pb-1 pt-3 text-[10px]">NEXT 14 NIGHTS</div>
              {!nights.length && <div className="px-4 pb-3 text-[13px] text-muted">No nights set.</div>}
              {nights.map((n) => {
                const st = n.closed || n.open_slots === 0 ? "Closed" : n.open_slots === null ? "No slots" : !n.status || (n.status === "draft" && !n.items) ? "No list" : n.status === "draft" ? "Draft" : n.status === "published" ? "Published" : "Confirmed";
                return (
                  <Link key={n.id} href={`/admin/shortlists/${n.id}`} className="grid grid-cols-[96px_60px_minmax(0,1fr)_auto] items-center gap-2 border-b border-hair px-4 py-2 text-[12px] last:border-b-0 hover:bg-brand-tint">
                    <span className={cn("font-mono font-semibold", n.night === tonight && "text-brand")}>{fmtNight(n.night, "en").toUpperCase()}</span>
                    <span className="font-mono">{n.closed ? "—" : n.open_slots === null ? "?" : `${n.used}/${n.open_slots}`}</span>
                    <span className={cn(st === "No slots" ? "text-warn-ink" : st === "Closed" ? "text-faint" : "")}>
                      {st}
                      {n.manual ? <span className="text-faint"> · by hand</span> : null}
                    </span>
                    <span className="font-mono text-[10.5px] text-brand">→</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="border border-line bg-white">
        <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
          <span className="display text-[22px]">HISTORY</span>
          <span className="font-mono text-[11px] text-muted">VENUE + CONTACTS · CHANGE LOG</span>
        </div>
        {!log.length && <div className="px-4 py-4 text-[13px] text-muted">No changes recorded.</div>}
        {log.map((l) => (
          <div key={l.id} className="grid grid-cols-[120px_110px_minmax(0,1fr)] gap-3 border-b border-hair px-4 py-2 text-[12px] last:border-b-0 lg:grid-cols-[140px_130px_190px_minmax(0,1fr)_minmax(0,1fr)]">
            <span className="font-mono">
              {fmtNight(bkkToday(l.at), "en", { dow: false })} {fmtTime(l.at)}
            </span>
            <span className="truncate">{l.byUserId ? (who.get(l.byUserId) ?? "—") : "system"}</span>
            <span className="truncate font-mono text-muted">
              {l.tableName === "venue_contacts" ? "contact · " : ""}
              {l.op === "update" ? l.field : l.op}
            </span>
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
