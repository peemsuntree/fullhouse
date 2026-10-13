"use server";
/**
 * Venue portal actions (owners + managers). Writes go through the domain
 * functions; simple own-row writes (WHT certificate, team, invites) use
 * withAuth so grants + RLS guard them.
 */
import { revalidatePath } from "next/cache";
import { forbidden, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { invites, invoices, users, venueWhtCerts } from "@/db/schema";
import { requireUser, withAuth, type AuthUser } from "@/server/auth";
import { attempt, RuleError } from "@/server/domain/errors";
import { applyPattern, resetNightToPattern, setNight, setPattern } from "@/server/domain/nights";
import { PASS_REASONS, sendPicks, venueDecide } from "@/server/domain/shortlists";
import { cancelBooking, checkOut, markDoor, rateBooking, undoDoorMark } from "@/server/domain/bookings";
import { saveUpload } from "@/server/files";
import { randomToken, sha256 } from "@/server/crypto";
import { addDays, bkkToday } from "@/lib/time";

type Mgr = AuthUser & { venueId: string };

async function manager(): Promise<Mgr> {
  const u = await requireUser({ roles: ["venue"] });
  if (u.venueRole === "front_of_house") redirect("/door");
  if ((u.venueRole !== "owner" && u.venueRole !== "manager") || !u.venueId) forbidden();
  return u as Mgr;
}

const done = () => revalidatePath("/venue", "layout");

const Night = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Bad date");
const Uuid = z.string().uuid();
const Time = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "Use HH:MM")
  .nullable();

function parse<T>(schema: z.ZodType<T>, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) throw new RuleError(r.error.issues[0]?.message ?? "Check the form");
  return r.data;
}

/* ───────────── open slots (V1, V10) ───────────── */

export async function setNightSlots(night: string, slots: number) {
  return attempt(async () => {
    const u = await manager();
    const n = parse(Night, night);
    const s = parse(z.number().int().min(0).max(200), slots);
    await setNight(u, u.venueId, n, { openSlots: s, closed: false });
    done();
    return { ok: true as const };
  });
}

export async function saveNightDetails(night: string, input: { checkIn: string | null; checkOut: string | null; dressCode: string | null }) {
  return attempt(async () => {
    const u = await manager();
    const n = parse(Night, night);
    const d = parse(z.object({ checkIn: Time, checkOut: Time, dressCode: z.string().max(300).nullable() }), input);
    await setNight(u, u.venueId, n, {
      checkIn: d.checkIn || null,
      checkOut: d.checkOut || null,
      dressCode: d.dressCode?.trim() || null,
    });
    done();
    return { ok: true as const };
  });
}

/** Close a night, or reopen it with `slots`. */
export async function setNightClosed(night: string, closed: boolean, slots?: number) {
  return attempt(async () => {
    const u = await manager();
    const n = parse(Night, night);
    if (closed) await setNight(u, u.venueId, n, { closed: true });
    else await setNight(u, u.venueId, n, { closed: false, openSlots: parse(z.number().int().min(0).max(200), slots ?? 0) });
    done();
    return { ok: true as const };
  });
}

export async function backToPattern(night: string) {
  return attempt(async () => {
    const u = await manager();
    await resetNightToPattern(u, u.venueId, parse(Night, night));
    done();
    return { ok: true as const };
  });
}

export async function savePatternDay(dow: number, slots: number, checkIn: string | null, checkOut: string | null) {
  return attempt(async () => {
    const u = await manager();
    const d = parse(z.number().int().min(0).max(6), dow);
    const s = parse(z.number().int().min(0).max(200), slots);
    await setPattern(u, u.venueId, d, s, parse(Time, checkIn || null), parse(Time, checkOut || null));
    done();
    return { ok: true as const };
  });
}

export async function applyPatternRange(from: string, to: string) {
  return attempt(async () => {
    const u = await manager();
    const f = parse(Night, from);
    const t = parse(Night, to);
    const max = addDays(bkkToday(), 62);
    const filled = await applyPattern(u, u.venueId, f, t > max ? max : t);
    done();
    return { filled };
  });
}

/* ───────────── shortlist (V2, V3) ───────────── */

export async function decideItem(itemId: string, decision: "picked" | "passed" | null, reason?: string, note?: string) {
  return attempt(async () => {
    const u = await manager();
    const id = parse(Uuid, itemId);
    const d = parse(z.enum(["picked", "passed"]).nullable(), decision);
    const pass =
      d === "passed"
        ? { reason: parse(z.enum(PASS_REASONS), reason), note: parse(z.string().max(500).optional(), note)?.trim() || null }
        : undefined;
    await venueDecide(u, id, d, pass);
    done();
    return { ok: true as const };
  });
}

export async function sendPicksForNight(venueNightId: string) {
  return attempt(async () => {
    const u = await manager();
    const r = await sendPicks(u, parse(Uuid, venueNightId));
    done();
    return { sent: r.created.length, overBudget: r.overBudget };
  });
}

/* ───────────── requests (V4) ───────────── */

export async function cancelRequest(bookingId: string) {
  return attempt(async () => {
    const u = await manager();
    await cancelBooking(u, parse(Uuid, bookingId), "Cancelled by the venue");
    done();
    return { ok: true as const };
  });
}

/* ───────────── check-in (V5) ───────────── */

export async function doorMark(bookingId: string, mark: "attended" | "no_show") {
  return attempt(async () => {
    const u = await manager();
    await markDoor(u, parse(Uuid, bookingId), parse(z.enum(["attended", "no_show"]), mark));
    done();
    return { ok: true as const };
  });
}

