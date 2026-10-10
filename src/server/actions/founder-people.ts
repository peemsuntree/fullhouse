"use server";
/**
 * Founder admin writes for F2 roster, F3 person profile, F15 blacklist and
 * F16 applications. Cross-role rules go through src/server/domain/*; plain
 * person-field edits run under withAuth as fh_founder (full grants, change log
 * via trigger with the reason).
 */
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { joinApplications, payees, people } from "@/db/schema";
import { logSensitiveView, requireUser, withAuth } from "@/server/auth";
import { decrypt } from "@/server/crypto";
import { fileUrl } from "@/server/files";
import { attempt, RuleError } from "@/server/domain/errors";
import { addPerson, anonymisePerson, blacklistPerson, liftBlacklist, liftVenueBlock, mergePeople } from "@/server/domain/people";
import { decideJoinApplication } from "@/server/domain/applications";
import { searchPeople } from "@/server/queries/founder";
import { normalizeHandle, isValidHandle } from "@/lib/handles";
import { bkkToday } from "@/lib/time";

type ListName = "main" | "kol" | "ff" | "reserve";
type Status = "new" | "contacted" | "confirmed" | "active" | "inactive";
type Offer = "standard_bottle" | "premium_bottle" | "bottle_service";
type FeeTier = "none" | "standard" | "upper" | "content";

const LISTS: ListName[] = ["main", "kol", "ff", "reserve"];
const STATUSES: Status[] = ["new", "contacted", "confirmed", "active", "inactive"];
const OFFERS: Offer[] = ["standard_bottle", "premium_bottle", "bottle_service"];
const FEES: FeeTier[] = ["none", "standard", "upper", "content"];

async function founder() {
  return requireUser({ roles: ["founder"] });
}
function done() {
  revalidatePath("/admin", "layout");
}
const uuidOk = (s: string | null | undefined) => !!s && /^[0-9a-f-]{36}$/i.test(s);

/* ───────────── F2 bulk-safe actions ───────────── */

export type BulkPatch = {
  status?: Status;
  defaultOffer?: Offer;
  defaultFeeTier?: FeeTier;
  addLists?: ListName[];
  removeLists?: ListName[];
  picUserId?: string | null;
};

/** Set status / tiers / lists / PIC on many people. Never blacklists (that needs a reason, one by one). */
export async function bulkUpdatePeople(ids: string[], patch: BulkPatch, reason?: string) {
  await founder();
  return attempt(async () => {
    const list = ids.filter(uuidOk).slice(0, 200);
    if (!list.length) throw new RuleError("Select at least one person");
    if (patch.status && !STATUSES.includes(patch.status)) throw new RuleError("Use Blacklist… on the profile to blacklist someone");
    if (patch.defaultOffer && !OFFERS.includes(patch.defaultOffer)) throw new RuleError("Unknown offer");
    if (patch.defaultFeeTier && !FEES.includes(patch.defaultFeeTier)) throw new RuleError("Unknown fee tier");
    const add = (patch.addLists ?? []).filter((l) => LISTS.includes(l));
    const remove = (patch.removeLists ?? []).filter((l) => LISTS.includes(l));
    let skipped = 0;
    await withAuth(
      async (tx) => {
        const rows = await tx.select({ id: people.id, lists: people.lists, status: people.status }).from(people).where(inArray(people.id, list));
        for (const r of rows) {
          const set: Partial<typeof people.$inferInsert> = {};
          if (patch.status) {
            if (r.status === "blacklisted") {
              skipped++;
            } else set.status = patch.status;
          }
          if (patch.defaultOffer) set.defaultOffer = patch.defaultOffer;
          if (patch.defaultFeeTier) set.defaultFeeTier = patch.defaultFeeTier;
          if (patch.picUserId !== undefined) set.picUserId = patch.picUserId && uuidOk(patch.picUserId) ? patch.picUserId : null;
          if (add.length || remove.length) {
            const next = [...new Set([...r.lists, ...add])].filter((l) => !remove.includes(l));
            set.lists = next;
          }
          if (Object.keys(set).length) await tx.update(people).set(set).where(eq(people.id, r.id));
        }
      },
      { reason: reason?.trim() || "Roster bulk edit" },
    );
    done();
    return { ok: true, updated: list.length - skipped, skipped };
  });
}

