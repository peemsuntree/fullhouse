import "server-only";
import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { bookings, joinApplications, nightApplications, people, venueBlocks, venues } from "@/db/schema";
import { withSystem, type Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { normalizeHandle, isValidHandle } from "@/lib/handles";
import { bkkToday } from "@/lib/time";
import { assertFounder, isStaff, requireReason } from "./access";
import { RuleError } from "./errors";
import { founderIds, notifyUsers, venueUserIds } from "./notify";

/**
 * Blacklist: a blacklisted person cannot attend any venue. Founders and PICs
 * blacklist; only founders lift. Each needs a reason (audit trail); founders are
 * told when a PIC blacklists someone. Blacklisting cancels the
 * person's future bookings and tells the affected venues and PICs they are no
 * longer available — venues never see the reason. Earned pay stays payable
 * unless a founder puts the payout on hold.
 */
export async function blacklistPerson(u: AuthUser, personId: string, reason: string) {
  if (!isStaff(u)) throw new RuleError("Only Full House staff can blacklist.");
  const why = requireReason(reason, "blacklisting");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, personId));
    if (!p) throw new RuleError("Person not found");
    if (p.status === "blacklisted") throw new RuleError("Already blacklisted");
    await tx
      .update(people)
      .set({ status: "blacklisted", blacklistReason: why, blacklistedBy: u.id, blacklistedAt: new Date() })
      .where(eq(people.id, personId));
    const future = await tx
      .select({ id: bookings.id, venueId: bookings.venueId, night: bookings.night, pic: bookings.picUserId, venueName: venues.name })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(and(eq(bookings.personId, personId), gte(bookings.night, bkkToday()), inArray(bookings.status, ["requested", "confirmed"])));
    for (const b of future) {
      await tx
        .update(bookings)
        .set({ status: "cancelled", statusReason: "No longer available", cancelledBy: u.id, cancelledAt: new Date() })
        .where(eq(bookings.id, b.id));
      await notifyUsers(tx, [...(await venueUserIds(tx, b.venueId)), b.pic], {
        kind: "no_longer_available",
        title: `${p.nickname} is no longer available · ${b.night}`,
        body: "The slot is open again.",
      });
    }
    await tx.execute(sql`
      update shortlist_items i set removed_at = now(), removed_reason = 'No longer available'
      from shortlists s join venue_nights n on n.id = s.venue_night_id
      where i.shortlist_id = s.id and i.person_id = ${personId} and n.night >= ${bkkToday()}
        and i.removed_at is null and i.decision is distinct from 'sent'`);
    await tx
      .update(nightApplications)
      .set({ status: "declined", declineReason: "No longer available" })
      .where(and(eq(nightApplications.personId, personId), eq(nightApplications.status, "pending")));
    if (u.role === "pic") {
      await notifyUsers(tx, await founderIds(tx), {
        kind: "pic_blacklisted",
        title: `${u.name} blacklisted ${p.nickname}`,
        body: why,
        link: "/admin/blacklist",
      });
    }
    return { cancelled: future.length };
  });
}

export async function liftBlacklist(u: AuthUser, personId: string, reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "lifting a blacklist");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, personId));
    if (!p || p.status !== "blacklisted") throw new RuleError("Not blacklisted");
    await tx
      .update(people)
      .set({ status: "inactive", blacklistReason: null, blacklistedBy: null, blacklistedAt: null })
      .where(eq(people.id, personId));
  });
}

/** Founders lift a venue block ("Not a fit" / no entry). */
export async function liftVenueBlock(u: AuthUser, blockId: string, reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "lifting a venue block");
  await withSystem({ userId: u.id, reason: why }, (tx) =>
    tx.update(venueBlocks).set({ liftedAt: new Date(), liftedBy: u.id, liftReason: why }).where(and(eq(venueBlocks.id, blockId), isNull(venueBlocks.liftedAt))),
  );
}

/* ───────────── duplicate + blacklist matching ───────────── */

