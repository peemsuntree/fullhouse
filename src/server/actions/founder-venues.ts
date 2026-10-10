"use server";
/**
 * F7 — venues (pipeline + profile). Founders have full grants; every change is
 * written to change_log by the DB trigger (reason passed where useful).
 */
import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { invites, users, venueContacts, venues } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { attempt, RuleError } from "@/server/domain/errors";
import { applyPattern, setPattern } from "@/server/domain/nights";
import { createInvite } from "@/server/actions/invites";
import { ALL_FIELDS, STAGES, type VenueKey } from "@/components/admin/venues/fields";
import { addDays, bkkToday } from "@/lib/time";

async function founder() {
  return requireUser({ roles: ["founder"] });
}

function refresh(venueId?: string) {
  revalidatePath("/admin/venues", "layout");
  if (venueId) revalidatePath(`/admin/venues/${venueId}`);
}

const STAGE_SET = new Set(STAGES.map((s) => s.value));
type Stage = (typeof venues.$inferInsert)["stage"];

export async function createVenue(name: string, area: string, stage: string) {
  await founder();
  const r = await attempt(async () => {
    const n = name.trim();
    if (n.length < 2) throw new RuleError("Enter the venue name.");
    if (!STAGE_SET.has(stage)) throw new RuleError("Pick a stage.");
    const [row] = await withAuth(
      (tx) => tx.insert(venues).values({ name: n, area: area.trim() || null, stage: stage as Stage }).returning({ id: venues.id }),
      { reason: "New venue" },
    );
    return { id: row.id };
  });
  refresh();
  return r;
}

function parseField(key: VenueKey, raw: FormDataEntryValue | null, all: FormData): unknown {
  const f = ALL_FIELDS.find((x) => x.key === key)!;
  const s = typeof raw === "string" ? raw.trim() : "";
  switch (f.kind) {
    case "text":
    case "textarea":
      if (f.required && !s) throw new RuleError(`${f.label} is required.`);
      if (key === "taxId" && s && !/^\d{13}$/.test(s.replace(/[\s-]/g, ""))) throw new RuleError("Tax ID must be 13 digits.");
      if (key === "taxId") return s.replace(/[\s-]/g, "") || null;
      if (key === "mapsUrl" && s && !/^https?:\/\//.test(s)) throw new RuleError("Maps URL must start with https://");
      if (key === "igHandle") return s.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "") || null;
      return s || (f.required ? s : null);
    case "int": {
      if (!s) return key === "termsDays" ? 7 : null;
      const n = Number(s);
      if (!Number.isInteger(n) || n < 0 || n > 100000) throw new RuleError(`${f.label} must be a whole number.`);
      return n;
    }
    case "money": {
      const c = s.replace(/[^\d.]/g, "");
      if (!c) return null;
      const n = Number(c);
      if (!Number.isFinite(n) || n < 0) throw new RuleError(`${f.label} must be an amount.`);
      return n.toFixed(2);
    }
    case "date":
      if (!s) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new RuleError(`${f.label} must be a date.`);
      return s;
    case "time":
      if (!/^\d{2}:\d{2}(:\d{2})?$/.test(s)) throw new RuleError(`${f.label} must be a time like 22:30.`);
      return s.slice(0, 5);
    case "bool":
      return s === "1" || s === "on" || s === "true";
    case "days":
      return all
        .getAll(key)
        .map((x) => Number(x))
        .filter((x) => Number.isInteger(x) && x >= 0 && x <= 6)
        .sort();
    case "select":
      if (key === "picUserId") return s || null;
      if (!f.options!.some((o) => o.value === s)) throw new RuleError(`Pick a ${f.label.toLowerCase()}.`);
      return s;
  }
}

/** Save one section of the venue profile. Only keys present in the form are written. */
export async function updateVenue(venueId: string, form: FormData) {
  await founder();
  const r = await attempt(async () => {
    const keys = (form.getAll("_keys") as string[]).filter((k) => ALL_FIELDS.some((f) => f.key === k)) as VenueKey[];
    if (!keys.length) throw new RuleError("Nothing to save.");
    const patch: Record<string, unknown> = {};
    for (const k of keys) patch[k] = parseField(k, form.get(k), form);
    if (patch.contractStart && patch.contractEnd && String(patch.contractEnd) < String(patch.contractStart))
      throw new RuleError("Contract end is before the start.");
    const reason = String(form.get("_reason") ?? "").trim() || null;
    await withAuth(
      (tx) =>
        tx
          .update(venues)
          .set({ ...(patch as Partial<typeof venues.$inferInsert>), updatedAt: new Date() })
          .where(eq(venues.id, venueId)),
      { reason: reason ?? "Venue profile" },
    );
    return { ok: true as const };
  });
  refresh(venueId);
  revalidatePath("/admin/shortlists", "layout");
  return r;
}

export async function setVenueStage(venueId: string, stage: string, reason?: string) {
  await founder();
  const r = await attempt(async () => {
    if (!STAGE_SET.has(stage)) throw new RuleError("Pick a stage.");
    await withAuth((tx) => tx.update(venues).set({ stage: stage as Stage, updatedAt: new Date() }).where(eq(venues.id, venueId)), {
      reason: reason?.trim() || "Pipeline stage",
    });
    return { ok: true as const };
  });
  refresh(venueId);
  return r;
}

/* ───────── contacts (one main) ───────── */

