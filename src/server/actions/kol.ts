"use server";
/**
 * KOL app actions (K0–K8 + KOL sign-up).
 * Own-row writes run under withAuth (RLS: fh_kol); cross-role writes go through
 * the domain functions (applications.ts, bookings.ts).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { withSystem } from "@/db";
import {
  bookings,
  consents,
  contentPosts,
  files,
  joinApplications,
  notifications,
  payees,
  people,
  personPhotos,
  settings,
  users,
} from "@/db/schema";
import {
  findUserByEmail,
  hashPassword,
  logSensitiveView,
  passwordProblem,
  requireUser,
  startSession,
  withAuth,
  type AuthUser,
} from "@/server/auth";
import { decrypt, encrypt, last4, sha256 } from "@/server/crypto";
import { fileUrl, saveUpload, type FileKind } from "@/server/files";
import { attempt, RuleError } from "@/server/domain/errors";
import { applyToNight, submitJoinApplication, withdrawNightApplication } from "@/server/domain/applications";
import { declineBooking, kolAccept, undoConfirm, undoDecline } from "@/server/domain/bookings";
import { founderIds, notifyUsers } from "@/server/domain/notify";
import { getT } from "@/lib/i18n/server";

type Result = { error?: string; ok?: boolean } | undefined;

const kol = (active = true) => requireUser({ roles: ["kol"], active });

function refresh() {
  revalidatePath("/kol", "layout");
}

/* ───────────── sign-up (S1 → K0) ───────────── */

export async function kolSignUp(_prev: Result, form: FormData): Promise<Result> {
  const { t, lang } = await getT("th");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!z.string().email().safeParse(email).success) return { error: t("กรอกอีเมลให้ถูกต้อง", "Enter a valid email") };
  const prob = passwordProblem(password);
  if (prob) return { error: t(`รหัสผ่านต้องมี ${prob === "one number" ? "ตัวเลขอย่างน้อย 1 ตัว" : "8 ตัวอักษรขึ้นไป"}`, `Password needs ${prob}`) };
  if (!form.get("terms")) return { error: t("ยอมรับเงื่อนไขก่อนสมัคร", "Accept the terms first") };
  if (await findUserByEmail(email))
    return { error: t("อีเมลนี้มีบัญชีแล้ว — เข้าสู่ระบบแทน", "This email already has an account — sign in instead") };
  const hash = await hashPassword(password);
  let id: string;
  try {
    const [row] = await withSystem({ userId: null }, (tx) =>
      tx
        .insert(users)
        .values({ email, name: email.split("@")[0].slice(0, 40), role: "kol", status: "pending", passwordHash: hash, locale: lang })
        .returning({ id: users.id }),
    );
    id = row.id;
  } catch (e) {
    if ((e as { code?: string })?.code === "23505") return { error: t("อีเมลนี้มีบัญชีแล้ว — เข้าสู่ระบบแทน", "This email already has an account") };
    throw e;
  }
  await startSession(id, "password_signup");
  redirect("/kol/apply");
}

/* ───────────── uploads ───────────── */

const KOL_KINDS: FileKind[] = ["ig_screenshot", "person_photo", "id_copy", "bank_book", "guest_photo", "content"];
const APPLICANT_KINDS: FileKind[] = ["ig_screenshot", "person_photo"];

/** Upload one file as soon as it's picked. Returns the new file id + a short-lived preview link. */
export async function uploadKolFile(form: FormData): Promise<{ id: string; url: string } | { error: string }> {
  const u = await kol(false);
  const { t } = await getT("th");
  const kind = String(form.get("kind")) as FileKind;
  const allowed = u.status === "active" ? KOL_KINDS : APPLICANT_KINDS;
  if (!allowed.includes(kind)) return { error: t("อัปโหลดไฟล์นี้ไม่ได้", "Can't upload this file") };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: t("เลือกไฟล์ก่อน", "Pick a file") };
  try {
    const id = await saveUpload(file, { kind, uploadedBy: u.id, personId: u.personId });
    return { id, url: fileUrl(id) ?? "" };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m.includes("10 MB")) return { error: t("ไฟล์ใหญ่เกิน 10 MB", "File is larger than 10 MB") };
    if (m.includes("images or PDF")) return { error: t("ใช้ได้เฉพาะรูปหรือ PDF", "Only images or PDF") };
    throw e;
  }
}

