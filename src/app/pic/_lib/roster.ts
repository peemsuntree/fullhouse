import "server-only";
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { changeLog, people, personPhotos, users } from "@/db/schema";
import type { Tx } from "@/db";
import type { AuthUser } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { addDays, bkkToday, fmtTime } from "@/lib/time";
import { photoUrls } from "./data";

export const PAGE_SIZE = 25;

export type RosterFilters = {
  q?: string;
  list?: string;
  type?: string;
  status?: string;
  rest?: string;
  mine?: string;
  page?: number;
};

const LISTS = ["main", "kol", "ff", "reserve"];
const STATUSES = ["new", "contacted", "confirmed", "active", "inactive", "blacklisted"];

export async function loadRoster(tx: Tx, u: AuthUser, f: RosterFilters) {
  const lastAttended = sql<string | null>`(select max(b.night)::text from bookings b where b.person_id = ${people.id} and b.status = 'attended')`;
  const conds: (SQL | undefined)[] = [isNull(people.deletedAt), isNull(people.mergedIntoId)];
  const q = (f.q ?? "").trim().toLowerCase().replace(/^@/, "");
  if (q) {
    const digits = q.replace(/\D/g, "");
    conds.push(
      or(
        sql`lower(${people.nickname}) like ${"%" + q + "%"}`,
        sql`${people.igHandle} like ${"%" + q + "%"}`,
        digits.length >= 4 ? sql`regexp_replace(coalesce(${people.phone},''), '\\D', '', 'g') like ${"%" + digits + "%"}` : undefined,
      ),
    );
  }
  if (f.list && LISTS.includes(f.list)) conds.push(sql`${f.list}::person_list = any(${people.lists})`);
  if (f.type) conds.push(eq(people.type, f.type));
  if (f.status && STATUSES.includes(f.status)) conds.push(eq(people.status, f.status as (typeof people.status.enumValues)[number]));
  if (f.rest === "7") conds.push(sql`coalesce(${lastAttended}, '1900-01-01') <= ${addDays(bkkToday(), -7)}`);
  if (f.mine === "1") conds.push(eq(people.picUserId, u.id));
  const where = and(...conds);
  const pic = alias(users, "pic");
  const page = Math.max(1, f.page ?? 1);
  const rows = await tx
    .select({
      id: people.id,
      nickname: people.nickname,
      igHandle: people.igHandle,
      lists: people.lists,
      type: people.type,
      subtype: people.subtype,
      followers: people.followers,
      status: people.status,
      last: lastAttended,
      picName: pic.name,
    })
    .from(people)
    .leftJoin(pic, eq(pic.id, people.picUserId))
    .where(where)
    .orderBy(asc(sql`lower(${people.nickname})`))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(people).where(where);
  const [{ all }] = await tx
    .select({ all: sql<number>`count(*)::int` })
    .from(people)
    .where(and(isNull(people.deletedAt), isNull(people.mergedIntoId)));
  const types = await tx
    .selectDistinct({ type: people.type })
    .from(people)
    .where(and(isNull(people.deletedAt), sql`${people.type} is not null`))
    .orderBy(asc(people.type));
  const photos = await photoUrls(tx, rows.map((r) => r.id));
  return {
    rows: rows.map((r) => ({ ...r, photo: photos.get(r.id) ?? null })),
    total: c,
    all,
    page,
    pages: Math.max(1, Math.ceil(c / PAGE_SIZE)),
    types: types.map((t) => t.type!).filter(Boolean),
  };
}

export type RosterData = Awaited<ReturnType<typeof loadRoster>>;

const FIELD_LABEL: Record<string, string> = {
  nickname: "Nickname",
  ig_handle: "IG",
  lists: "Lists",
  type: "Type",
  subtype: "Subtype",
  gender: "Gender",
  followers: "Followers",
  followers_checked_at: "Followers checked",
  phone: "Phone",
  email: "Email",
  area: "Area",
  tiktok: "TikTok",
  status: "Status",
  pic_user_id: "PIC",
  remarks: "Remarks",
  default_offer: "Offer",
  default_fee_tier: "Fee tier",
  onboarding_status: "Onboarding",
  verified_20: "20+ verified",
};

/** One person for the P8 edit panel: fields PIC may edit, photos, payee readiness, history. */
export async function loadPerson(tx: Tx, personId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(personId)) return null;
  const [p] = await tx
    .select({
      id: people.id,
      nickname: people.nickname,
      igHandle: people.igHandle,
      lists: people.lists,
      type: people.type,
      subtype: people.subtype,
      gender: people.gender,
      followers: people.followers,
      followersCheckedAt: people.followersCheckedAt,
      phone: people.phone,
      email: people.email,
      area: people.area,
      tiktok: people.tiktok,
      status: people.status,
      picUserId: people.picUserId,
      remarks: people.remarks,
      defaultOffer: people.defaultOffer,
      defaultFeeTier: people.defaultFeeTier,
      onboardingStatus: people.onboardingStatus,
    })
    .from(people)
    .where(and(eq(people.id, personId), isNull(people.deletedAt)));
  if (!p) return null;
  const photos = await tx
    .select({ id: personPhotos.id, fileId: personPhotos.fileId })
    .from(personPhotos)
    .where(and(eq(personPhotos.personId, personId), isNull(personPhotos.deletedAt)))
    .orderBy(asc(personPhotos.position), asc(personPhotos.createdAt));
  const [payee] = await tx.execute<{ missing: string[] | null }>(sql`select missing from payee_readiness where person_id = ${personId}`);
  const staff = await tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(isNull(users.deletedAt), or(eq(users.role, "pic"), and(eq(users.role, "founder"), eq(users.alsoPic, true)))))
    .orderBy(asc(users.name));
  const log = await tx
    .select({ id: changeLog.id, field: changeLog.field, op: changeLog.op, before: changeLog.before, after: changeLog.after, by: changeLog.byUserId, reason: changeLog.reason, at: changeLog.at })
    .from(changeLog)
    .where(and(eq(changeLog.tableName, "people"), eq(changeLog.recordId, personId)))
    .orderBy(desc(changeLog.at), desc(changeLog.id))
    .limit(40);
  const byIds = [...new Set(log.map((l) => l.by).filter(Boolean))] as string[];
  const byUsers = byIds.length ? await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, byIds)) : [];
  const nameOf = new Map([...byUsers, ...staff].map((x) => [x.id, x.name]));
  const show = (v: unknown, field: string | null) => {
    if (v === null || v === undefined) return "—";
    if (field === "pic_user_id" && typeof v === "string") return nameOf.get(v) ?? "—";
    if (Array.isArray(v)) return v.join(" · ");
    return String(v);
  };
  const history = log
    .filter((l) => l.field !== "updated_at")
    .map((l) => ({
      id: l.id,
      at: `${new Date(l.at.getTime() + 7 * 3600_000).toISOString().slice(0, 10)} ${fmtTime(l.at)}`,
      by: l.by ? (nameOf.get(l.by) ?? "—") : "system",
      what: l.op === "insert" ? "Created" : `${FIELD_LABEL[l.field ?? ""] ?? l.field}: ${show(l.before, l.field)} → ${show(l.after, l.field)}`,
      reason: l.reason,
    }));
  return {
    person: p,
    photos: photos.map((x) => ({ id: x.id, url: fileUrl(x.fileId) })),
    payeeMissing: payee?.missing ?? [],
    staff,
    history,
  };
}

export type PersonData = NonNullable<Awaited<ReturnType<typeof loadPerson>>>;