export type MatchResult = {
  handle: string;
  duplicate: { id: string; nickname: string; status: string } | null;
  blacklistMatches: { id: string; nickname: string; on: string[] }[];
};

/**
 * Check a handle (and optional phone/email/ID hash) against the roster:
 * handles are unique; blacklisted people are matched by IG handle, phone, email and ID number.
 */
export async function matchPerson(tx: Tx, input: { igHandle: string; phone?: string | null; email?: string | null; idNumberHash?: string | null }): Promise<MatchResult> {
  const handle = normalizeHandle(input.igHandle);
  const [dup] = await tx
    .select({ id: people.id, nickname: people.nickname, status: people.status })
    .from(people)
    .where(and(eq(people.igHandle, handle), isNull(people.deletedAt), isNull(people.mergedIntoId)));
  const phone = input.phone?.replace(/\D/g, "") || null;
  const email = input.email?.trim().toLowerCase() || null;
  const conds = [eq(people.igHandle, handle)];
  if (phone) conds.push(sql`regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g') = ${phone}`);
  if (email) conds.push(sql`lower(${people.email}) = ${email}`);
  const bl = await tx
    .select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle, phone: people.phone, email: people.email })
    .from(people)
    .where(and(eq(people.status, "blacklisted"), or(...conds)));
  const blacklistMatches = bl.map((b) => ({
    id: b.id,
    nickname: b.nickname,
    on: [
      b.igHandle === handle ? "IG" : null,
      phone && b.phone?.replace(/\D/g, "") === phone ? "phone" : null,
      email && b.email?.toLowerCase() === email ? "email" : null,
    ].filter(Boolean) as string[],
  }));
  if (input.idNumberHash) {
    const held = await tx
      .select({ personId: joinApplications.personId })
      .from(joinApplications)
      .innerJoin(people, eq(people.id, joinApplications.personId))
      .where(and(eq(joinApplications.idNumberHash, input.idNumberHash), eq(people.status, "blacklisted")));
    for (const h of held) if (h.personId && !blacklistMatches.some((m) => m.id === h.personId)) {
      const [p] = await tx.select({ nickname: people.nickname }).from(people).where(eq(people.id, h.personId));
      blacklistMatches.push({ id: h.personId, nickname: p?.nickname ?? "?", on: ["ID number"] });
    }
  }
  return { handle, duplicate: dup ? { id: dup.id, nickname: dup.nickname, status: dup.status } : null, blacklistMatches };
}

/**
 * PIC / founder adds a person (P8). Handle must be unique; a blacklist match is
 * refused here and must go to a founder. Optionally invites the KOL to onboard.
 */
export async function addPerson(
  u: AuthUser,
  input: {
    igHandle: string;
    nickname: string;
    lists: ("main" | "kol" | "ff" | "reserve")[];
    type?: string | null;
    subtype?: string | null;
    gender?: string | null;
    followers?: number | null;
    phone?: string | null;
    email?: string | null;
    remarks?: string | null;
    picUserId?: string | null;
  },
) {
  if (!isStaff(u)) throw new RuleError("Only Full House staff add people");
  const handle = normalizeHandle(input.igHandle);
  if (!isValidHandle(handle)) throw new RuleError("That doesn't look like an IG handle");
  if (!input.nickname.trim()) throw new RuleError("Nickname is required");
  return withSystem({ userId: u.id }, async (tx) => {
    const m = await matchPerson(tx, { igHandle: handle, phone: input.phone, email: input.email });
    if (m.duplicate) throw new RuleError(`Already in the roster: ${m.duplicate.nickname} — handles can't repeat`);
    if (m.blacklistMatches.length) throw new RuleError("Matches a blacklisted person — sent to a founder to review");
    const [row] = await tx
      .insert(people)
      .values({
        igHandle: handle,
        nickname: input.nickname.trim(),
        lists: input.lists.length ? input.lists : ["kol"],
        type: input.type ?? null,
        subtype: input.subtype ?? null,
        gender: input.gender ?? null,
        followers: input.followers ?? null,
        followersCheckedAt: input.followers ? bkkToday() : null,
        phone: input.phone ?? null,
        email: input.email?.trim().toLowerCase() || null,
        remarks: input.remarks ?? null,
        picUserId: input.picUserId ?? (u.role === "pic" || u.alsoPic ? u.id : null),
        status: "new",
        createdBy: u.id,
      })
      .returning();
    return row;
  });
}