export async function mergePeopleAction(keepId: string, dupId: string, reason: string) {
  const u = await founder();
  const r = await attempt(async () => {
    await mergePeople(u, keepId, dupId, reason);
    return { ok: true, keepId };
  });
  done();
  return r;
}

/* ───────────── add / edit ───────────── */

export type AddPersonInput = {
  igHandle: string;
  nickname: string;
  lists: ListName[];
  type?: string | null;
  subtype?: string | null;
  gender?: string | null;
  followers?: number | null;
  phone?: string | null;
  email?: string | null;
  remarks?: string | null;
  picUserId?: string | null;
};

export async function addPersonAction(input: AddPersonInput) {
  const u = await founder();
  const r = await attempt(async () => {
    const row = await addPerson(u, {
      ...input,
      lists: input.lists.filter((l) => LISTS.includes(l)),
      type: input.type?.trim() || null,
      subtype: input.subtype?.trim() || null,
      gender: input.gender?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      remarks: input.remarks?.trim() || null,
      picUserId: uuidOk(input.picUserId) ? input.picUserId : null,
    });
    return { ok: true, id: row.id };
  });
  done();
  return r;
}

export type PersonEdit = {
  nickname: string;
  igHandle: string;
  lists: ListName[];
  type: string | null;
  subtype: string | null;
  gender: string | null;
  followers: number | null;
  tiktok: string | null;
  area: string | null;
  phone: string | null;
  email: string | null;
  birthYear: number | null;
  defaultOffer: Offer;
  defaultFeeTier: FeeTier;
  status: Status | "blacklisted";
  picUserId: string | null;
  verified20: boolean;
  remarks: string | null;
};

/** Edit every person field except blacklist (that has its own flow with a reason). */
export async function updatePersonAction(id: string, input: PersonEdit, reason?: string) {
  await founder();
  const r = await attempt(async () => {
    if (!uuidOk(id)) throw new RuleError("Person not found");
    const handle = normalizeHandle(input.igHandle);
    if (!isValidHandle(handle)) throw new RuleError("That doesn't look like an IG handle");
    if (!input.nickname.trim()) throw new RuleError("Nickname is required");
    if (!OFFERS.includes(input.defaultOffer) || !FEES.includes(input.defaultFeeTier)) throw new RuleError("Pick a tier");
    const lists = input.lists.filter((l) => LISTS.includes(l));
    if (!lists.length) throw new RuleError("Put them on at least one list");
    if (input.birthYear && (input.birthYear < 1940 || input.birthYear > new Date().getFullYear() - 20)) throw new RuleError("Birth year must make them 20+");
    await withAuth(
      async (tx) => {
        const [p] = await tx.select().from(people).where(eq(people.id, id));
        if (!p) throw new RuleError("Person not found");
        if (handle !== p.igHandle) {
          const [dup] = await tx
            .select({ id: people.id, nickname: people.nickname })
            .from(people)
            .where(and(eq(people.igHandle, handle), isNull(people.deletedAt), isNull(people.mergedIntoId)));
          if (dup && dup.id !== id) throw new RuleError(`@${handle} already belongs to ${dup.nickname} — merge instead`);
        }
        let status = p.status;
        if (p.status !== "blacklisted") {
          if (input.status === "blacklisted") throw new RuleError("Use Blacklist… to blacklist (reason required)");
          if (STATUSES.includes(input.status as Status)) status = input.status as Status;
        }
        const followers = input.followers === null || Number.isNaN(input.followers) ? null : Math.max(0, Math.round(input.followers));
        await tx
          .update(people)
          .set({
            nickname: input.nickname.trim(),
            igHandle: handle,
            lists,
            type: input.type?.trim() || null,
            subtype: input.subtype?.trim() || null,
            gender: input.gender?.trim() || null,
            followers,
            followersCheckedAt: followers !== p.followers ? (followers ? bkkToday() : null) : p.followersCheckedAt,
            tiktok: input.tiktok?.trim() || null,
            area: input.area?.trim() || null,
            phone: input.phone?.trim() || null,
            email: input.email?.trim().toLowerCase() || null,
            birthYear: input.birthYear || null,
            defaultOffer: input.defaultOffer,
            defaultFeeTier: input.defaultFeeTier,
            status,
            picUserId: uuidOk(input.picUserId) ? input.picUserId : null,
            verified20: input.verified20,
            remarks: input.remarks?.trim() || null,
          })
          .where(eq(people.id, id));
      },
      { reason: reason?.trim() || null },
    );
    return { ok: true };
  });
  done();
  return r;
}

