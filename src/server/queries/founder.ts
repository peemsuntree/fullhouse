import "server-only";
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import {
  bookings,
  changeLog,
  consents,
  files,
  incidents,
  joinApplications,
  payees,
  people,
  personPhotos,
  rates,
  settings,
  tiers,
  users,
  venueBlocks,
  venues,
} from "@/db/schema";
import type { Tx } from "@/db";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { globalAverage, priceFor } from "@/server/domain/pricing";
import { matchPerson } from "@/server/domain/people";
import { addDays, bkkParts, bkkToday, businessNight, diffDays, monthOf, weekOf } from "@/lib/time";
import { marginPct, num } from "@/lib/money";

/**
 * Founder admin reads (F1 dashboard, F2 roster, F3 profile, F15 blacklist,
 * F16 applications). Everything runs under withAuth as fh_founder (grants + RLS).
 * Photos are signed without a watermark — founders see the originals.
 */

type Row = Record<string, unknown>;
async function rows<T extends Row>(tx: Tx, q: SQL): Promise<T[]> {
  return [...(await tx.execute<T>(q))] as T[];
}

async function userNames(tx: Tx) {
  const us = await tx.select({ id: users.id, name: users.name }).from(users);
  return new Map(us.map((x) => [x.id, x.name]));
}

export async function picOptions(tx: Tx) {
  return tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(or(eq(users.role, "pic"), eq(users.alsoPic, true)), eq(users.status, "active"), isNull(users.deletedAt)))
    .orderBy(asc(users.name));
}

async function firstPhotos(tx: Tx, personIds: string[]) {
  if (!personIds.length) return new Map<string, string | null>();
  const ph = await tx
    .select({ personId: personPhotos.personId, fileId: personPhotos.fileId, position: personPhotos.position })
    .from(personPhotos)
    .where(and(inArray(personPhotos.personId, personIds), isNull(personPhotos.deletedAt)))
    .orderBy(asc(personPhotos.position));
  const m = new Map<string, string | null>();
  for (const p of ph) if (!m.has(p.personId)) m.set(p.personId, fileUrl(p.fileId));
  return m;
}

/* ═════════════════════════ F1 · Dashboard ═════════════════════════ */

export type NeedTone = "warn" | "brand" | "neutral" | "brandSolid";
export type Need = { kind: string; title: string; sub: string; tag: string; tone: NeedTone; href: string };