export async function doorCheckOut(bookingId: string) {
  return attempt(async () => {
    const u = await manager();
    await checkOut(u, parse(Uuid, bookingId));
    done();
    return { ok: true as const };
  });
}

export async function doorUndo(bookingId: string) {
  return attempt(async () => {
    const u = await manager();
    await undoDoorMark(u, parse(Uuid, bookingId));
    done();
    return { ok: true as const };
  });
}

/* ───────────── ratings (V6) ───────────── */

export async function saveRatings(list: { bookingId: string; rating: number; comment: string | null }[]) {
  return attempt(async () => {
    const u = await manager();
    const rows = parse(
      z
        .array(z.object({ bookingId: Uuid, rating: z.number().int().min(1).max(5), comment: z.string().max(500).nullable() }))
        .max(100),
      list,
    );
    for (const r of rows) await rateBooking(u, r.bookingId, r.rating, r.comment?.trim() || null);
    done();
    return { saved: rows.length };
  });
}

/* ───────────── invoices (V7) ───────────── */

/** Upload the venue's 3% WHT certificate (50 ทวิ) for an invoice. */
export async function uploadWhtCert(form: FormData) {
  return attempt(async () => {
    const u = await manager();
    const invoiceId = parse(Uuid, form.get("invoiceId"));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new RuleError("Choose a file (photo or PDF)");
    // the invoice must be one this venue can see (RLS: own venue, issued)
    const [inv] = await withAuth((tx) =>
      tx.select({ id: invoices.id, wht: invoices.wht, status: invoices.status }).from(invoices).where(eq(invoices.id, invoiceId)),
    );
    if (!inv) throw new RuleError("Invoice not found");
    if (inv.status === "void") throw new RuleError("This invoice was voided");
    let fileId: string;
    try {
      fileId = await saveUpload(file, { kind: "wht_cert", uploadedBy: u.id, venueId: u.venueId });
    } catch (e) {
      throw new RuleError(e instanceof Error ? e.message : "Upload failed");
    }
    await withAuth(async (tx) => {
      const [cert] = await tx
        .select({ id: venueWhtCerts.id })
        .from(venueWhtCerts)
        .where(and(eq(venueWhtCerts.invoiceId, invoiceId), eq(venueWhtCerts.venueId, u.venueId)));
      if (cert) {
        await tx.update(venueWhtCerts).set({ fileId, receivedAt: bkkToday(), uploadedBy: u.id }).where(eq(venueWhtCerts.id, cert.id));
      } else {
        await tx.insert(venueWhtCerts).values({ venueId: u.venueId, invoiceId, amount: inv.wht, fileId, receivedAt: bkkToday(), uploadedBy: u.id });
      }
    });
    done();
    return { ok: true as const };
  });
}

/* ───────────── team (V9, owner only) ───────────── */

async function owner(): Promise<Mgr> {
  const u = await manager();
  if (u.venueRole !== "owner") throw new RuleError("Only the venue owner can manage the team.");
  return u;
}

const VenueRole = z.enum(["owner", "manager", "front_of_house"]);

export async function inviteTeamMember(input: { email: string; name?: string; role: string }) {
  return attempt(async () => {
    const u = await owner();
    const d = parse(
      z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email"), name: z.string().trim().max(80).optional(), role: VenueRole }),
      input,
    );
    const token = randomToken();
    await withAuth(async (tx) => {
      const team = await tx
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(and(eq(users.venueId, u.venueId), isNull(users.deletedAt)));
      if (team.some((t) => (t.email ?? "").toLowerCase() === d.email)) throw new RuleError("Already on your team");
      // a new invite replaces any open one for the same email
      const open = await tx
        .select({ id: invites.id, email: invites.email })
        .from(invites)
        .where(and(eq(invites.venueId, u.venueId), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
      for (const o of open.filter((o) => o.email.toLowerCase() === d.email)) {
        await tx.update(invites).set({ revokedAt: new Date() }).where(eq(invites.id, o.id));
      }
      await tx.insert(invites).values({
        tokenHash: sha256(token),
        email: d.email,
        name: d.name || null,
        role: "venue",
        venueId: u.venueId,
        venueRole: d.role,
        invitedBy: u.id,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      });
    });
    done();
    const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
    return { link: `${base}/invite/${token}` };
  });
}

export async function revokeInvite(inviteId: string) {
  return attempt(async () => {
    await owner();
    const id = parse(Uuid, inviteId);
    await withAuth((tx) => tx.update(invites).set({ revokedAt: new Date() }).where(eq(invites.id, id)));
    done();
    return { ok: true as const };
  });
}

export async function changeTeamRole(userId: string, role: string) {
  return attempt(async () => {
    const u = await owner();
    const id = parse(Uuid, userId);
    const r = parse(VenueRole, role);
    if (id === u.id) throw new RuleError("You can't change your own role.");
    await withAuth((tx) =>
      tx
        .update(users)
        .set({ venueRole: r })
        .where(and(eq(users.id, id), eq(users.venueId, u.venueId), isNull(users.deletedAt))),
    );
    done();
    return { ok: true as const };
  });
}

export async function removeTeamMember(userId: string) {
  return attempt(async () => {
    const u = await owner();
    const id = parse(Uuid, userId);
    if (id === u.id) throw new RuleError("You can't remove yourself.");
    await withAuth((tx) =>
      tx
        .update(users)
        .set({ status: "disabled", deletedAt: new Date() })
        .where(and(eq(users.id, id), eq(users.venueId, u.venueId), isNull(users.deletedAt))),
    );
    done();
    return { ok: true as const };
  });
}
