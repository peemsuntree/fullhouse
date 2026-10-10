import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { bookings, groupGuests, joinApplications, nightApplications, people, personPhotos, shortlistItems, users, venueBlocks, venueNights, venues } from "@/db/schema";
import { withSystem } from "@/db";
import type { AuthUser } from "@/server/auth";
import { normalizeHandle, isValidHandle } from "@/lib/handles";
import { addDays, bkkToday } from "@/lib/time";
import { assertFounder, assertStaffForVenue } from "./access";
import { RuleError } from "./errors";
import { matchPerson } from "./people";
import { addToShortlist } from "./shortlists";
import { founderIds, notifyUsers } from "./notify";

/* ───────────── K0 → F16: applications to join ───────────── */

export type JoinInput = {
  igHandle: string;
  nickname: string;
  type?: string | null;
  subtype?: string | null;
  gender?: string | null;
  followers?: number | null;
  age?: number | null;
  area?: string | null;
  nightsPreferred?: string | null;
  tiktok?: string | null;
  pastWork?: string | null;
  referral?: string | null;
  phone?: string | null;
  idNumberHash?: string | null;
  igScreenshotFileId: string;
  photoFileIds: string[];
  declared20: boolean;
};

/**
 * Self sign-up: the account stays pending (no app access) until a founder
 * approves. Checked against the roster by IG handle, phone, email and ID number;
 * blacklist matches are held for a founder to review.
 */
export async function submitJoinApplication(u: AuthUser, input: JoinInput) {
  if (u.role !== "kol") throw new RuleError("Only KOL accounts apply");
  if (u.status === "active") throw new RuleError("You're already approved");
  const handle = normalizeHandle(input.igHandle);
  if (!isValidHandle(handle)) throw new RuleError("Check your IG handle");
  if (!input.igScreenshotFileId) throw new RuleError("IG profile screenshot is required");
  if ((input.photoFileIds?.length ?? 0) < 3) throw new RuleError("Add 3 or more photos of you");
  if (!input.declared20) throw new RuleError("You must be 20 or older");
  return withSystem({ userId: u.id }, async (tx) => {
    const [prev] = await tx.select().from(joinApplications).where(eq(joinApplications.userId, u.id)).orderBy(joinApplications.createdAt);
    if (prev?.status === "declined" && prev.reapplyAfter && prev.reapplyAfter > bkkToday())
      throw new RuleError(`You can apply again after ${prev.reapplyAfter}`);
    const m = await matchPerson(tx, { igHandle: handle, phone: input.phone, email: u.email, idNumberHash: input.idNumberHash });
    const status = m.blacklistMatches.length ? "held" : "pending";
    const values = {
      userId: u.id,
      igHandle: handle,
      nickname: input.nickname.trim(),
      type: input.type ?? null,
      subtype: input.subtype ?? null,
      gender: input.gender ?? null,
      followers: input.followers ?? null,
      age: input.age ?? null,
      area: input.area ?? null,
      nightsPreferred: input.nightsPreferred ?? null,
      tiktok: input.tiktok ?? null,
      pastWork: input.pastWork ?? null,
      referral: input.referral ?? null,
      phone: input.phone ?? null,
      idNumberHash: input.idNumberHash ?? null,
      igScreenshotFileId: input.igScreenshotFileId,
      photoFileIds: input.photoFileIds,
      declared20: true,
      pdpaAcceptedAt: new Date(),
      status: status as "held" | "pending",
      matchFlags: {
        duplicatePersonIds: m.duplicate ? [m.duplicate.id] : [],
        blacklistPersonIds: m.blacklistMatches.map((b) => b.id),
        matchedOn: m.blacklistMatches.flatMap((b) => b.on),
      },
    };
    const [row] =
      prev && (prev.status === "pending" || prev.status === "held")
        ? await tx.update(joinApplications).set(values).where(eq(joinApplications.id, prev.id)).returning()
        : await tx.insert(joinApplications).values(values).returning();
    await tx.update(users).set({ status: "pending", name: input.nickname.trim() }).where(eq(users.id, u.id));
    await notifyUsers(tx, await founderIds(tx), {
      kind: status === "held" ? "held_signup" : "application",
      title: status === "held" ? `Held sign-up · ${input.nickname} matches a blacklisted person` : `New application · ${input.nickname} · @${handle}`,
      link: `/admin/applications?id=${row.id}`,
    });
    return row;
  });
}

/**
 * Founder decision on an application.
 *  approve  → person created (or linked to `linkPersonId`), account active → onboarding (K1)
 *  waitlist → added to the Reserve list, account stays locked
 *  decline  → polite email, can re-apply after 90 days
 *  block    → held sign-up linked to the blacklisted person, account disabled
 */
