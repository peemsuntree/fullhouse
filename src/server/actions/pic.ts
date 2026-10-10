"use server";
/**
 * PIC app (P1–P9) server actions. Cross-role writes go through the domain
 * functions (they authorize: founder, or the PIC assigned to the venue);
 * simple own-row writes (incidents, roster edits, photos) use withAuth so
 * grants + RLS guard them. Every change lands in change_log via the DB trigger.
 */
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { bookings, incidents, people, personPhotos, venueNights, venues } from "@/db/schema";
import { withSystem } from "@/db";
import { requireUser, withAuth } from "@/server/auth";
import { saveUpload } from "@/server/files";
import { attempt, RuleError } from "@/server/domain/errors";
import { addWalkIn, confirmBooking, declineBooking, markDoor, undoConfirm, undoDecline, undoDoorMark } from "@/server/domain/bookings";
import { addPerson, blacklistPerson, matchPerson } from "@/server/domain/people";
import { decideNightApplication, undoNightApplication } from "@/server/domain/applications";
import { founderIds, notifyUsers } from "@/server/domain/notify";
import { normalizeHandle, isValidHandle } from "@/lib/handles";
import { SCOPE_COOKIE } from "@/app/pic/_lib/scope";
import { photoUrls } from "@/app/pic/_lib/data";
import { createInvite } from "@/server/actions/invites";

type Result<T = object> = (T & { error?: undefined }) | { error: string };

async function picUser() {
  return requireUser({ roles: ["pic", "founder"] });
}

function refresh() {
  revalidatePath("/pic", "layout");
}

/** "4,500" / "฿4500" / "" → "4500.00" | null */
function money(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[^\d.]/g, "");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new RuleError("ใส่จำนวนเงินเป็นบาท");
  return n.toFixed(2);
}

/** "24.5K" / "1.2M" / "24,500" → 24500 */
function followers(v: string | null | undefined): number | null {
  const s = (v ?? "").trim().toUpperCase().replace(/,/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([KM])?$/);
  if (!m) throw new RuleError("Followers: ใส่ตัวเลข เช่น 24.5K");
  const n = Number(m[1]) * (m[2] === "M" ? 1_000_000 : m[2] === "K" ? 1000 : 1);
  return Math.round(n);
}

function clean(v: FormDataEntryValue | string | null | undefined): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s : null;
}

/* ───────────── scope (founders) ───────────── */

export async function setPicScope(all: boolean) {
  const u = await picUser();
  if (u.role !== "founder") return;
  (await cookies()).set(SCOPE_COOKIE, all ? "all" : "mine", { path: "/", maxAge: 60 * 60 * 24 * 180, sameSite: "lax" });
  refresh();
}

/* ───────────── P3 confirm queue ───────────── */

export async function confirmPick(bookingId: string) {
  const u = await picUser();
  const r = await attempt(() => confirmBooking(u, bookingId));
  refresh();
  return r ?? {};
}

export async function declinePick(bookingId: string, reason?: string | null) {
  const u = await picUser();
  const r = await attempt(() => declineBooking(u, bookingId, clean(reason ?? null)));
  refresh();
  return r ?? {};
}

export async function undoPick(bookingId: string, state: "confirmed" | "kol" | "declined") {
  const u = await picUser();
  const r = await attempt(() => (state === "declined" ? undoDecline(u, bookingId) : undoConfirm(u, bookingId)));
  refresh();
  return r ?? {};
}

/* ───────────── P2 check-in ───────────── */

export async function doorMarkAction(bookingId: string, mark: "attended" | "no_show", pax?: number, reason?: string | null) {
  const u = await picUser();
  const r = await attempt(() =>
    markDoor(u, bookingId, mark, { pax: pax && pax > 0 ? Math.min(20, Math.round(pax)) : undefined, reason: clean(reason ?? null) }),
  );
  refresh();
  return r;
}

/** Actual pax for a guest already checked in (re-records the PIC's "attended"). */
export async function setPaxAction(bookingId: string, pax: number) {
  const u = await picUser();
  const r = await attempt(() => markDoor(u, bookingId, "attended", { pax: Math.max(1, Math.min(20, Math.round(pax))) }));
  refresh();
  return r;
}

