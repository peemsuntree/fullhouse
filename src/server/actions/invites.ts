import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { invites, users, venues } from "@/db/schema";
import { withSystem } from "@/db";
import type { AppRole, AuthUser } from "@/server/auth";
import { RuleError } from "@/server/domain/errors";
import { randomToken, sha256 } from "@/server/crypto";
import { sendEmail } from "@/server/mailer";

/**
 * Invites (S2). Server-only helpers — NOT server actions, so they can't be
 * called from the browser. Wrap `createInvite` in your own "use server" action
 * (venue team V9, founder settings) and pass the signed-in user as `invitedBy`.
 *
 *   const { url } = await createInvite({ email, name, role: "venue", venueId, venueRole: "manager", invitedBy: u });
 *
 * Rules: founders can invite anyone; PICs invite KOLs from the roster; venue owners only to their own venue with role "venue".
 * The invite link is valid 7 days. An `invited` users row is created (or refreshed)
 * so Google / LINE sign-in can link by email; accepting at /invite/<token> sets a password.
 */

export type VenueRole = "owner" | "manager" | "front_of_house";

export type InviteInput = {
  email: string;
  name?: string | null;
  role: AppRole;
  venueId?: string | null;
  venueRole?: VenueRole | null;
  personId?: string | null;
  alsoPic?: boolean;
  /** the signed-in user (preferred) or their user id */
  invitedBy: AuthUser | string;
};

const INVITE_DAYS = 7;

export function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3456").replace(/\/$/, "");
}

export async function createInvite(input: InviteInput): Promise<{ token: string; url: string; inviteId: string; expiresAt: Date }> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RuleError("Enter a valid email");
  const role = input.role;
  const venueId = role === "venue" ? (input.venueId ?? null) : null;
  const venueRole = role === "venue" ? (input.venueRole ?? "manager") : null;
  if (role === "venue" && !venueId) throw new RuleError("Pick the venue");

  const result = await withSystem({ userId: typeof input.invitedBy === "string" ? input.invitedBy : input.invitedBy.id }, async (tx) => {
    // who is inviting (re-read from the DB — never trust the caller's copy)
    const inviterId = typeof input.invitedBy === "string" ? input.invitedBy : input.invitedBy.id;
    const [inviter] = await tx
      .select({ id: users.id, role: users.role, venueId: users.venueId, venueRole: users.venueRole, status: users.status })
      .from(users)
      .where(and(eq(users.id, inviterId), isNull(users.deletedAt)));
    if (!inviter || inviter.status !== "active") throw new RuleError("You can't send invites.");
    const isFounder = inviter.role === "founder";
    const isOwner = inviter.role === "venue" && inviter.venueRole === "owner";
    const isPic = inviter.role === "pic";
    if (!isFounder) {
      if (isPic) {
        // PICs invite KOLs they added to the roster (P8) to onboard
        if (role !== "kol" || !input.personId) throw new RuleError("PICs can only invite KOLs from the roster.");
      } else if (!isOwner) throw new RuleError("Only founders, PICs and venue owners can invite.");
      else if (role !== "venue" || venueId !== inviter.venueId) throw new RuleError("Venue owners can only invite people to their own venue.");
    }
    if (venueId) {
      const [v] = await tx.select({ id: venues.id }).from(venues).where(and(eq(venues.id, venueId), isNull(venues.deletedAt)));
      if (!v) throw new RuleError("Venue not found");
    }

    // existing account with this email?
    const [existing] = await tx
      .select({ id: users.id, status: users.status, role: users.role })
      .from(users)
      .where(and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt)))
      .limit(1);
    const pendingKol = existing?.status === "pending" && existing.role === "kol" && role === "kol";
    if (existing && existing.status !== "invited" && !pendingKol) throw new RuleError("This email already has a Full House account.");

    const values = {
      name: input.name?.trim() || email.split("@")[0],
      role,
      alsoPic: role === "founder" ? !!input.alsoPic : false,
      venueId,
      venueRole,
      personId: input.personId ?? null,
      invitedBy: inviter.id,
      locale: role === "kol" || role === "pic" ? "th" : "en",
    };
    if (existing) {
      await tx.update(users).set({ ...values, status: pendingKol ? "pending" : "invited" }).where(eq(users.id, existing.id));
    } else {
      await tx.insert(users).values({ email, status: "invited", ...values });
    }

    // one open invite per email — older links stop working
    await tx
      .update(invites)
      .set({ revokedAt: new Date() })
      .where(and(sql`lower(${invites.email}) = ${email}`, isNull(invites.acceptedAt), isNull(invites.revokedAt)));

    const token = randomToken();
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
    const [row] = await tx
      .insert(invites)
      .values({
        tokenHash: sha256(token),
        email,
        name: input.name?.trim() || null,
        role,
        alsoPic: values.alsoPic,
        venueId,
        venueRole,
        personId: values.personId,
        invitedBy: inviter.id,
        expiresAt,
      })
      .returning({ id: invites.id });
    const url = `${appUrl()}/invite/${token}`;
    return { token, url, inviteId: row.id, expiresAt };
  });
  // the link goes straight to the invitee (console in dev); it's also shown to the inviter to share on LINE
  const th = role === "kol" || role === "pic";
  await sendEmail(
    email,
    th ? "คำเชิญเข้าร่วม Full House" : "You're invited to Full House",
    `${th ? "เปิดลิงก์นี้เพื่อเข้าร่วม (ใช้ได้ 7 วัน)" : "Open this link to join (valid for 7 days)"}:\n${result.url}`,
  );
  return result;
}