/* ───────────── blacklist + venue blocks ───────────── */

export async function blacklistAction(personId: string, reason: string) {
  const u = await founder();
  const r = await attempt(async () => ({ ok: true, ...(await blacklistPerson(u, personId, reason)) }));
  done();
  return r;
}

export async function liftBlacklistAction(personId: string, reason: string) {
  const u = await founder();
  const r = await attempt(async () => {
    await liftBlacklist(u, personId, reason);
    return { ok: true };
  });
  done();
  return r;
}

/** PDPA deletion request — anonymise the profile, keep payment + tax records. */
export async function anonymiseAction(personId: string, reason: string) {
  const u = await founder();
  const r = await attempt(async () => {
    await anonymisePerson(u, personId, reason);
    return { ok: true };
  });
  done();
  return r;
}

export async function liftVenueBlockAction(blockId: string, reason: string) {
  const u = await founder();
  const r = await attempt(async () => {
    await liftVenueBlock(u, blockId, reason);
    return { ok: true };
  });
  done();
  return r;
}

/* ───────────── payee: view (logged) + approve bank details ───────────── */

export type RevealedPayee = {
  payeeType: string;
  legalName: string | null;
  taxId: string | null;
  address: string | null;
  bank: string | null;
  accountName: string | null;
  accountNo: string | null;
  promptPay: string | null;
  phone: string | null;
  email: string | null;
  idCopyUrl: string | null;
  bankBookUrl: string | null;
};

/** Decrypt payee details for a founder. Every view is written to the access log. */
export async function revealPayeeAction(personId: string): Promise<RevealedPayee | { error: string }> {
  await founder();
  return attempt(async () => {
    if (!uuidOk(personId)) throw new RuleError("Person not found");
    return withAuth(async (tx, u) => {
      const [y] = await tx.select().from(payees).where(eq(payees.personId, personId));
      if (!y) throw new RuleError("No payee details yet");
      await logSensitiveView(tx, u.id, personId, "view_payee");
      if (y.idCopyFileId) await logSensitiveView(tx, u.id, personId, "view_id_copy");
      if (y.bankBookFileId) await logSensitiveView(tx, u.id, personId, "view_bank_book");
      return {
        payeeType: y.payeeType,
        legalName: decrypt(y.legalNameEnc),
        taxId: decrypt(y.taxIdEnc),
        address: decrypt(y.addressEnc),
        bank: y.bank,
        accountName: decrypt(y.accountNameEnc),
        accountNo: decrypt(y.accountNoEnc),
        promptPay: decrypt(y.promptPayEnc),
        phone: decrypt(y.phoneEnc),
        email: y.email,
        idCopyUrl: fileUrl(y.idCopyFileId, { ttlSec: 300 }),
        bankBookUrl: fileUrl(y.bankBookFileId, { ttlSec: 300 }),
      };
    });
  });
}