export async function undoMarkAction(bookingId: string, reason?: string | null) {
  const u = await picUser();
  const r = await attempt(() => undoDoorMark(u, bookingId, clean(reason ?? null)));
  refresh();
  return r ?? {};
}

/**
 * Blacklist check for the door search. Shows "NOT ALLOWED" — never the reason.
 * (app.door_check() only answers venue sessions, so PICs read people directly
 * under RLS — they may read the roster.)
 */
export async function doorCheckAction(q: string): Promise<{ id: string; nickname: string; igHandle: string }[]> {
  await picUser();
  const s = q.trim().toLowerCase().replace(/^@/, "");
  if (s.length < 2) return [];
  return withAuth((tx) =>
    tx
      .select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle })
      .from(people)
      .where(
        and(
          eq(people.status, "blacklisted"),
          isNull(people.deletedAt),
          or(sql`lower(${people.nickname}) like ${s + "%"}`, sql`${people.igHandle} like ${s + "%"}`),
        ),
      )
      .limit(5),
  );
}

/* ───────────── P4 walk-in F&F ───────────── */

export type WalkInHit = {
  id: string;
  nickname: string;
  igHandle: string;
  kind: "KOL" | "F&F";
  photo: string | null;
  times: number;
  bookedAt: string | null;
  onThisList: boolean;
  notAllowed: boolean;
};

export async function searchWalkIn(venueNightId: string, q: string): Promise<WalkInHit[]> {
  await picUser();
  const s = q.trim().toLowerCase().replace(/^@/, "");
  if (s.length < 1) return [];
  return withAuth(async (tx) => {
    const [n] = await tx.select({ night: venueNights.night, venueId: venueNights.venueId }).from(venueNights).where(eq(venueNights.id, venueNightId));
    if (!n) return [];
    const rows = await tx
      .select({ id: people.id, nickname: people.nickname, igHandle: people.igHandle, lists: people.lists, status: people.status })
      .from(people)
      .where(
        and(
          isNull(people.deletedAt),
          isNull(people.mergedIntoId),
          or(
            sql`lower(${people.nickname}) like ${"%" + s + "%"}`,
            sql`${people.igHandle} like ${"%" + s + "%"}`,
            /^\d{4,}$/.test(s) ? sql`regexp_replace(coalesce(${people.phone},''), '\\D', '', 'g') like ${"%" + s + "%"}` : undefined,
          ),
        ),
      )
      .orderBy(sql`case when lower(${people.nickname}) like ${s + "%"} then 0 else 1 end`, people.nickname)
      .limit(8);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const tonight = await tx
      .select({ personId: bookings.personId, venueId: bookings.venueId, venue: venues.name })
      .from(bookings)
      .innerJoin(venues, eq(venues.id, bookings.venueId))
      .where(and(inArray(bookings.personId, ids), eq(bookings.night, n.night), inArray(bookings.status, ["requested", "confirmed", "attended"])));
    const times = await tx
      .select({ personId: bookings.personId, c: sql<number>`count(*)::int` })
      .from(bookings)
      .where(and(inArray(bookings.personId, ids), eq(bookings.status, "attended")))
      .groupBy(bookings.personId);
    const tBy = new Map(times.map((t) => [t.personId, t.c]));
    const photos = await photoUrls(tx, ids);
    return rows.map((r) => {
      const b = tonight.find((x) => x.personId === r.id);
      return {
        id: r.id,
        nickname: r.nickname,
        igHandle: r.igHandle,
        kind: r.lists.includes("ff") && !r.lists.includes("kol") && !r.lists.includes("main") ? ("F&F" as const) : ("KOL" as const),
        photo: photos.get(r.id) ?? null,
        times: tBy.get(r.id) ?? 0,
        bookedAt: b && b.venueId !== n.venueId ? b.venue : null,
        onThisList: !!b && b.venueId === n.venueId,
        notAllowed: r.status === "blacklisted",
      };
    });
  });
}