/** What the invitee sees on S2 under "Your role". */
export function roleDescription(role: AppRole, venueRole: VenueRole | null, t: (th: string, en: string) => string) {
  if (role === "venue") {
    if (venueRole === "owner")
      return t("ทุกอย่างของร้าน: สล็อต picks ใบแจ้งหนี้ รายงาน และเชิญทีมของคุณ", "Everything for your venue: slots, picks, invoices, reports — and invite your team.");
    if (venueRole === "front_of_house")
      return t("รายชื่อแขกคืนนี้ที่หน้าประตู: เช็คอินและเช็คเอาท์ ไม่เห็นราคา", "Tonight's guest list at the door: check guests in and out. No prices.");
    return t("ตั้งสล็อต เลือก KOL จาก shortlist ของ Full House ให้คะแนนคืนนั้น ดูใบแจ้งหนี้", "Set open slots, pick KOLs from Full House shortlists, rate nights, see invoices.");
  }
  if (role === "pic") return t("ยืนยัน picks กับ KOL เช็คอิน สร้าง shortlist และดู KPI ของคุณ", "Confirm picks with KOLs, run check-in, build shortlists, track your KPI.");
  if (role === "founder") return t("ทุกอย่าง: รายชื่อ shortlist บิล จ่ายเงิน ภาษี และการตั้งค่า", "Everything: roster, shortlists, billing, pay run, tax and settings.");
  if (role === "accountant") return t("ดูข้อมูลการเงินและส่งออก CSV (อ่านอย่างเดียว)", "Read-only finance and CSV exports.");
  return t("รับงานจากร้านในกรุงเทพ ดูบรีฟแต่ละคืน และรายได้ของคุณ", "Get offers from Bangkok venues, see your night briefs and your pay.");
}

export function roleLabel(role: AppRole, venueRole: VenueRole | null, t: (th: string, en: string) => string) {
  if (role === "venue") return venueRole === "owner" ? t("เจ้าของ", "Owner") : venueRole === "front_of_house" ? t("หน้าประตู", "Front of house") : t("ผู้จัดการ", "Manager");
  if (role === "pic") return "PIC";
  if (role === "founder") return "Founder";
  if (role === "accountant") return t("นักบัญชี", "Accountant");
  return "KOL";
}

/** Look up an open invite by its raw token (not expired, accepted or revoked). */
export async function findOpenInvite(token: string) {
  if (!token || token.length < 20 || token.length > 200) return null;
  const inviter = alias(users, "inviter");
  const [r] = await withSystem({ userId: null }, (tx) =>
    tx
      .select({
        id: invites.id,
        email: invites.email,
        name: invites.name,
        role: invites.role,
        alsoPic: invites.alsoPic,
        venueId: invites.venueId,
        venueRole: invites.venueRole,
        personId: invites.personId,
        invitedBy: invites.invitedBy,
        venueName: venues.name,
        inviterName: inviter.name,
        inviterRole: inviter.role,
        inviterVenueRole: inviter.venueRole,
      })
      .from(invites)
      .leftJoin(venues, eq(venues.id, invites.venueId))
      .leftJoin(inviter, eq(inviter.id, invites.invitedBy))
      .where(and(eq(invites.tokenHash, sha256(token)), gt(invites.expiresAt, new Date()), isNull(invites.acceptedAt), isNull(invites.revokedAt)))
      .limit(1),
  );
  return r ?? null;
}

export type OpenInvite = NonNullable<Awaited<ReturnType<typeof findOpenInvite>>>;