export async function dashboardData() {
  return withAuth(async (tx) => {
    const [st] = await tx.select().from(settings).limit(1);
    const now = new Date();
    const night = businessNight(now, st?.nightCutoffHour ?? 6);
    const today = bkkToday(now);
    const wk = weekOf(night);
    const mo = monthOf(today);
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const yearEnd = `${today.slice(0, 4)}-12-31`;
    const lowPct = num(st?.lowMarginPct ?? "25");
    const lockHour = st?.nightLockHour ?? 4;

    /* tonight across venues (slots count pax: every person counts) */
    const tonight = await rows<{
      venue_id: string;
      name: string;
      pic: string | null;
      open_slots: number | null;
      check_in: string;
      booked: number;
      ff: number;
      arrived: number;
      requested: number;
      disputed: number;
      late: number;
      no_show: number;
      margin: string;
      dispute_id: string | null;
    }>(
      tx,
      sql`select v.id as venue_id, v.name, u.name as pic, n.open_slots,
          coalesce(n.check_in, v.default_check_in)::text as check_in,
          coalesce(sum(b.pax) filter (where b.status in ('requested','confirmed','attended','disputed')), 0)::int as booked,
          coalesce(sum(b.pax) filter (where b.status in ('requested','confirmed','attended','disputed') and 'ff' = any(p.lists)), 0)::int as ff,
          coalesce(sum(b.pax) filter (where b.status = 'attended'), 0)::int as arrived,
          count(b.id) filter (where b.status = 'requested')::int as requested,
          count(b.id) filter (where b.status = 'disputed')::int as disputed,
          count(b.id) filter (where b.late and b.status in ('attended','disputed'))::int as late,
          count(b.id) filter (where b.status = 'no_show')::int as no_show,
          coalesce(sum(coalesce(b.venue_price,0) - coalesce(b.net_pay,0)) filter (where b.status in ('confirmed','attended')), 0)::text as margin,
          (array_agg(b.id::text) filter (where b.status = 'disputed'))[1] as dispute_id
        from venue_nights n
        join venues v on v.id = n.venue_id
        left join users u on u.id = v.pic_user_id
        left join bookings b on b.venue_night_id = n.id
        left join people p on p.id = b.person_id
        where n.night = ${night} and v.deleted_at is null
          and (coalesce(n.open_slots, 0) > 0 or exists (select 1 from bookings x where x.venue_night_id = n.id))
        group by v.id, v.name, u.name, n.open_slots, n.check_in, v.default_check_in
        order by v.name`,
    );

    /* margin by venue this week (attended only, Mon–Sun) */
    const weekMargin = await rows<{ venue_id: string; name: string; margin: string; attended: number }>(
      tx,
      sql`select v.id as venue_id, v.name,
          coalesce(sum(coalesce(b.venue_price,0) - coalesce(b.net_pay,0)), 0)::text as margin,
          count(*)::int as attended
        from bookings b join venues v on v.id = b.venue_id
        where b.status = 'attended' and b.night between ${wk.start} and ${wk.end}
        group by v.id, v.name order by sum(coalesce(b.venue_price,0) - coalesce(b.net_pay,0)) desc`,
    );

    /* cash this month: receipts (after venue WHT) − KOL payments − expenses */
    const [cash] = await rows<{ receipts: string; payments: string; expenses: string }>(
      tx,
      sql`select
        (select coalesce(sum(amount),0)::text from receipts where voided_at is null and date between ${mo.start} and ${mo.end}) as receipts,
        (select coalesce(sum(amount),0)::text from payments where paid_at between ${mo.start} and ${mo.end}) as payments,
        (select coalesce(sum(amount),0)::text from expenses where deleted_at is null and date_paid between ${mo.start} and ${mo.end}) as expenses`,
    );
    const cashNet = num(cash?.receipts) - num(cash?.payments) - num(cash?.expenses);

    /* overdue invoices */
    const overdue = await rows<{ id: string; number: string | null; venue: string; due_date: string; total: string; outstanding: string }>(
      tx,
      sql`select i.id, i.number, v.name as venue, i.due_date::text, i.total::text,
          (i.total - coalesce((select sum(r.amount + r.wht_deducted) from receipts r where r.invoice_id = i.id and r.voided_at is null), 0))::text as outstanding
        from invoices i join venues v on v.id = i.venue_id
        where i.status in ('issued','part_paid') and i.due_date < ${today}
        order by i.due_date`,
    );

    /* payouts */
    const payoutRows = await rows<{ id: string; status: string; net: string; nickname: string; block_reason: string | null; pay_by: string }>(
      tx,
      sql`select po.id, po.status::text, po.net::text, p.nickname, po.block_reason, po.pay_by::text
        from payouts po join people p on p.id = po.person_id
        where po.status in ('due','blocked') order by po.pay_by`,
    );
    const due = payoutRows.filter((r) => r.status === "due");
    const blocked = payoutRows.filter((r) => r.status === "blocked");

    /* VAT threshold: gross receipts this year (cash + venue WHT) */
    const [vat] = await rows<{ gross: string }>(
      tx,
      sql`select coalesce(sum(amount + wht_deducted), 0)::text as gross from receipts
        where voided_at is null and date between ${yearStart} and ${yearEnd}`,
    );
    const gross = num(vat?.gross);
    const threshold = num(st?.vatThreshold ?? "1800000");
    let crossLabel: string | null = null;
    if (gross > 0 && gross < threshold) {
      const dayOfYear = diffDays(today, yearStart) + 1;
      const pace = gross / dayOfYear;
      const at = addDays(today, Math.ceil((threshold - gross) / pace));
      const [y, m] = at.split("-").map(Number);
      crossLabel = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
    }

    /* ─── needs you ─── */
    const needs: Need[] = [];
    const disputes = await rows<{ id: string; nickname: string; venue: string; night: string; pic_mark: string | null; venue_mark: string | null; pic_at: string | null; venue_at: string | null }>(
      tx,
      sql`select b.id, p.nickname, v.name as venue, b.night::text,
          b.pic_mark::text, b.venue_mark::text,
          to_char(b.pic_mark_at at time zone 'Asia/Bangkok', 'HH24:MI') as pic_at,
          to_char(b.venue_mark_at at time zone 'Asia/Bangkok', 'HH24:MI') as venue_at
        from bookings b join people p on p.id = b.person_id join venues v on v.id = b.venue_id
        where b.status = 'disputed' order by b.night desc`,
    );
    const markLabel = (m: string | null) => (m === "attended" ? "Attended" : m === "no_show" ? "No-show" : m === "no_entry" ? "No entry" : "—");
    for (const d of disputes)
      needs.push({
        kind: "dispute",
        title: `Disputed booking · ${d.nickname} @ ${d.venue}`,
        sub: `PIC: ${markLabel(d.pic_mark)}${d.pic_at ? ` ${d.pic_at}` : ""} · venue: ${markLabel(d.venue_mark)}${d.night !== night ? ` · ${d.night}` : ""}`,
        tag: "DECIDE",
        tone: "warn",
        href: `/admin/m/disputes/${d.id}`,
      });

    const apps = await tx
      .select({ id: joinApplications.id, nickname: joinApplications.nickname, igHandle: joinApplications.igHandle, type: joinApplications.type, subtype: joinApplications.subtype, followers: joinApplications.followers, status: joinApplications.status, matchFlags: joinApplications.matchFlags })
      .from(joinApplications)
      .where(inArray(joinApplications.status, ["pending", "held"]))
      .orderBy(asc(joinApplications.createdAt));
    const blIds = [...new Set(apps.flatMap((a) => (a.matchFlags as MatchFlags)?.blacklistPersonIds ?? []))];
    const blNames = blIds.length ? new Map((await tx.select({ id: people.id, nickname: people.nickname }).from(people).where(inArray(people.id, blIds))).map((x) => [x.id, x.nickname])) : new Map<string, string>();
    for (const a of apps) {
      const f = (a.matchFlags ?? {}) as MatchFlags;
      if (a.status === "held") {
        const who = (f.blacklistPersonIds ?? []).map((id) => blNames.get(id) ?? "?").join(", ");
        needs.push({
          kind: "held",
          title: `Held sign-up · ${a.nickname} matches blacklisted ${who || "person"}`,
          sub: f.matchedOn?.length ? `Same ${f.matchedOn.join(" and ")}` : "Possible blacklist match",
          tag: "HELD",
          tone: "brandSolid",
          href: `/admin/applications?tab=held&id=${a.id}`,
        });
      } else {
        needs.push({
          kind: "application",
          title: `Application · ${a.nickname} · @${a.igHandle}`,
          sub: [a.type, a.subtype].filter(Boolean).join(" · ") + (f.duplicatePersonIds?.length ? " · possible duplicate" : ""),
          tag: "REVIEW",
          tone: "brand",
          href: `/admin/applications?id=${a.id}`,
        });
      }
    }

    const low = await rows<{ id: string; nickname: string; venue: string; night: string; venue_night_id: string; venue_price: string; net_pay: string | null; pic: string | null }>(
      tx,
      sql`select i.id, p.nickname, v.name as venue, n.night::text, n.id as venue_night_id,
          i.venue_price::text, i.net_pay::text, u.name as pic
        from shortlist_items i
        join shortlists s on s.id = i.shortlist_id
        join venue_nights n on n.id = s.venue_night_id
        join venues v on v.id = n.venue_id
        join people p on p.id = i.person_id
        left join users u on u.id = v.pic_user_id
        where s.status = 'draft' and n.night >= ${night} and i.removed_at is null
          and coalesce(i.venue_price, 0) > 0
          and (i.venue_price - coalesce(i.net_pay, 0)) * 100 < ${lowPct} * i.venue_price
        order by n.night, v.name limit 20`,
    );
    for (const l of low)
      needs.push({
        kind: "low_margin",
        title: `Low margin · ${l.pic ?? "—"} → ${l.venue} · ${l.nickname}`,
        sub: `${l.night} · venue ฿${num(l.venue_price).toLocaleString("en-US")} / net ฿${num(l.net_pay).toLocaleString("en-US")} · margin ${marginPct(l.venue_price, l.net_pay)}% · draft`,
        tag: "LOW MARGIN",
        tone: "warn",
        href: `/admin/shortlists/${l.venue_night_id}`,
      });

    if (blocked.length)
      needs.push({
        kind: "payout_blocked",
        title: `${blocked.length} payout${blocked.length > 1 ? "s" : ""} blocked`,
        sub: blocked
          .slice(0, 3)
          .map((b) => `${b.nickname}: ${b.block_reason ?? "details missing"}`)
          .join(" · "),
        tag: "PAY RUN",
        tone: "neutral",
        href: "/admin/money/payrun",
      });

    const noSlots = await rows<{ venue_id: string; name: string; night: string }>(
      tx,
      sql`select v.id as venue_id, v.name, d::date::text as night
        from venues v
        cross join generate_series(${night}::date + 1, ${night}::date + 7, interval '1 day') d
        left join venue_slot_patterns sp on sp.venue_id = v.id and sp.dow = extract(dow from d)::int
        left join venue_nights n on n.venue_id = v.id and n.night = d::date
        where v.deleted_at is null and v.stage in ('active','trial')
          and (coalesce(sp.slots, 0) > 0 or extract(dow from d)::smallint = any(v.open_nights))
          and (n.id is null or (n.open_slots is null and not n.closed))
        order by d, v.name`,
    );
    const byNight = new Map<string, { venue_id: string; name: string }[]>();
    for (const r of noSlots) byNight.set(r.night, [...(byNight.get(r.night) ?? []), r]);
    for (const [n, vs] of byNight)
      needs.push({
        kind: "slots",
        title: `${n} · ${vs.length} venue${vs.length > 1 ? "s have" : " has"} no slots set`,
        sub: vs.map((v) => v.name).join(", "),
        tag: "SLOTS",
        tone: "neutral",
        href: vs.length === 1 ? `/admin/venues/${vs[0].venue_id}` : "/admin/venues",
      });

    for (const o of overdue)
      needs.push({
        kind: "overdue",
        title: `${o.number ?? "Invoice"} · ${o.venue} · ฿${num(o.outstanding).toLocaleString("en-US")}`,
        sub: `Due ${o.due_date} · ${diffDays(today, o.due_date)} days overdue`,
        tag: "OVERDUE",
        tone: "brand",
        href: "/admin/money/billing?tab=payments",
      });

    const totals = tonight.reduce(
      (s, t) => ({ slots: s.slots + (t.open_slots ?? 0), booked: s.booked + t.booked, arrived: s.arrived + t.arrived }),
      { slots: 0, booked: 0, arrived: 0 },
    );
    const p = bkkParts(now);
    return {
      night,
      today,
      nowLabel: `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`,
      lockHour,
      week: wk,
      month: mo,
      tonight,
      totals,
      weekMargin,
      weekMarginTotal: weekMargin.reduce((s, w) => s + num(w.margin), 0),
      cash: { receipts: num(cash?.receipts), payments: num(cash?.payments), expenses: num(cash?.expenses), net: cashNet },
      overdue,
      overdueTotal: overdue.reduce((s, o) => s + num(o.outstanding), 0),
      due,
      dueTotal: due.reduce((s, d) => s + num(d.net), 0),
      blocked,
      vat: { gross, threshold, warn: 1_500_000, crossLabel },
      needs,
    };
  });
}

