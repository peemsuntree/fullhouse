"use server";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { requireUser, withAuth } from "@/server/auth";
import { attempt } from "@/server/domain/errors";
import { checkOut, markDoor, undoDoorMark } from "@/server/domain/bookings";
import { fileUrl } from "@/server/files";

/**
 * Front of house door actions (H1). Everything goes through the bookings
 * domain (markDoor / checkOut / undoDoorMark), which authorizes the venue user,
 * blocks changes after the night locks, and logs who did it.
 */

const Id = z.string().uuid();

async function door() {
  return requireUser({ roles: ["venue"] });
}

function done<T>(r: T) {
  revalidatePath("/door");
  return r;
}

export async function doorCheckIn(bookingId: string) {
  const u = await door();
  return done(await attempt(() => markDoor(u, Id.parse(bookingId), "attended")));
}

export async function doorNoShow(bookingId: string) {
  const u = await door();
  return done(await attempt(() => markDoor(u, Id.parse(bookingId), "no_show")));
}

const NoEntry = z.object({
  reason: z.enum(["face", "dress", "drunk", "id", "other"]),
  note: z.string().trim().max(500).optional().nullable(),
  blockHere: z.boolean(),
  reportForBlacklist: z.boolean(),
});

export async function doorNoEntry(bookingId: string, input: z.input<typeof NoEntry>) {
  const u = await door();
  const p = NoEntry.safeParse(input);
  if (!p.success) return { error: "Pick a reason" };
  const v = p.data;
  if (v.reason === "other" && !v.note) return { error: "Add a note for Full House" };
  // face / drunk always block at this venue (design: forced on)
  const blockHere = v.reason === "face" || v.reason === "drunk" ? true : v.blockHere;
  return done(
    await attempt(() =>
      markDoor(u, Id.parse(bookingId), "no_entry", {
        noEntry: { reason: v.reason, note: v.note || null, blockHere, reportForBlacklist: v.reportForBlacklist },
      }),
    ),
  );
}

export async function doorCheckOut(bookingId: string) {
  const u = await door();
  return done(await attempt(() => checkOut(u, Id.parse(bookingId))));
}

export async function doorUndo(bookingId: string) {
  const u = await door();
  return done(await attempt(() => undoDoorMark(u, Id.parse(bookingId))));
}

export type NotAllowedMatch = { personId: string; nickname: string; ig: string | null; photo: string | null };

/** H2: blacklist search at the door. Shows "Not allowed" — never the reason. */
export async function doorCheck(q: string): Promise<NotAllowedMatch[]> {
  await door();
  const query = (q ?? "").trim().slice(0, 60);
  if (query.length < 2) return [];
  return searchNotAllowed(query);
}

async function searchNotAllowed(query: string): Promise<NotAllowedMatch[]> {
  const rows = (await withAuth((tx) => tx.execute(sql`select person_id, nickname, ig_handle, photo_file_id from app.door_check(${query})`))) as unknown as {
    person_id: string;
    nickname: string;
    ig_handle: string | null;
    photo_file_id: string | null;
  }[];
  return rows.map((r) => ({ personId: r.person_id, nickname: r.nickname, ig: r.ig_handle, photo: fileUrl(r.photo_file_id, { watermark: true }) }));
}
