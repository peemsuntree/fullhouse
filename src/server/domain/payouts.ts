import "server-only";
import type { Tx } from "@/db";

/**
 * Payouts (one per KOL per night, released when the night locks) live here.
 * OWNED BY THE MONEY BUILD — see docs/BUILD.md. Contract used by bookings.ts:
 *
 * onAttendanceChanged(tx, bookingId, actorId)
 *   Called after a booking's status changes once its night has locked
 *   (dispute decided, founder/PIC correction). If the night's payout for that
 *   person is already paid, create an adjustment payout (top-up when underpaid;
 *   a negative adjustment that comes off the next payout when overpaid).
 *   If not yet paid, rebuild that person's payout for the night.
 */
export async function onAttendanceChanged(tx: Tx, bookingId: string, actorId: string): Promise<void> {
  void tx;
  void bookingId;
  void actorId;
}