/* ═════════════════════════ F2 · Roster ═════════════════════════ */

export type RosterFilters = {
  q?: string;
  list?: string;
  type?: string;
  status?: string;
  rest?: number;
  pic?: string;
  payee?: string;
  page?: number;
};

export const ROSTER_PAGE = 50;

export type RosterRow = {
  id: string;
  nickname: string;
  ig_handle: string;
  lists: string[];
  type: string | null;
  subtype: string | null;
  followers: number | null;
  status: string;
  default_offer: string;
  default_fee_tier: string;
  pic: string | null;
  pic_user_id: string | null;
  last_night: string | null;
  missing: string[] | null;
  photo?: string | null;
};

export async function rosterData(f: RosterFilters) {
  return withAuth(async (tx) => {
    const night = businessNight();
    const conds: SQL[] = [sql`p.deleted_at is null`, sql`p.merged_into_id is null`];
    const q = f.q?.trim();
    if (q) {
      const like = `%${q.replace(/^@/, "").toLowerCase()}%`;
      const digits = q.replace(/\D/g, "");
      conds.push(
        digits.length >= 3
          ? sql`(lower(p.nickname) like ${like} or p.ig_handle like ${like} or regexp_replace(coalesce(p.phone,''), '\\D', '', 'g') like ${"%" + digits + "%"})`
          : sql`(lower(p.nickname) like ${like} or p.ig_handle like ${like})`,
      );
    }
    if (f.list && ["main", "kol", "ff", "reserve"].includes(f.list)) conds.push(sql`${f.list}::person_list = any(p.lists)`);
    if (f.type) conds.push(sql`p.type = ${f.type}`);
    if (f.status) conds.push(sql`p.status::text = ${f.status}`);
    if (f.rest && f.rest > 0) conds.push(sql`(l.last_night is null or l.last_night <= ${addDays(night, -f.rest)}::date)`);
    if (f.pic === "none") conds.push(sql`p.pic_user_id is null`);
    else if (f.pic) conds.push(sql`p.pic_user_id = ${f.pic}::uuid`);
    if (f.payee === "ready") conds.push(sql`cardinality(pr.missing) = 0`);
    if (f.payee === "missing") conds.push(sql`cardinality(pr.missing) > 0`);
    if (f.payee === "review") conds.push(sql`'needs_review' = any(pr.missing)`);
    const page = Math.max(1, f.page ?? 1);

    const list = await rows<RosterRow & { total: number }>(
      tx,
      sql`with l as (
          select person_id, max(night) as last_night from bookings where status = 'attended' group by person_id
        )
        select p.id, p.nickname, p.ig_handle, p.lists::text[] as lists, p.type, p.subtype, p.followers,
          p.status::text as status, p.default_offer::text as default_offer, p.default_fee_tier::text as default_fee_tier,
          u.name as pic, p.pic_user_id, l.last_night::text as last_night, pr.missing,
          count(*) over ()::int as total
        from people p
        left join users u on u.id = p.pic_user_id
        left join l on l.person_id = p.id
        left join payee_readiness pr on pr.person_id = p.id
        where ${sql.join(conds, sql` and `)}
        order by (p.status = 'blacklisted'), lower(p.nickname)
        limit ${ROSTER_PAGE} offset ${(page - 1) * ROSTER_PAGE}`,
    );
    const photos = await firstPhotos(tx, list.map((r) => r.id));
    const [counts] = await rows<{ total_all: number; main: number; kol: number; ff: number; reserve: number }>(
      tx,
      sql`select count(*)::int as total_all,
          count(*) filter (where 'main' = any(lists))::int as main,
          count(*) filter (where 'kol' = any(lists))::int as kol,
          count(*) filter (where 'ff' = any(lists))::int as ff,
          count(*) filter (where 'reserve' = any(lists))::int as reserve
        from people where deleted_at is null and merged_into_id is null`,
    );
    const types = (await rows<{ type: string }>(tx, sql`select distinct type from people where type is not null and deleted_at is null order by 1`)).map((r) => r.type);
    const pics = await picOptions(tx);
    const signups = await tx
      .select({ id: joinApplications.id, nickname: joinApplications.nickname, igHandle: joinApplications.igHandle, status: joinApplications.status, matchFlags: joinApplications.matchFlags, createdAt: joinApplications.createdAt })
      .from(joinApplications)
      .where(inArray(joinApplications.status, ["pending", "held"]))
      .orderBy(desc(joinApplications.createdAt));
    const dups = await duplicatePairs(tx);
    return {
      night,
      rows: list.map((r) => ({ ...r, photo: photos.get(r.id) ?? null })),
      total: list[0]?.total ?? 0,
      page,
      counts: counts ?? { total_all: 0, main: 0, kol: 0, ff: 0, reserve: 0 },
      types,
      pics,
      signups,
      dups,
    };
  });
}