export async function decideJoinApplication(
  u: AuthUser,
  appId: string,
  decision: "approve" | "waitlist" | "decline" | "block",
  opts: { linkPersonId?: string | null; note?: string | null; picUserId?: string | null; type?: string | null; subtype?: string | null } = {},
) {
  assertFounder(u);
  return withSystem({ userId: u.id, reason: opts.note ?? null }, async (tx) => {
    const [a] = await tx.select().from(joinApplications).where(eq(joinApplications.id, appId));
    if (!a) throw new RuleError("Application not found");
    if (a.status === "approved") throw new RuleError("Already approved");
    let personId = opts.linkPersonId ?? null;

    if (decision === "approve" || decision === "waitlist") {
      if (!personId) {
        const [dup] = await tx.select({ id: people.id }).from(people).where(and(eq(people.igHandle, a.igHandle), isNull(people.deletedAt)));
        if (dup) throw new RuleError("That handle is already in the roster — link to the existing person instead");
        const [p] = await tx
          .insert(people)
          .values({
            igHandle: a.igHandle,
            nickname: a.nickname,
            lists: decision === "waitlist" ? ["reserve"] : ["kol"],
            type: opts.type ?? a.type,
            subtype: opts.subtype ?? a.subtype,
            gender: a.gender,
            followers: a.followers,
            followersCheckedAt: a.followers ? bkkToday() : null,
            tiktok: a.tiktok,
            area: a.area,
            phone: a.phone,
            status: decision === "approve" ? "confirmed" : "new",
            picUserId: opts.picUserId ?? null,
            remarks: a.pastWork ? `Past work: ${a.pastWork}` : null,
            createdBy: u.id,
          })
          .returning();
        personId = p.id;
        const photos = a.photoFileIds ?? [];
        if (photos.length)
          await tx.insert(personPhotos).values(photos.map((fileId, i) => ({ personId: p.id, fileId, position: i })));
      } else if (decision === "waitlist") {
        const [p] = await tx.select().from(people).where(eq(people.id, personId));
        if (p && !p.lists.includes("reserve")) await tx.update(people).set({ lists: [...p.lists, "reserve"] }).where(eq(people.id, personId));
      }
    }

    if (decision === "approve") {
      await tx.update(users).set({ status: "active", personId }).where(eq(users.id, a.userId));
      await notifyUsers(tx, [a.userId], {
        kind: "application_approved",
        title: "อนุมัติแล้ว · ยินดีต้อนรับสู่ Full House",
        body: "กรอกข้อมูลรับเงิน อัปโหลดเอกสาร และยอมรับ KOL Notice ก่อนรับงานแรก",
        link: "/kol/onboarding",
      });
    } else if (decision === "waitlist") {
      await notifyUsers(tx, [a.userId], { kind: "application_waitlisted", title: "Full House · ขอบคุณที่สมัคร", body: "เราจะติดต่อกลับเมื่อมีงานที่เหมาะกับคุณ" });
    } else if (decision === "decline") {
      await notifyUsers(tx, [a.userId], { kind: "application_declined", title: "Full House · ขอบคุณที่สมัคร", body: "ตอนนี้ยังไม่ใช่จังหวะที่เหมาะ — สมัครใหม่ได้หลัง 90 วัน" });
    } else if (decision === "block") {
      const target = (a.matchFlags as { blacklistPersonIds?: string[] })?.blacklistPersonIds?.[0] ?? null;
      personId = target;
      await tx.update(users).set({ status: "disabled", personId: target }).where(eq(users.id, a.userId));
    }

    await tx
      .update(joinApplications)
      .set({
        status: decision === "approve" ? "approved" : decision === "waitlist" ? "waitlisted" : "declined",
        decidedBy: u.id,
        decidedAt: new Date(),
        internalNote: opts.note ?? a.internalNote,
        personId,
        reapplyAfter: decision === "decline" ? addDays(bkkToday(), 90) : null,
      })
      .where(eq(joinApplications.id, appId));
    return { personId };
  });
}

/* ───────────── K8 → P9: KOLs apply to open venue nights ───────────── */

/**
 * A KOL applies to an open venue night with how many people are coming (every
 * person counts as one of the venue's slots) and photos of the guests. The PIC
 * approves with this send's venue price + net pay → shortlist item. The venue
 * never sees unapproved applicants. Blacklisted/Inactive people can't apply;
 * anyone the venue passed as "Not a fit" is declined automatically.
 */
