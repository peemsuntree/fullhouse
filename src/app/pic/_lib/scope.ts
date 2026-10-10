import "server-only";
import { cookies } from "next/headers";
import { and, asc, eq, isNull } from "drizzle-orm";
import { venues } from "@/db/schema";
import type { Tx } from "@/db";
import type { AuthUser } from "@/server/auth";

/**
 * "My venues" = venues where pic_user_id = me. Founders acting as PIC see their
 * own venues by default and can switch to all venues (cookie, see setPicScope).
 */
export const SCOPE_COOKIE = "fh_pic_scope";

export async function scopeAll(u: AuthUser): Promise<boolean> {
  if (u.role !== "founder") return false;
  return (await cookies()).get(SCOPE_COOKIE)?.value === "all";
}

export type MyVenue = {
  id: string;
  name: string;
  area: string | null;
  defaultCheckIn: string;
  defaultCheckOut: string;
  picUserId: string | null;
};

export async function myVenues(tx: Tx, u: AuthUser, all: boolean): Promise<MyVenue[]> {
  const cols = {
    id: venues.id,
    name: venues.name,
    area: venues.area,
    defaultCheckIn: venues.defaultCheckIn,
    defaultCheckOut: venues.defaultCheckOut,
    picUserId: venues.picUserId,
  };
  return tx
    .select(cols)
    .from(venues)
    .where(all ? isNull(venues.deletedAt) : and(isNull(venues.deletedAt), eq(venues.picUserId, u.id)))
    .orderBy(asc(venues.name));
}