export type DupPair = { a: { id: string; nickname: string; ig_handle: string }; b: { id: string; nickname: string; ig_handle: string }; why: string };

/** Likely duplicates: same phone, same email, or the same handle once dots/underscores are ignored. */
async function duplicatePairs(tx: Tx): Promise<DupPair[]> {
  const r = await rows<{ a_id: string; a_nick: string; a_h: string; b_id: string; b_nick: string; b_h: string; same_phone: boolean; same_email: boolean; same_handle: boolean }>(
    tx,
    sql`with p as (
        select id, nickname, ig_handle, nullif(regexp_replace(coalesce(phone,''), '\\D', '', 'g'), '') as ph,
          lower(nullif(email, '')) as em, regexp_replace(ig_handle, '[._]', '', 'g') as hk
        from people where deleted_at is null and merged_into_id is null
      )
      select a.id as a_id, a.nickname as a_nick, a.ig_handle as a_h, b.id as b_id, b.nickname as b_nick, b.ig_handle as b_h,
        (a.ph is not null and length(a.ph) >= 9 and a.ph = b.ph) as same_phone,
        (a.em is not null and a.em = b.em) as same_email,
        (a.hk = b.hk) as same_handle
      from p a join p b on a.id < b.id
      where (a.ph is not null and length(a.ph) >= 9 and a.ph = b.ph) or (a.em is not null and a.em = b.em) or a.hk = b.hk
      limit 50`,
  );
  return r.map((x) => ({
    a: { id: x.a_id, nickname: x.a_nick, ig_handle: x.a_h },
    b: { id: x.b_id, nickname: x.b_nick, ig_handle: x.b_h },
    why: [x.same_phone && "same phone", x.same_email && "same email", x.same_handle && "similar handle"].filter(Boolean).join(" · "),
  }));
}