export async function walkInAction(input: { venueNightId: string; personId: string; pax: number; venuePrice?: string | null; netPay?: string | null }) {
  const u = await picUser();
  const r = await attempt(async () => {
    const [n] = await withAuth((tx) =>
      tx.select({ venueId: venueNights.venueId, night: venueNights.night }).from(venueNights).where(eq(venueNights.id, input.venueNightId)),
    );
    if (!n) throw new RuleError("Night not found");
    const res = await addWalkIn(u, n.venueId, input.personId, {
      pax: Math.max(1, Math.min(20, Math.round(input.pax))),
      venuePrice: money(input.venuePrice),
      netPay: money(input.netPay),
      night: n.night,
    });
    return { overSlots: res.overSlots };
  });
  refresh();
  return r;
}

/** "+ เพิ่มคนใหม่ที่ไม่มีบัญชี" — an F&F guest added by the PIC. */
export async function quickAddFF(input: { nickname: string; igHandle: string; phone?: string | null }): Promise<Result<{ id: string; nickname: string; igHandle: string }>> {
  const u = await picUser();
  const r = await attempt(async () => {
    const handle = normalizeHandle(input.igHandle);
    const m = await withAuth((tx) => matchPerson(tx, { igHandle: handle, phone: input.phone }));
    if (m.blacklistMatches.length) {
      await notifyBlacklistMatch(u.id, u.name, input.nickname, handle);
      throw new RuleError("ตรงกับคนที่ถูกระงับ — ส่งให้ผู้ก่อตั้งตรวจ");
    }
    if (m.duplicate) return { id: m.duplicate.id, nickname: m.duplicate.nickname, igHandle: handle };
    const p = await addPerson(u, { igHandle: handle, nickname: input.nickname, lists: ["ff"], phone: clean(input.phone ?? null) });
    return { id: p.id, nickname: p.nickname, igHandle: p.igHandle };
  });
  refresh();
  return r;
}

/* ───────────── P5 incidents ───────────── */

export async function saveIncident(input: { bookingId: string; kind: "lateness" | "conduct" | "safety"; note: string }) {
  await picUser();
  const r = await attempt(async () => {
    const note = input.note.trim();
    if (note.length < 3) throw new RuleError("เขียนรายละเอียดก่อนบันทึก");
    if (!["lateness", "conduct", "safety"].includes(input.kind)) throw new RuleError("เลือกประเภท");
    await withAuth(async (tx, u) => {
      const [b] = await tx
        .select({ id: bookings.id, personId: bookings.personId, venueId: bookings.venueId, night: bookings.night })
        .from(bookings)
        .where(eq(bookings.id, input.bookingId));
      if (!b) throw new RuleError("เลือกคนและคืนก่อน");
      await tx.insert(incidents).values({ personId: b.personId, venueId: b.venueId, bookingId: b.id, night: b.night, kind: input.kind, note, createdBy: u.id });
    });
    return {};
  });
  refresh();
  return r;
}

/* ───────────── P9 applications ───────────── */

export async function approveApplication(appId: string, venuePrice: string, netPay: string) {
  const u = await picUser();
  const r = await attempt(async () => {
    const vp = money(venuePrice);
    const np = money(netPay);
    if (!vp) throw new RuleError("ตั้งราคาร้านก่อนอนุมัติ");
    await decideNightApplication(u, appId, { approve: true, venuePrice: vp, netPay: np });
    return {};
  });
  refresh();
  revalidatePath("/admin/shortlists", "layout");
  return r;
}

export async function declineApplication(appId: string, reason?: string | null) {
  const u = await picUser();
  const r = await attempt(async () => {
    await decideNightApplication(u, appId, { approve: false, reason: clean(reason ?? null) });
    return {};
  });
  refresh();
  return r;
}

export async function undoApplication(appId: string) {
  const u = await picUser();
  const r = await attempt(async () => {
    await undoNightApplication(u, appId);
    return {};
  });
  refresh();
  revalidatePath("/admin/shortlists", "layout");
  return r;
}

/* ───────────── P7 / P8 roster ───────────── */

const LISTS = ["main", "kol", "ff", "reserve"] as const;
type ListName = (typeof LISTS)[number];
const STATUSES = ["new", "contacted", "confirmed", "active", "inactive"] as const;

export type PersonEdit = {
  nickname: string;
  igHandle: string;
  type: string;
  subtype: string;
  gender: string;
  followers: string;
  phone: string;
  email: string;
  area: string;
  tiktok: string;
  picUserId: string;
  lists: string[];
  status: string;
  remarks: string;
};