export async function applyToNight(
  u: AuthUser,
  venueNightId: string,
  input: { pax: number; guests: { nickname?: string | null; igHandle?: string | null; photoFileId?: string | null }[] },
) {
  if (u.role !== "kol" || !u.personId) throw new RuleError("Only approved KOLs can apply");
  const pax = Math.max(1, Math.min(6, input.pax));
  return withSystem({ userId: u.id }, async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, u.personId!));
    if (!p || p.status === "blacklisted" || p.status === "inactive") throw new RuleError("ตอนนี้ยังสมัครไม่ได้ — ติดต่อ PIC ของคุณ");
    if (p.onboardingStatus !== "complete") throw new RuleError("ทำ onboarding ให้เสร็จก่อนสมัครคืน");
    const [n] = await tx.select().from(venueNights).where(eq(venueNights.id, venueNightId));
    if (!n || n.closed || !n.openSlots) throw new RuleError("คืนนี้ร้านไม่เปิดรับ");
    if (n.night < bkkToday()) throw new RuleError("คืนนี้ผ่านไปแล้ว");
    const [already] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.personId, p.id), eq(bookings.night, n.night), inArray(bookings.status, ["requested", "confirmed"])));
    if (already) throw new RuleError("คุณมีงานคืนนั้นแล้ว");
    const [blocked] = await tx
      .select({ id: venueBlocks.id })
      .from(venueBlocks)
      .where(and(eq(venueBlocks.venueId, n.venueId), eq(venueBlocks.personId, p.id), isNull(venueBlocks.liftedAt)));
    const [existing] = await tx
      .select()
      .from(nightApplications)
      .where(and(eq(nightApplications.personId, p.id), eq(nightApplications.venueNightId, venueNightId)));
    const status = blocked ? ("declined" as const) : ("pending" as const);
    const [app] = existing
      ? await tx
          .update(nightApplications)
          .set({ pax, status, declineReason: blocked ? "Not available for this venue" : null, decidedAt: blocked ? new Date() : null })
          .where(eq(nightApplications.id, existing.id))
          .returning()
      : await tx
          .insert(nightApplications)
          .values({ personId: p.id, venueNightId, pax, status, declineReason: blocked ? "Not available for this venue" : null, decidedAt: blocked ? new Date() : null })
          .returning();
    await tx.delete(groupGuests).where(eq(groupGuests.nightApplicationId, app.id));
    const guests = input.guests.slice(0, pax - 1);
    if (guests.length)
      await tx.insert(groupGuests).values(
        guests.map((g, i) => ({
          nightApplicationId: app.id,
          nickname: g.nickname ?? null,
          igHandle: g.igHandle ? normalizeHandle(g.igHandle) : null,
          photoFileId: g.photoFileId ?? null,
          position: i,
        })),
      );
    if (!blocked) {
      const [v] = await tx.select({ pic: venues.picUserId, name: venues.name }).from(venues).where(eq(venues.id, n.venueId));
      await notifyUsers(tx, [v?.pic], { kind: "night_application", title: `${p.nickname} applied · ${v?.name} · ${n.night}`, link: "/pic/applications" });
    }
    return app;
  });
}

export async function withdrawNightApplication(u: AuthUser, appId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const [a] = await tx.select().from(nightApplications).where(eq(nightApplications.id, appId));
    if (!a || a.personId !== u.personId) throw new RuleError("Not your application");
    if (a.status !== "pending") throw new RuleError("Already decided — contact your PIC");
    await tx.update(nightApplications).set({ status: "withdrawn" }).where(eq(nightApplications.id, appId));
  });
}

/** PIC approves (with this send's price) → shortlist item, or declines. */
export async function decideNightApplication(
  u: AuthUser,
  appId: string,
  decision: { approve: true; venuePrice: string | null; netPay: string | null } | { approve: false; reason?: string | null },
) {
  const a = await withSystem({ userId: u.id }, async (tx) => {
    const [r] = await tx
      .select({ a: nightApplications, n: venueNights })
      .from(nightApplications)
      .innerJoin(venueNights, eq(venueNights.id, nightApplications.venueNightId))
      .where(eq(nightApplications.id, appId));
    if (!r) throw new RuleError("Application not found");
    await assertStaffForVenue(tx, u, r.n.venueId);
    if (r.a.status !== "pending") throw new RuleError(`Already ${r.a.status}`);
    return r;
  });
  if (decision.approve) {
    await addToShortlist(u, a.n.id, a.a.personId, {
      venuePrice: decision.venuePrice,
      netPay: decision.netPay,
      pax: a.a.pax,
      source: "application",
      nightApplicationId: a.a.id,
    });
  }
  await withSystem({ userId: u.id }, (tx) =>
    tx
      .update(nightApplications)
      .set(
        decision.approve
          ? { status: "approved", venuePrice: decision.venuePrice, netPay: decision.netPay, decidedBy: u.id, decidedAt: new Date() }
          : { status: "declined", declineReason: decision.reason ?? null, decidedBy: u.id, decidedAt: new Date() },
      )
      .where(eq(nightApplications.id, appId)),
  );
}

/** Undo a decision (P9 "UNDO") while the venue hasn't acted on the item yet. */
export async function undoNightApplication(u: AuthUser, appId: string) {
  return withSystem({ userId: u.id }, async (tx) => {
    const [r] = await tx
      .select({ a: nightApplications, n: venueNights })
      .from(nightApplications)
      .innerJoin(venueNights, eq(venueNights.id, nightApplications.venueNightId))
      .where(eq(nightApplications.id, appId));
    if (!r) throw new RuleError("Application not found");
    await assertStaffForVenue(tx, u, r.n.venueId);
    const [item] = await tx.select().from(shortlistItems).where(and(eq(shortlistItems.nightApplicationId, appId), isNull(shortlistItems.removedAt)));
    if (item?.decision) throw new RuleError("The venue already acted on this person");
    if (item) await tx.update(shortlistItems).set({ removedAt: new Date(), removedReason: "Undo approval" }).where(eq(shortlistItems.id, item.id));
    await tx.update(nightApplications).set({ status: "pending", decidedAt: null, decidedBy: null, declineReason: null }).where(eq(nightApplications.id, appId));
  });
}