export async function addContact(
  venueId: string,
  c: { name: string; nickname?: string; role?: string; phone?: string; lineId?: string; email?: string; isMain?: boolean; isDecisionMaker?: boolean },
) {
  await founder();
  const r = await attempt(async () => {
    if (!c.name?.trim()) throw new RuleError("Enter the contact's name.");
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) throw new RuleError("Enter a valid email.");
    await withAuth(async (tx) => {
      const existing = await tx
        .select({ id: venueContacts.id })
        .from(venueContacts)
        .where(and(eq(venueContacts.venueId, venueId), isNull(venueContacts.deletedAt), eq(venueContacts.isMain, true)));
      const main = !!c.isMain || !existing.length;
      if (main && existing.length) await tx.update(venueContacts).set({ isMain: false }).where(and(eq(venueContacts.venueId, venueId), eq(venueContacts.isMain, true)));
      await tx.insert(venueContacts).values({
        venueId,
        name: c.name.trim(),
        nickname: c.nickname?.trim() || null,
        role: c.role?.trim() || null,
        phone: c.phone?.trim() || null,
        lineId: c.lineId?.trim() || null,
        email: c.email?.trim() || null,
        isMain: main,
        isDecisionMaker: !!c.isDecisionMaker,
      });
    }, { reason: "Venue contact" });
    return { ok: true as const };
  });
  refresh(venueId);
  return r;
}

export async function setMainContact(venueId: string, contactId: string) {
  await founder();
  const r = await attempt(async () => {
    await withAuth(async (tx) => {
      await tx.update(venueContacts).set({ isMain: false }).where(and(eq(venueContacts.venueId, venueId), eq(venueContacts.isMain, true)));
      await tx.update(venueContacts).set({ isMain: true }).where(and(eq(venueContacts.id, contactId), eq(venueContacts.venueId, venueId)));
    }, { reason: "Main contact" });
    return { ok: true as const };
  });
  refresh(venueId);
  return r;
}

export async function removeContact(venueId: string, contactId: string) {
  await founder();
  const r = await attempt(async () => {
    await withAuth(
      (tx) =>
        tx
          .update(venueContacts)
          .set({ deletedAt: new Date(), isMain: false })
          .where(and(eq(venueContacts.id, contactId), eq(venueContacts.venueId, venueId))),
      { reason: "Contact removed" },
    );
    return { ok: true as const };
  });
  refresh(venueId);
  return r;
}

/* ───────── venue users ───────── */

export async function inviteVenueUser(venueId: string, email: string, name: string, venueRole: string) {
  const u = await founder();
  const r = await attempt(async () => {
    if (!["owner", "manager", "front_of_house"].includes(venueRole)) throw new RuleError("Pick a role.");
    const inv = await createInvite({
      email,
      name: name || null,
      role: "venue",
      venueId,
      venueRole: venueRole as "owner" | "manager" | "front_of_house",
      invitedBy: u,
    });
    return { url: inv.url };
  });
  refresh(venueId);
  return r;
}

export async function revokeVenueInvite(venueId: string, inviteId: string) {
  await founder();
  const r = await attempt(async () => {
    await withAuth(
      async (tx) => {
        const [inv] = await tx
          .update(invites)
          .set({ revokedAt: new Date() })
          .where(and(eq(invites.id, inviteId), eq(invites.venueId, venueId), isNull(invites.acceptedAt)))
          .returning({ email: invites.email });
        // the placeholder account created with the invite can't sign in any more
        if (inv)
          await tx
            .update(users)
            .set({ status: "disabled", updatedAt: new Date() })
            .where(and(sql`lower(${users.email}) = ${inv.email.toLowerCase()}`, eq(users.venueId, venueId), eq(users.status, "invited")));
      },
      { reason: "Invite revoked" },
    );
    return { ok: true as const };
  });
  refresh(venueId);
  return r;
}

/** Turn a venue user's access off (or back on). Nothing is deleted. */
export async function setVenueUserActive(venueId: string, userId: string, active: boolean) {
  await founder();
  const r = await attempt(async () => {
    await withAuth(
      async (tx) => {
        if (active) {
          const [x] = await tx
            .select({ pw: users.passwordHash, g: users.googleSub, l: users.lineSub, last: users.lastSignInAt })
            .from(users)
            .where(and(eq(users.id, userId), eq(users.venueId, venueId)));
          if (x && !x.pw && !x.g && !x.l && !x.last) throw new RuleError("They never accepted the invite — send a new invite instead.");
        }
        return tx
          .update(users)
          .set({ status: active ? "active" : "disabled", updatedAt: new Date() })
          .where(and(eq(users.id, userId), eq(users.venueId, venueId), eq(users.role, "venue")));
      },
      { reason: active ? "Venue access restored" : "Venue access removed" },
    );
    return { ok: true as const };
  });
  refresh(venueId);
  return r;
}

/* ───────── slots: weekly pattern ───────── */

export async function saveVenuePattern(venueId: string, rows: { dow: number; slots: number; checkIn: string | null; checkOut: string | null }[], applyWeeks = 0) {
  const u = await founder();
  const r = await attempt(async () => {
    for (const row of rows) {
      const ci = row.checkIn && /^\d{2}:\d{2}$/.test(row.checkIn) ? row.checkIn : null;
      const co = row.checkOut && /^\d{2}:\d{2}$/.test(row.checkOut) ? row.checkOut : null;
      await setPattern(u, venueId, row.dow, Math.max(0, Math.floor(row.slots || 0)), ci, co);
    }
    let filled = 0;
    if (applyWeeks > 0) {
      const today = bkkToday();
      filled = await applyPattern(u, venueId, today, addDays(today, Math.min(applyWeeks, 8) * 7 - 1));
    }
    return { ok: true as const, filled };
  });
  refresh(venueId);
  revalidatePath("/admin/shortlists", "layout");
  revalidatePath("/admin/bookings");
  return r;
}