/**
 * Merge a duplicate into the person who stays (founders). Bookings, photos,
 * rates and lists move over; the duplicate is marked merged (never deleted).
 */
export async function mergePeople(u: AuthUser, keepId: string, dupId: string, reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "merging people");
  if (keepId === dupId) throw new RuleError("Pick two different people");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const [keep] = await tx.select().from(people).where(eq(people.id, keepId));
    const [dup] = await tx.select().from(people).where(eq(people.id, dupId));
    if (!keep || !dup) throw new RuleError("Person not found");
    for (const t of ["bookings", "person_photos", "rates", "shortlist_items", "night_applications", "incidents", "content_posts", "consents", "venue_blocks", "payouts", "wht_certificates"]) {
      await tx.execute(sql`update ${sql.identifier(t)} set person_id = ${keepId} where person_id = ${dupId}`);
    }
    await tx.execute(sql`update users set person_id = ${keepId} where person_id = ${dupId}`);
    const lists = [...new Set([...keep.lists, ...dup.lists])];
    await tx.update(people).set({ lists, followers: keep.followers ?? dup.followers, phone: keep.phone ?? dup.phone, email: keep.email ?? dup.email }).where(eq(people.id, keepId));
    await tx.update(people).set({ mergedIntoId: keepId, deletedAt: new Date() }).where(eq(people.id, dupId));
  });
}

export type Person = typeof people.$inferSelect;

/**
 * PDPA deletion request: remove or anonymise the profile, photos and contact
 * details; keep payment and tax records (bookings, payouts, payments, 50 ทวิ with
 * their payee snapshot, and the legal name / tax ID / address on the payee row)
 * for the period the law requires. The person can no longer sign in.
 */
export async function anonymisePerson(u: AuthUser, personId: string, reason: string) {
  assertFounder(u);
  const why = requireReason(reason, "a deletion request");
  return withSystem({ userId: u.id, reason: why }, async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, personId));
    if (!p) throw new RuleError("Person not found");
    const tag = personId.slice(0, 8);
    await tx
      .update(people)
      .set({
        nickname: "Deleted person",
        igHandle: `deleted-${tag}`,
        phone: null,
        email: null,
        tiktok: null,
        area: null,
        gender: null,
        birthYear: null,
        remarks: null,
        followers: null,
        status: p.status === "blacklisted" ? "blacklisted" : "inactive",
        deletedAt: new Date(),
      })
      .where(eq(people.id, personId));
    await tx.execute(sql`update person_photos set deleted_at = now() where person_id = ${personId} and deleted_at is null`);
    await tx.execute(sql`update files set deleted_at = now() where person_id = ${personId} and kind in ('person_photo','guest_photo','id_copy','bank_book','ig_screenshot') and deleted_at is null`);
    await tx.execute(sql`update payees set account_name_enc = null, account_no_enc = null, account_last4 = null, prompt_pay_enc = null,
      prompt_pay_last4 = null, phone_enc = null, email = null, id_copy_file_id = null, bank_book_file_id = null where person_id = ${personId}`);
    await tx.execute(sql`update consents set withdrawn_at = now() where person_id = ${personId} and withdrawn_at is null`);
    await tx.execute(sql`update users set status = 'disabled', email = 'deleted-' || id || '@invalid', phone = null, google_sub = null, line_sub = null,
      line_user_id = null, password_hash = null, deleted_at = now() where person_id = ${personId}`);
    await tx.execute(sql`delete from sessions where user_id in (select id from users where person_id = ${personId})`);
  });
}