/* ═════════════════════════ F3 · Person profile ═════════════════════════ */

export async function personProfile(id: string, opts: { history?: boolean } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withAuth(async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, id));
    if (!p) return null;
    const names = await userNames(tx);
    const today = bkkToday();
    const night = businessNight();

    const photos = (
      await tx
        .select({ id: personPhotos.id, fileId: personPhotos.fileId })
        .from(personPhotos)
        .where(and(eq(personPhotos.personId, id), isNull(personPhotos.deletedAt)))
        .orderBy(asc(personPhotos.position))
    ).map((ph) => ({ id: ph.id, url: fileUrl(ph.fileId) }));

    const [ready] = await rows<{ missing: string[] | null; payee_type: string | null; bank: string | null; account_last4: string | null; prompt_pay_last4: string | null }>(
      tx,
      sql`select missing, payee_type::text, bank, account_last4, prompt_pay_last4 from payee_readiness where person_id = ${id}`,
    );
    const [payee] = await tx
      .select({
        payeeType: payees.payeeType,
        bank: payees.bank,
        accountLast4: payees.accountLast4,
        promptPayLast4: payees.promptPayLast4,
        hasLegalName: sql<boolean>`${payees.legalNameEnc} is not null`,
        hasTaxId: sql<boolean>`${payees.taxIdEnc} is not null`,
        hasAddress: sql<boolean>`${payees.addressEnc} is not null`,
        hasAccount: sql<boolean>`${payees.accountNoEnc} is not null or ${payees.promptPayEnc} is not null`,
        hasIdCopy: sql<boolean>`${payees.idCopyFileId} is not null`,
        hasBankBook: sql<boolean>`${payees.bankBookFileId} is not null`,
        needsReview: payees.needsReview,
        reviewedBy: payees.reviewedBy,
        reviewedAt: payees.reviewedAt,
        updatedAt: payees.updatedAt,
      })
      .from(payees)
      .where(eq(payees.personId, id));

    const cons = await tx.select().from(consents).where(eq(consents.personId, id)).orderBy(desc(consents.acceptedAt));

    const bks = await tx
      .select({
        id: bookings.id,
        night: bookings.night,
        venueId: bookings.venueId,
        venue: venues.name,
        status: bookings.status,
        statusReason: bookings.statusReason,
        pax: bookings.pax,
        venuePrice: bookings.venuePrice,
        netPay: bookings.netPay,
        late: bookings.late,
        leftEarly: bookings.leftEarly,
        rating: bookings.venueRating,
        comment: bookings.venueComment,
        source: bookings.source,
      })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(eq(bookings.personId, id))
      .orderBy(desc(bookings.night));

    /* rotation: attended counts by venue × month, last 4 months */
    const months: { key: string; label: string }[] = [];
    {
      const [y, m] = today.split("-").map(Number);
      for (let i = 3; i >= 0; i--) {
        const d = new Date(Date.UTC(y, m - 1 - i, 1));
        months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString("en-US", { month: "short", timeZone: "UTC" }).toUpperCase() });
      }
    }
    const rot = new Map<string, Map<string, number>>();
    for (const b of bks) {
      if (b.status !== "attended") continue;
      const k = b.night.slice(0, 7);
      if (!months.some((m) => m.key === k)) continue;
      const v = rot.get(b.venue) ?? new Map<string, number>();
      v.set(k, (v.get(k) ?? 0) + 1);
      rot.set(b.venue, v);
    }
    const rotation = [...rot.entries()]
      .map(([venue, m]) => ({ venue, counts: months.map((mo) => m.get(mo.key) ?? 0) }))
      .sort((a, b) => b.counts.reduce((s, x) => s + x, 0) - a.counts.reduce((s, x) => s + x, 0));

    const ratings = bks.filter((b) => b.rating !== null);
    const avgRating = ratings.length ? ratings.reduce((s, b) => s + (b.rating ?? 0), 0) / ratings.length : null;

    const inc = await tx
      .select({ id: incidents.id, kind: incidents.kind, note: incidents.note, night: incidents.night, venue: venues.name, createdBy: incidents.createdBy, createdAt: incidents.createdAt })
      .from(incidents)
      .leftJoin(venues, eq(venues.id, incidents.venueId))
      .where(and(eq(incidents.personId, id), isNull(incidents.deletedAt)))
      .orderBy(desc(incidents.createdAt));

    const blocks = await tx
      .select({ id: venueBlocks.id, venue: venues.name, source: venueBlocks.source, note: venueBlocks.note, createdBy: venueBlocks.createdBy, createdAt: venueBlocks.createdAt, liftedAt: venueBlocks.liftedAt, liftedBy: venueBlocks.liftedBy, liftReason: venueBlocks.liftReason })
      .from(venueBlocks)
      .innerJoin(venues, eq(venues.id, venueBlocks.venueId))
      .where(eq(venueBlocks.personId, id))
      .orderBy(desc(venueBlocks.createdAt));

    /* rates: every active/trial venue + any venue with a rate for this person */
    const rateVenues = await rows<{ id: string; name: string }>(
      tx,
      sql`select id, name from venues where deleted_at is null and (stage in ('active','trial') or id in (select venue_id from rates where person_id = ${id})) order by name`,
    );
    const rateRows = [];
    for (const v of rateVenues) {
      const pr = await priceFor(tx, id, v.id, night);
      const [last] = await tx
        .select({ effectiveFrom: rates.effectiveFrom })
        .from(rates)
        .where(and(eq(rates.personId, id), eq(rates.venueId, v.id)))
        .orderBy(desc(rates.effectiveFrom))
        .limit(1);
      const nights = bks.filter((b) => b.venueId === v.id && b.status === "attended").length;
      rateRows.push({ venueId: v.id, venue: v.name, ...pr, since: pr.source === "rate" ? (last?.effectiveFrom ?? null) : null, nights });
    }
    const [tier] = await tx
      .select({ venuePrice: tiers.venuePrice, netPay: tiers.netPay })
      .from(tiers)
      .where(and(eq(tiers.offer, p.defaultOffer), eq(tiers.feeTier, p.defaultFeeTier)));
    const avg = await globalAverage(tx, id, today);

    const [app] = await tx
      .select({ id: joinApplications.id, status: joinApplications.status, createdAt: joinApplications.createdAt })
      .from(joinApplications)
      .where(eq(joinApplications.personId, id))
      .orderBy(desc(joinApplications.createdAt))
      .limit(1);

    let history: { id: number; table: string; op: string; field: string | null; before: unknown; after: unknown; by: string | null; reason: string | null; at: Date; recordId: string }[] = [];
    if (opts.history) {
      const bookingIds = bks.map((b) => b.id);
      const blockIds = blocks.map((b) => b.id);
      const h = await tx
        .select()
        .from(changeLog)
        .where(
          or(
            and(inArray(changeLog.tableName, ["people", "payees"]), eq(changeLog.recordId, id)),
            bookingIds.length ? and(eq(changeLog.tableName, "bookings"), inArray(changeLog.recordId, bookingIds)) : undefined,
            blockIds.length ? and(eq(changeLog.tableName, "venue_blocks"), inArray(changeLog.recordId, blockIds)) : undefined,
          ),
        )
        .orderBy(desc(changeLog.at), desc(changeLog.id))
        .limit(300);
      history = h.map((x) => ({
        id: x.id,
        table: x.tableName,
        op: x.op,
        field: x.field,
        before: typeof x.before === "string" ? (names.get(x.before) ?? x.before) : x.before,
        after: typeof x.after === "string" ? (names.get(x.after) ?? x.after) : x.after,
        by: x.byUserId ? (names.get(x.byUserId) ?? "—") : "system",
        reason: x.reason,
        at: x.at,
        recordId: x.recordId,
      }));
    }

    const accessViews = await rows<{ kind: string; at: string; who: string | null }>(
      tx,
      sql`select a.kind, to_char(a.at at time zone 'Asia/Bangkok', 'DD Mon YYYY HH24:MI') as at, u.name as who
        from access_log a left join users u on u.id = a.user_id
        where a.person_id = ${id} and a.kind in ('view_payee','view_id_copy','view_bank_book')
        order by a.at desc limit 10`,
    );

    const lastAttended = bks.find((b) => b.status === "attended")?.night ?? null;
    return {
      person: p,
      picName: p.picUserId ? (names.get(p.picUserId) ?? null) : null,
      blacklistedByName: p.blacklistedBy ? (names.get(p.blacklistedBy) ?? null) : null,
      photos,
      readiness: ready ?? null,
      payee: payee ? { ...payee, reviewedByName: payee.reviewedBy ? (names.get(payee.reviewedBy) ?? null) : null } : null,
      consents: cons,
      bookings: bks,
      upcoming: bks.filter((b) => b.night >= night && ["requested", "confirmed"].includes(b.status)).length,
      months,
      rotation,
      ratings,
      avgRating,
      incidents: inc.map((i) => ({ ...i, by: i.createdBy ? (names.get(i.createdBy) ?? null) : null })),
      blocks: blocks.map((b) => ({ ...b, by: b.createdBy ? (names.get(b.createdBy) ?? null) : null, liftedByName: b.liftedBy ? (names.get(b.liftedBy) ?? null) : null })),
      rates: rateRows,
      tier: tier ?? null,
      avg,
      app: app ?? null,
      history,
      accessViews,
      lastAttended,
      pics: await picOptions(tx),
      today: bkkToday(),
      lowPct: num((await tx.select({ v: settings.lowMarginPct }).from(settings).limit(1))[0]?.v ?? "25"),
      types: (await rows<{ type: string }>(tx, sql`select distinct type from people where type is not null and deleted_at is null order by 1`)).map((r) => r.type),
    };
  });
}