/** PIC edit (no tiers, no blacklist, no ID/bank — enforced by column grants + RLS). */
export async function updatePersonAction(personId: string, input: PersonEdit, reason?: string | null) {
  await picUser();
  const r = await attempt(async () => {
    const handle = normalizeHandle(input.igHandle);
    if (!isValidHandle(handle)) throw new RuleError("IG handle ไม่ถูกต้อง");
    if (!input.nickname.trim()) throw new RuleError("ใส่ชื่อเล่น");
    const lists = input.lists.filter((l): l is ListName => (LISTS as readonly string[]).includes(l));
    if (!lists.length) throw new RuleError("เลือกอย่างน้อย 1 list");
    if (!(STATUSES as readonly string[]).includes(input.status)) throw new RuleError("สถานะนี้เปลี่ยนได้เฉพาะผู้ก่อตั้ง");
    const f = followers(input.followers);
    await withAuth(
      async (tx) => {
        const [p] = await tx.select({ status: people.status, followers: people.followers }).from(people).where(eq(people.id, personId));
        if (!p) throw new RuleError("ไม่พบคนนี้");
        if (p.status === "blacklisted") throw new RuleError("ถูกระงับอยู่ — แก้ได้เฉพาะผู้ก่อตั้ง");
        const [dup] = await tx
          .select({ id: people.id, nickname: people.nickname })
          .from(people)
          .where(and(eq(people.igHandle, handle), ne(people.id, personId), isNull(people.deletedAt), isNull(people.mergedIntoId)));
        if (dup) throw new RuleError(`มีในระบบแล้ว: ${dup.nickname} — IG ห้ามซ้ำ`);
        const res = await tx
          .update(people)
          .set({
            nickname: input.nickname.trim(),
            igHandle: handle,
            type: clean(input.type),
            subtype: clean(input.subtype),
            gender: clean(input.gender),
            followers: f,
            ...(f !== p.followers ? { followersCheckedAt: new Date().toISOString().slice(0, 10) } : {}),
            phone: clean(input.phone),
            email: clean(input.email)?.toLowerCase() ?? null,
            area: clean(input.area),
            tiktok: clean(input.tiktok),
            picUserId: clean(input.picUserId),
            lists,
            status: input.status as (typeof STATUSES)[number],
            remarks: clean(input.remarks),
          })
          .where(eq(people.id, personId))
          .returning({ id: people.id });
        if (!res.length) throw new RuleError("แก้ไม่ได้ — ติดต่อผู้ก่อตั้ง");
      },
      { reason: clean(reason ?? null) },
    );
    return {};
  });
  refresh();
  revalidatePath("/admin/people", "layout");
  return r;
}

async function addPhotos(personId: string, uploadedBy: string, filesIn: File[]) {
  const real = filesIn.filter((f) => f && typeof f === "object" && f.size > 0).slice(0, 6);
  if (!real.length) return 0;
  const ids: string[] = [];
  for (const f of real) ids.push(await saveUpload(f, { kind: "person_photo", uploadedBy, personId }));
  await withAuth(async (tx) => {
    const [{ max }] = await tx
      .select({ max: sql<number>`coalesce(max(${personPhotos.position}), -1)::int` })
      .from(personPhotos)
      .where(and(eq(personPhotos.personId, personId), isNull(personPhotos.deletedAt)));
    await tx.insert(personPhotos).values(ids.map((fileId, i) => ({ personId, fileId, position: max + 1 + i })));
  });
  return ids.length;
}

export async function addPhotoAction(personId: string, form: FormData) {
  const u = await picUser();
  const r = await attempt(async () => {
    const files = form.getAll("photos").filter((x): x is File => typeof x === "object");
    const n = await addPhotos(personId, u.id, files);
    if (!n) throw new RuleError("เลือกรูปก่อน");
    return {};
  });
  refresh();
  return r;
}

export async function removePhotoAction(photoId: string) {
  await picUser();
  const r = await attempt(async () => {
    await withAuth((tx) => tx.update(personPhotos).set({ deletedAt: new Date() }).where(eq(personPhotos.id, photoId)), {
      reason: "Photo removed by PIC",
    });
    return {};
  });
  refresh();
  return r;
}