/** After a KOL changes bank details, a founder approves them before the next payout. */
export async function approveBankDetailsAction(personId: string) {
  await founder();
  const r = await attempt(async () => {
    await withAuth(
      async (tx, u) => {
        const [y] = await tx.select({ needsReview: payees.needsReview }).from(payees).where(eq(payees.personId, personId));
        if (!y) throw new RuleError("No payee details yet");
        if (!y.needsReview) throw new RuleError("Nothing to review");
        await tx.update(payees).set({ needsReview: false, reviewedBy: u.id, reviewedAt: new Date() }).where(eq(payees.personId, personId));
        const [p] = await tx.select({ onboardingStatus: people.onboardingStatus }).from(people).where(eq(people.id, personId));
        if (p?.onboardingStatus === "submitted") await tx.update(people).set({ onboardingStatus: "complete" }).where(eq(people.id, personId));
      },
      { reason: "Bank details reviewed" },
    );
    return { ok: true };
  });
  done();
  return r;
}

/* ───────────── F16 / F15 applications ───────────── */

export type DecideOpts = {
  note?: string | null;
  picUserId?: string | null;
  type?: string | null;
  subtype?: string | null;
  list?: ListName | null;
  defaultOffer?: Offer | null;
  defaultFeeTier?: FeeTier | null;
  linkPersonId?: string | null;
};

export async function decideApplicationAction(appId: string, decision: "approve" | "waitlist" | "decline" | "block", opts: DecideOpts = {}) {
  const u = await founder();
  const r = await attempt(async () => {
    if (!uuidOk(appId)) throw new RuleError("Application not found");
    const [a] = await withAuth((tx) => tx.select({ personId: joinApplications.personId, status: joinApplications.status }).from(joinApplications).where(eq(joinApplications.id, appId)));
    if (!a) throw new RuleError("Application not found");
    // a waitlisted applicant already has a roster row → approve links to it
    const link = uuidOk(opts.linkPersonId) ? opts.linkPersonId! : decision !== "block" && a.personId ? a.personId : null;
    const res = await decideJoinApplication(u, appId, decision, {
      linkPersonId: link,
      note: opts.note?.trim() || null,
      picUserId: uuidOk(opts.picUserId) ? opts.picUserId : null,
      type: opts.type?.trim() || null,
      subtype: opts.subtype?.trim() || null,
    });
    if (decision === "approve" && res.personId) {
      // "IF APPROVED" set-up: list, default tier, PIC (and type when linking an existing person)
      await withAuth(
        async (tx) => {
          const [p] = await tx.select().from(people).where(eq(people.id, res.personId!));
          if (!p) return;
          const list = opts.list && LISTS.includes(opts.list) ? opts.list : "kol";
          // a fresh person takes the chosen list; a linked existing person keeps theirs (minus Reserve) plus it
          const lists = link ? [...new Set([...p.lists.filter((l) => l !== "reserve"), list])] : [list];
          await tx
            .update(people)
            .set({
              lists,
              defaultOffer: opts.defaultOffer && OFFERS.includes(opts.defaultOffer) ? opts.defaultOffer : p.defaultOffer,
              defaultFeeTier: opts.defaultFeeTier && FEES.includes(opts.defaultFeeTier) ? opts.defaultFeeTier : p.defaultFeeTier,
              picUserId: uuidOk(opts.picUserId) ? opts.picUserId : p.picUserId,
              type: opts.type?.trim() || p.type,
              subtype: opts.subtype?.trim() || p.subtype,
              status: p.status === "new" ? "confirmed" : p.status,
            })
            .where(eq(people.id, p.id));
        },
        { reason: "Application approved" },
      );
    }
    return { ok: true, personId: res.personId ?? null };
  });
  done();
  return r;
}

/* ───────────── search ───────────── */

export async function searchPeopleAction(q: string, excludeBlacklisted = false) {
  await founder();
  return searchPeople(q, { excludeBlacklisted });
}