export type Profile = NonNullable<Awaited<ReturnType<typeof personProfile>>>;

/* ═════════════════════════ F16 · Applications ═════════════════════════ */

export type MatchFlags = { duplicatePersonIds?: string[]; blacklistPersonIds?: string[]; matchedOn?: string[] };
export const JOIN_TABS = ["pending", "held", "waitlisted", "declined", "approved"] as const;
export type JoinTab = (typeof JOIN_TABS)[number];

export async function applicationsData(tab: JoinTab, selectedId?: string | null) {
  return withAuth(async (tx) => {
    const counts = Object.fromEntries(JOIN_TABS.map((t) => [t, 0])) as Record<JoinTab, number>;
    for (const r of await rows<{ status: JoinTab; n: number }>(tx, sql`select status::text, count(*)::int as n from join_applications group by 1`)) counts[r.status] = r.n;

    const list = await tx
      .select({
        id: joinApplications.id,
        nickname: joinApplications.nickname,
        igHandle: joinApplications.igHandle,
        type: joinApplications.type,
        subtype: joinApplications.subtype,
        followers: joinApplications.followers,
        status: joinApplications.status,
        matchFlags: joinApplications.matchFlags,
        photoFileIds: joinApplications.photoFileIds,
        createdAt: joinApplications.createdAt,
        decidedAt: joinApplications.decidedAt,
      })
      .from(joinApplications)
      .where(eq(joinApplications.status, tab))
      .orderBy(tab === "pending" || tab === "held" ? asc(joinApplications.createdAt) : desc(joinApplications.decidedAt))
      .limit(200);

    const sel = selectedId && /^[0-9a-f-]{36}$/i.test(selectedId) ? selectedId : list[0]?.id;
    let detail = null;
    if (sel) {
      const [a] = await tx.select().from(joinApplications).where(eq(joinApplications.id, sel));
      if (a) {
        const names = await userNames(tx);
        const flags = (a.matchFlags ?? {}) as MatchFlags;
        let dupIds = flags.duplicatePersonIds ?? [];
        let blIds = flags.blacklistPersonIds ?? [];
        let matchedOn = flags.matchedOn ?? [];
        if (a.status === "pending" || a.status === "held") {
          // re-check now: the roster may have changed since they applied
          const [acct] = await tx.select({ email: users.email }).from(users).where(eq(users.id, a.userId));
          const m = await matchPerson(tx, { igHandle: a.igHandle, phone: a.phone, email: acct?.email, idNumberHash: a.idNumberHash });
          if (m.duplicate) dupIds = [...new Set([...dupIds, m.duplicate.id])];
          blIds = [...new Set([...blIds, ...m.blacklistMatches.map((b) => b.id)])];
          matchedOn = [...new Set([...matchedOn, ...m.blacklistMatches.flatMap((b) => b.on)])];
        }
        const refIds = [...new Set([...dupIds, ...blIds])];
        const refs = refIds.length
          ? await tx.select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle, status: people.status, phone: people.phone }).from(people).where(inArray(people.id, refIds))
          : [];
        const [shot] = a.igScreenshotFileId
          ? await tx.select({ createdAt: files.createdAt, originalName: files.originalName }).from(files).where(eq(files.id, a.igScreenshotFileId))
          : [];
        const [acct] = await tx.select({ email: users.email, status: users.status }).from(users).where(eq(users.id, a.userId));
        detail = {
          app: a,
          photos: (a.photoFileIds ?? []).map((f) => fileUrl(f)),
          screenshot: fileUrl(a.igScreenshotFileId),
          screenshotAt: shot?.createdAt ?? null,
          email: acct?.email ?? null,
          accountStatus: acct?.status ?? null,
          duplicates: refs.filter((r) => dupIds.includes(r.id)),
          blacklistMatches: refs.filter((r) => blIds.includes(r.id)),
          matchedOn,
          decidedByName: a.decidedBy ? (names.get(a.decidedBy) ?? null) : null,
          pics: await picOptions(tx),
        };
      }
    }
    return {
      counts,
      list: list.map((a) => ({ ...a, photo: fileUrl(a.photoFileIds?.[0]) })),
      selectedId: detail?.app.id ?? null,
      detail,
    };
  });
}