export type HandleCheck = {
  handle: string;
  valid: boolean;
  duplicate: { id: string; nickname: string; igHandle: string } | null;
  blocked: boolean;
};

/** Live duplicate / blacklist check while typing the IG handle (P8). */
export async function checkHandleAction(raw: string, extra: { phone?: string | null; email?: string | null } = {}): Promise<HandleCheck> {
  await picUser();
  const handle = normalizeHandle(raw);
  if (!handle || !isValidHandle(handle)) return { handle, valid: false, duplicate: null, blocked: false };
  const m = await withAuth((tx) => matchPerson(tx, { igHandle: handle, phone: extra.phone, email: extra.email }));
  return {
    handle,
    valid: true,
    duplicate: m.duplicate ? { id: m.duplicate.id, nickname: m.duplicate.nickname, igHandle: handle } : null,
    blocked: m.blacklistMatches.length > 0,
  };
}

async function notifyBlacklistMatch(byUserId: string, byName: string, nickname: string, handle: string) {
  await withSystem({ userId: byUserId }, async (tx) => {
    await notifyUsers(tx, await founderIds(tx), {
      kind: "blacklist_match",
      title: `${byName} tried to add @${handle} (${nickname}) — matches a blacklisted person`,
      body: "Sent to founders to review. The person was not added.",
      link: `/admin/blacklist`,
    });
  });
}

/** Creates a KOL onboarding invite (role kol, linked to the person). Returns the link path, or null if the email already has an account. */
async function createKolInvite(invitedBy: string, personId: string, email: string, name: string) {
  try {
    const { token } = await createInvite({ email, name, role: "kol", personId, invitedBy });
    return `/invite/${token}`;
  } catch (e) {
    if (e instanceof RuleError) return null;
    throw e;
  }
}

/** P8 add person: IG handle unique; blacklist match → refused and sent to founders. */
export async function addPersonAction(form: FormData): Promise<Result<{ id: string; inviteLink: string | null }>> {
  const u = await picUser();
  const r = await attempt(async () => {
    const handle = normalizeHandle(String(form.get("igHandle") ?? ""));
    const nickname = String(form.get("nickname") ?? "").trim();
    const list = String(form.get("list") ?? "kol");
    const email = clean(form.get("email"));
    const phone = clean(form.get("phone"));
    const invite = form.get("invite") === "1";
    if (!isValidHandle(handle)) throw new RuleError("IG handle ไม่ถูกต้อง");
    if (!nickname) throw new RuleError("ใส่ชื่อเล่น");
    if (invite && !email) throw new RuleError("ใส่อีเมลสำหรับส่งคำเชิญ หรือเอาเครื่องหมายส่งคำเชิญออก");
    const m = await withAuth((tx) => matchPerson(tx, { igHandle: handle, phone, email }));
    if (m.blacklistMatches.length) {
      await notifyBlacklistMatch(u.id, u.name, nickname, handle);
      throw new RuleError("ตรงกับคนที่ถูกระงับ — ส่งให้ผู้ก่อตั้งตรวจแล้ว ยังไม่ได้เพิ่ม");
    }
    if (m.duplicate) throw new RuleError(`มีในระบบแล้ว: ${m.duplicate.nickname} — IG ห้ามซ้ำ`);
    const p = await addPerson(u, {
      igHandle: handle,
      nickname,
      lists: [(LISTS as readonly string[]).includes(list) ? (list as ListName) : "kol"],
      type: clean(form.get("type")),
      subtype: clean(form.get("subtype")),
      followers: followers(clean(form.get("followers"))),
      phone,
      email,
      remarks: clean(form.get("remarks")),
    });
    const photos = form.getAll("photos").filter((x): x is File => typeof x === "object");
    await addPhotos(p.id, u.id, photos);
    const inviteLink = invite && email ? await createKolInvite(u.id, p.id, email, nickname) : null;
    return { id: p.id, inviteLink };
  });
  refresh();
  revalidatePath("/admin/people", "layout");
  return r;
}

/** PIC blacklists someone (reason required). Only founders can lift it. */
export async function picBlacklistAction(personId: string, reason: string): Promise<Result<{ cancelled: number }>> {
  const u = await picUser();
  const r = await attempt(() => blacklistPerson(u, personId, reason));
  refresh();
  return r;
}