/** Only accept file ids this user uploaded (or that are already theirs). */
async function ownFiles(u: AuthUser, ids: (string | null | undefined)[], kinds: string[], alreadyOwned: string[] = []) {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return [];
  const rows = await withSystem({ userId: u.id }, (tx) =>
    tx
      .select({ id: files.id, by: files.uploadedBy, kind: files.kind })
      .from(files)
      .where(and(inArray(files.id, want), isNull(files.deletedAt))),
  );
  const ok = new Set(rows.filter((r) => kinds.includes(r.kind) && (r.by === u.id || alreadyOwned.includes(r.id))).map((r) => r.id));
  const bad = want.filter((x) => !ok.has(x));
  if (bad.length) throw new RuleError("File not found — upload it again");
  return want;
}

/* ───────────── K0 apply to join ───────────── */

export type ApplyInput = {
  nickname: string;
  igHandle: string;
  followers: string;
  tiktok: string;
  type: string;
  subtype: string;
  gender: string;
  age: string;
  phone: string;
  area: string;
  nightsPreferred: string;
  pastWork: string;
  referral: string;
  idNumber: string;
  igShot: string | null;
  photos: string[];
  declared20: boolean;
};

const intOrNull = (s: string) => {
  const n = parseInt(String(s ?? "").replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};
const textOrNull = (s: string | null | undefined, max = 300) => {
  const v = String(s ?? "").trim();
  return v ? v.slice(0, max) : null;
};

export async function submitApplication(input: ApplyInput): Promise<Result> {
  const u = await kol(false);
  const { t } = await getT("th");
  if (!input.nickname?.trim()) return { error: t("กรอกชื่อเล่น", "Enter your nickname") };
  if (!input.declared20) return { error: t("ต้องอายุ 20 ปีขึ้นไป และยินยอม PDPA", "You must be 20+ and accept PDPA") };
  const age = intOrNull(input.age);
  if (age !== null && age < 20) return { error: t("ต้องอายุ 20 ปีขึ้นไป", "You must be 20 or older") };
  const r = await attempt(async () => {
    const [prev] = await withSystem({ userId: u.id }, (tx) =>
      tx
        .select({ ig: joinApplications.igScreenshotFileId, photos: joinApplications.photoFileIds, idHash: joinApplications.idNumberHash })
        .from(joinApplications)
        .where(eq(joinApplications.userId, u.id))
        .orderBy(desc(joinApplications.createdAt))
        .limit(1),
    );
    const owned = [prev?.ig, ...(prev?.photos ?? [])].filter((x): x is string => !!x);
    const [ig] = await ownFiles(u, [input.igShot], ["ig_screenshot"], owned);
    const photos = await ownFiles(u, input.photos, ["person_photo"], owned);
    const idDigits = String(input.idNumber ?? "").replace(/\D/g, "");
    if (idDigits && idDigits.length !== 13) throw new RuleError(t("เลขบัตรประชาชนต้องมี 13 หลัก", "ID number must be 13 digits"));
    return submitJoinApplication(u, {
      nickname: input.nickname,
      igHandle: input.igHandle,
      followers: intOrNull(input.followers),
      tiktok: textOrNull(input.tiktok, 80),
      type: textOrNull(input.type, 40),
      subtype: textOrNull(input.subtype, 40),
      gender: textOrNull(input.gender, 20),
      age,
      phone: textOrNull(input.phone, 30),
      area: textOrNull(input.area, 120),
      nightsPreferred: textOrNull(input.nightsPreferred, 120),
      pastWork: textOrNull(input.pastWork, 500),
      referral: textOrNull(input.referral, 200),
      idNumberHash: idDigits ? sha256(idDigits) : (prev?.idHash ?? null),
      igScreenshotFileId: ig ?? "",
      photoFileIds: photos,
      declared20: input.declared20,
    });
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

/* ───────────── K1 onboarding ───────────── */

async function bumpStep(u: AuthUser, step: number) {
  await withAuth(async (tx) => {
    const [p] = await tx
      .select({ s: people.onboardingStep, st: people.onboardingStatus })
      .from(people)
      .where(eq(people.id, u.personId!));
    if (!p) return;
    await tx
      .update(people)
      .set({
        onboardingStep: Math.min(6, Math.max(p.s, step + 1)),
        onboardingStatus: p.st === "complete" ? "complete" : "in_progress",
      })
      .where(eq(people.id, u.personId!));
  });
}

async function activeKol() {
  const u = await kol(true);
  if (!u.personId) throw new RuleError("No profile linked yet — contact Full House");
  return u;
}

export type ProfileInput = {
  nickname: string;
  gender: string;
  birthYear: string;
  phone: string;
  email: string;
  area: string;
  tiktok: string;
};

/** Own people row (limited columns, RLS). Used by K1 step 1 and K7. */
export async function saveProfile(input: ProfileInput, opts: { step?: number } = {}): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    if (!input.nickname?.trim()) throw new RuleError(t("กรอกชื่อเล่น", "Enter your nickname"));
    let by = intOrNull(input.birthYear);
    if (by && by > 2400) by -= 543; // Buddhist-era year typed
    const thisYear = new Date().getUTCFullYear();
    if (by && (by < 1940 || by > thisYear)) throw new RuleError(t("ปีเกิดไม่ถูกต้อง", "Check your birth year"));
    if (by && thisYear - by < 20) throw new RuleError(t("ต้องอายุ 20 ปีขึ้นไป", "You must be 20 or older"));
    const email = textOrNull(input.email, 120);
    if (email && !z.string().email().safeParse(email).success) throw new RuleError(t("อีเมลไม่ถูกต้อง", "Check the email"));
    await withAuth((tx) =>
      tx
        .update(people)
        .set({
          nickname: input.nickname.trim().slice(0, 40),
          gender: textOrNull(input.gender, 20),
          birthYear: by,
          phone: textOrNull(input.phone, 30),
          email,
          area: textOrNull(input.area, 120),
          tiktok: textOrNull(input.tiktok, 80),
        })
        .where(eq(people.id, u.personId!)),
    );
    if (opts.step) await bumpStep(u, opts.step);
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

/** Replace the set of profile photos (keeps order). 3+ required. */
export async function savePhotos(fileIds: string[], opts: { step?: number } = {}): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    if (fileIds.length < 3) throw new RuleError(t("ต้องมีรูปอย่างน้อย 3 รูป", "Add 3 or more photos"));
    if (fileIds.length > 8) throw new RuleError(t("ได้สูงสุด 8 รูป", "Up to 8 photos"));
    const current = await withAuth((tx) =>
      tx
        .select({ id: personPhotos.id, fileId: personPhotos.fileId })
        .from(personPhotos)
        .where(and(eq(personPhotos.personId, u.personId!), isNull(personPhotos.deletedAt))),
    );
    const ids = await ownFiles(u, fileIds, ["person_photo"], current.map((c) => c.fileId));
    await withAuth(async (tx) => {
      const keep = new Set(ids);
      for (const c of current) if (!keep.has(c.fileId)) await tx.update(personPhotos).set({ deletedAt: new Date() }).where(eq(personPhotos.id, c.id));
      for (const [i, fid] of ids.entries()) {
        const row = current.find((c) => c.fileId === fid);
        if (row) await tx.update(personPhotos).set({ position: i }).where(eq(personPhotos.id, row.id));
        else await tx.insert(personPhotos).values({ personId: u.personId!, fileId: fid, position: i });
      }
    });
    if (opts.step) await bumpStep(u, opts.step);
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export type PayeeInput = {
  payeeType: "individual" | "company";
  legalName: string;
  taxId: string;
  address: string;
  bank: string;
  accountName: string;
  accountNo: string;
  promptPay: string;
  phone: string;
};

/**
 * Payee details, encrypted field by field. Under fh_kol the DB trigger flags
 * bank/tax changes as needs_review (founder checks before the next transfer).
 */
export async function savePayee(input: PayeeInput, opts: { step?: number; review?: boolean } = {}): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    const legalName = input.legalName?.trim();
    const taxId = String(input.taxId ?? "").replace(/\D/g, "");
    const accountNo = String(input.accountNo ?? "").replace(/\D/g, "");
    const promptPay = String(input.promptPay ?? "").replace(/\D/g, "");
    if (!legalName) throw new RuleError(t("กรอกชื่อตามบัตร", "Enter your legal name"));
    if (taxId.length !== 13) throw new RuleError(t("เลขผู้เสียภาษีต้องมี 13 หลัก", "Tax ID must be 13 digits"));
    if (!input.address?.trim()) throw new RuleError(t("กรอกที่อยู่ตามบัตร", "Enter your address"));
    if (!accountNo && !promptPay) throw new RuleError(t("กรอกเลขบัญชี หรือพร้อมเพย์", "Enter a bank account or PromptPay"));
    if (accountNo && (accountNo.length < 10 || accountNo.length > 15)) throw new RuleError(t("เลขบัญชีไม่ถูกต้อง", "Check the account number"));
    if (accountNo && !input.bank) throw new RuleError(t("เลือกธนาคาร", "Choose a bank"));
    if (promptPay && promptPay.length !== 10 && promptPay.length !== 13) throw new RuleError(t("พร้อมเพย์ต้องเป็นเบอร์ 10 หลัก หรือเลข 13 หลัก", "PromptPay must be a 10-digit phone or 13-digit ID"));
    const values = {
      payeeType: input.payeeType === "company" ? ("company" as const) : ("individual" as const),
      legalNameEnc: encrypt(legalName),
      taxIdEnc: encrypt(taxId),
      addressEnc: encrypt(input.address.trim()),
      bank: accountNo ? input.bank : null,
      accountNameEnc: encrypt(input.accountName?.trim() || legalName),
      accountNoEnc: encrypt(accountNo || null),
      accountLast4: last4(accountNo),
      promptPayEnc: encrypt(promptPay || null),
      promptPayLast4: last4(promptPay),
      phoneEnc: encrypt(String(input.phone ?? "").trim() || null),
    };
    await withAuth(async (tx) => {
      const [has] = await tx.select({ id: payees.personId }).from(payees).where(eq(payees.personId, u.personId!));
      if (has) await tx.update(payees).set({ ...values, updatedAt: new Date() }).where(eq(payees.personId, u.personId!));
      else await tx.insert(payees).values({ personId: u.personId!, ...values });
    });
    if (opts.review) {
      await withSystem({ userId: u.id }, async (tx) =>
        notifyUsers(tx, await founderIds(tx), {
          kind: "payee_review",
          title: `Bank details changed · ${u.name} — review before the next transfer`,
          link: `/admin/people/${u.personId}`,
        }),
      );
    }
    if (opts.step) await bumpStep(u, opts.step);
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

/** ID card copy / bank book copy. */
export async function saveDocuments(input: { idCopy?: string | null; bankBook?: string | null }, opts: { step?: number; require?: boolean } = {}): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    const [cur] = await withAuth((tx) =>
      tx.select({ id: payees.idCopyFileId, bank: payees.bankBookFileId }).from(payees).where(eq(payees.personId, u.personId!)),
    );
    const owned = [cur?.id, cur?.bank].filter((x): x is string => !!x);
    if (input.idCopy) await ownFiles(u, [input.idCopy], ["id_copy"], owned);
    if (input.bankBook) await ownFiles(u, [input.bankBook], ["bank_book"], owned);
    const idCopy = input.idCopy ?? cur?.id ?? null;
    const bankBook = input.bankBook ?? cur?.bank ?? null;
    if (opts.require && (!idCopy || !bankBook)) throw new RuleError(t("อัปโหลดเอกสารให้ครบ 2 ไฟล์", "Upload both documents"));
    await withAuth(async (tx) => {
      if (cur) await tx.update(payees).set({ idCopyFileId: idCopy, bankBookFileId: bankBook, updatedAt: new Date() }).where(eq(payees.personId, u.personId!));
      else await tx.insert(payees).values({ personId: u.personId!, idCopyFileId: idCopy, bankBookFileId: bankBook });
    });
    if (opts.step) await bumpStep(u, opts.step);
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function confirm20(ok: boolean): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    if (!ok) throw new RuleError(t("ต้องยืนยันว่าอายุ 20 ปีขึ้นไป", "Confirm you are 20 or older"));
    await withAuth((tx) => tx.update(people).set({ verified20: true }).where(eq(people.id, u.personId!)));
    await bumpStep(u, 5);
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

async function noticeVersion() {
  const [s] = await withSystem({ userId: null }, (tx) => tx.select({ v: settings.kolNoticeVersion }).from(settings).where(eq(settings.id, 1)));
  return s?.v ?? "2026-10";
}

/** Step 6: PDPA, photo sharing with venues, KOL Notice → onboarding complete. */
export async function finishOnboarding(input: { pdpa: boolean; photos: boolean; notice: boolean }): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    if (!input.pdpa || !input.photos || !input.notice) throw new RuleError(t("ยอมรับให้ครบทั้ง 3 ข้อ", "Accept all three"));
    const version = await noticeVersion();
    const missing = await withAuth(async (tx) => {
      const [p] = await tx.select({ v20: people.verified20 }).from(people).where(eq(people.id, u.personId!));
      const [y] = await tx
        .select({ name: payees.legalNameEnc, tax: payees.taxIdEnc, acct: payees.accountNoEnc, pp: payees.promptPayEnc, id: payees.idCopyFileId, bb: payees.bankBookFileId })
        .from(payees)
        .where(eq(payees.personId, u.personId!));
      const photos = await tx.select({ id: personPhotos.id }).from(personPhotos).where(and(eq(personPhotos.personId, u.personId!), isNull(personPhotos.deletedAt)));
      const m: string[] = [];
      if (photos.length < 3) m.push(t("รูป", "photos"));
      if (!y?.name || !y?.tax || (!y?.acct && !y?.pp)) m.push(t("ข้อมูลรับเงิน", "payment details"));
      if (!y?.id || !y?.bb) m.push(t("เอกสาร", "documents"));
      if (!p?.v20) m.push("20+");
      return m;
    });
    if (missing.length) throw new RuleError(t(`ยังขาด: ${missing.join(", ")}`, `Still missing: ${missing.join(", ")}`));
    await withAuth(async (tx) => {
      const have = await tx
        .select({ kind: consents.kind, version: consents.version })
        .from(consents)
        .where(and(eq(consents.personId, u.personId!), isNull(consents.withdrawnAt)));
      const rows: { personId: string; kind: "pdpa" | "photo_sharing" | "kol_notice"; version: string | null }[] = [];
      if (!have.some((c) => c.kind === "pdpa")) rows.push({ personId: u.personId!, kind: "pdpa", version: null });
      if (!have.some((c) => c.kind === "photo_sharing")) rows.push({ personId: u.personId!, kind: "photo_sharing", version: null });
      if (!have.some((c) => c.kind === "kol_notice" && c.version === version)) rows.push({ personId: u.personId!, kind: "kol_notice", version });
      if (rows.length) await tx.insert(consents).values(rows);
      await tx.update(people).set({ onboardingStatus: "complete", onboardingStep: 6 }).where(eq(people.id, u.personId!));
    });
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

/** A new KOL Notice version → accept again (home banner, profile). */
export async function acceptKolNotice(): Promise<Result> {
  const u = await activeKol();
  const version = await noticeVersion();
  await withAuth(async (tx) => {
    const [have] = await tx
      .select({ id: consents.id })
      .from(consents)
      .where(and(eq(consents.personId, u.personId!), eq(consents.kind, "kol_notice"), eq(consents.version, version), isNull(consents.withdrawnAt)));
    if (!have) await tx.insert(consents).values({ personId: u.personId!, kind: "kol_notice", version });
  });
  refresh();
  return { ok: true };
}

/* ───────────── K2 offers ───────────── */

export async function acceptOffer(bookingId: string) {
  const u = await kol(true);
  const r = await attempt(() => kolAccept(u, bookingId));
  refresh();
  return r;
}

export async function declineOffer(bookingId: string) {
  const u = await kol(true);
  const r = await attempt(() => declineBooking(u, bookingId, "KOL not available"));
  refresh();
  return r;
}

export async function undoOffer(bookingId: string, answered: "yes" | "no") {
  const u = await kol(true);
  const r = await attempt(() => (answered === "yes" ? undoConfirm(u, bookingId) : undoDecline(u, bookingId)));
  refresh();
  return r;
}

export async function markNotificationsRead(): Promise<Result> {
  await kol(true);
  await withAuth((tx, u) => tx.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, u.id), isNull(notifications.readAt))));
  refresh();
  return { ok: true };
}

/* ───────────── K8 open nights ───────────── */

export type NightPick = {
  venueNightId: string;
  pax: number;
  guests: { nickname: string; igHandle: string; photoFileId: string | null }[];
};

export async function applyNights(picks: NightPick[]): Promise<{ error?: string; ok?: boolean; failed?: { venueNightId: string; error: string }[] }> {
  const u = await kol(true);
  const { t } = await getT("th");
  if (!picks.length) return { error: t("เลือกคืนก่อน", "Pick a night first") };
  const failed: { venueNightId: string; error: string }[] = [];
  for (const p of picks.slice(0, 14)) {
    const r = await attempt(async () => {
      const pax = Math.max(1, Math.min(6, Math.round(p.pax)));
      const guests = (p.guests ?? []).slice(0, pax - 1);
      if (guests.length < pax - 1 || guests.some((g) => !g.photoFileId))
        throw new RuleError(t("เพิ่มรูปคนที่มาด้วยให้ครบ", "Add a photo for every guest"));
      await ownFiles(u, guests.map((g) => g.photoFileId), ["guest_photo"]);
      return applyToNight(u, p.venueNightId, {
        pax,
        guests: guests.map((g) => ({ nickname: textOrNull(g.nickname, 40), igHandle: textOrNull(g.igHandle, 40), photoFileId: g.photoFileId })),
      });
    });
    if (r && "error" in r) failed.push({ venueNightId: p.venueNightId, error: r.error });
  }
  refresh();
  if (failed.length) return { error: failed[0].error, failed };
  return { ok: true };
}

export async function withdrawApplication(appId: string) {
  const u = await kol(true);
  const r = await attempt(() => withdrawNightApplication(u, appId));
  refresh();
  return r;
}

/* ───────────── K4 content ───────────── */

export async function addContentPost(input: { bookingId: string; url: string; platform: string; screenshotFileId: string | null }): Promise<Result> {
  const { t } = await getT("th");
  const r = await attempt(async () => {
    const u = await activeKol();
    let url = String(input.url ?? "").trim();
    if (!url) throw new RuleError(t("วางลิงก์โพสต์", "Paste the post link"));
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    let host = "";
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      throw new RuleError(t("ลิงก์ไม่ถูกต้อง", "That link doesn't look right"));
    }
    const platform = host.includes("instagram") ? "instagram" : host.includes("tiktok") ? "tiktok" : (["instagram", "tiktok"].includes(input.platform) ? input.platform : "other");
    if (input.screenshotFileId) await ownFiles(u, [input.screenshotFileId], ["content"]);
    await withAuth(async (tx) => {
      const [b] = await tx.select({ id: bookings.id, status: bookings.status }).from(bookings).where(eq(bookings.id, input.bookingId));
      if (!b) throw new RuleError(t("ไม่พบงานนี้", "Booking not found"));
      if (b.status !== "attended" && b.status !== "disputed") throw new RuleError(t("ส่งลิงก์ได้หลังจบคืนที่ไปแล้ว", "Add links after a night you attended"));
      await tx.insert(contentPosts).values({
        bookingId: b.id,
        personId: u.personId!,
        url: url.slice(0, 500),
        platform,
        postedAt: new Date(),
        screenshotFileId: input.screenshotFileId ?? null,
        createdBy: u.id,
      });
    });
  });
  if (r && "error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

/* ───────────── K7 profile ───────────── */

export type PayeeDetails = {
  payeeType: "individual" | "company";
  legalName: string;
  taxId: string;
  address: string;
  bank: string;
  accountName: string;
  accountNo: string;
  promptPay: string;
  phone: string;
};

/** Decrypt the KOL's own payee details on request — every view is logged. */
export async function revealPayee(): Promise<PayeeDetails | { error: string }> {
  const u = await activeKol();
  return withAuth(async (tx) => {
    const [y] = await tx
      .select({
        payeeType: payees.payeeType,
        legalNameEnc: payees.legalNameEnc,
        taxIdEnc: payees.taxIdEnc,
        addressEnc: payees.addressEnc,
        bank: payees.bank,
        accountNameEnc: payees.accountNameEnc,
        accountNoEnc: payees.accountNoEnc,
        promptPayEnc: payees.promptPayEnc,
        phoneEnc: payees.phoneEnc,
      })
      .from(payees)
      .where(eq(payees.personId, u.personId!));
    if (!y) return { error: "No payment details yet" };
    await logSensitiveView(tx, u.id, u.personId!, "view_payee");
    return {
      payeeType: y.payeeType,
      legalName: decrypt(y.legalNameEnc) ?? "",
      taxId: decrypt(y.taxIdEnc) ?? "",
      address: decrypt(y.addressEnc) ?? "",
      bank: y.bank ?? "",
      accountName: decrypt(y.accountNameEnc) ?? "",
      accountNo: decrypt(y.accountNoEnc) ?? "",
      promptPay: decrypt(y.promptPayEnc) ?? "",
      phone: decrypt(y.phoneEnc) ?? "",
    };
  });
}

/** PDPA deletion request → founders handle it (payment and tax records are kept by law). */
export async function requestDeletion(): Promise<Result> {
  const u = await activeKol();
  await withSystem({ userId: u.id }, async (tx) =>
    notifyUsers(tx, await founderIds(tx), {
      kind: "deletion_request",
      title: `Deletion request · ${u.name}`,
      body: "Anonymise profile, photos and contact; keep payment and tax records.",
      link: `/admin/people/${u.personId}`,
    }),
  );
  return { ok: true };
}