export type AppDetail = NonNullable<Awaited<ReturnType<typeof applicationsData>>["detail"]>;

/* ═════════════════════════ F15 · Blacklist ═════════════════════════ */

export async function blacklistData() {
  return withAuth(async (tx) => {
    const names = await userNames(tx);
    const bl = await rows<{
      id: string;
      nickname: string;
      ig_handle: string;
      lists: string[];
      reason: string | null;
      by: string | null;
      at: string | null;
      cancelled: number;
      held: number;
    }>(
      tx,
      sql`select p.id, p.nickname, p.ig_handle, p.lists::text[] as lists, p.blacklist_reason as reason,
          p.blacklisted_by::text as by, to_char(p.blacklisted_at at time zone 'Asia/Bangkok', 'DD Mon YYYY') as at,
          (select count(*)::int from bookings b where b.person_id = p.id and b.status = 'cancelled' and b.status_reason = 'No longer available') as cancelled,
          (select count(*)::int from payouts po where po.person_id = p.id and po.status = 'on_hold') as held
        from people p where p.status = 'blacklisted' and p.deleted_at is null and p.merged_into_id is null
        order by p.blacklisted_at desc nulls last`,
    );
    const photos = await firstPhotos(tx, bl.map((b) => b.id));
    const held = await tx
      .select({ id: joinApplications.id, userId: joinApplications.userId, nickname: joinApplications.nickname, igHandle: joinApplications.igHandle, phone: joinApplications.phone, matchFlags: joinApplications.matchFlags, createdAt: joinApplications.createdAt, idNumberHash: joinApplications.idNumberHash })
      .from(joinApplications)
      .where(eq(joinApplications.status, "held"))
      .orderBy(desc(joinApplications.createdAt));
    const refIds = [...new Set(held.flatMap((h) => (h.matchFlags as MatchFlags)?.blacklistPersonIds ?? []))];
    const refs = refIds.length ? await tx.select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle }).from(people).where(inArray(people.id, refIds)) : [];
    return {
      people: bl.map((b) => ({ ...b, byName: b.by ? (names.get(b.by) ?? "—") : "—", photo: photos.get(b.id) ?? null })),
      held: held.map((h) => {
        const f = (h.matchFlags ?? {}) as MatchFlags;
        return {
          ...h,
          matches: refs.filter((r) => f.blacklistPersonIds?.includes(r.id)),
          matchedOn: f.matchedOn ?? [],
        };
      }),
    };
  });
}

/** Quick people search (merge picker, blacklist someone). */
export async function searchPeople(q: string, opts: { excludeBlacklisted?: boolean } = {}) {
  const s = q.trim().replace(/^@/, "").toLowerCase();
  if (s.length < 1) return [];
  return withAuth(async (tx) => {
    const like = `%${s}%`;
    const digits = s.replace(/\D/g, "");
    const r = await rows<{ id: string; nickname: string; ig_handle: string; status: string; lists: string[]; followers: number | null }>(
      tx,
      sql`select id, nickname, ig_handle, status::text, lists::text[] as lists, followers from people
        where deleted_at is null and merged_into_id is null
          ${opts.excludeBlacklisted ? sql`and status <> 'blacklisted'` : sql``}
          and (lower(nickname) like ${like} or ig_handle like ${like}
            ${digits.length >= 3 ? sql`or regexp_replace(coalesce(phone,''), '\\D', '', 'g') like ${"%" + digits + "%"}` : sql``})
        order by lower(nickname) limit 12`,
    );
    const photos = await firstPhotos(tx, r.map((x) => x.id));
    return r.map((x) => ({ ...x, photo: photos.get(x.id) ?? null }));
  });
}
export type PersonHit = Awaited<ReturnType<typeof searchPeople>>[number];
