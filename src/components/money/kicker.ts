import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { venueNights } from "@/db/schema";
import type { Tx } from "@/db";
import type { PayRunRow } from "@/server/domain/payouts";
import { bkkToday, diffDays, fmtNight, fmtTime } from "@/lib/time";

/** "NIGHT FRI 9 OCT · LOCKED 04:00 · DUE TODAY" for the latest night with payouts open. */
export async function payRunKicker(tx: Tx, rows: PayRunRow[]) {
  const open = rows.filter((r) => r.status !== "paid" && r.kind !== "disputed").sort((a, b) => b.night.localeCompare(a.night));
  const r = open[0];
  if (!r) return "NOTHING DUE";
  const [lk] = await tx
    .select({ at: sql<string>`max(${venueNights.lockedAt})` })
    .from(venueNights)
    .where(and(eq(venueNights.night, r.night), sql`${venueNights.lockedAt} is not null`));
  const d = diffDays(r.payBy, bkkToday());
  const due = d === 0 ? "DUE TODAY" : d < 0 ? `DUE ${fmtNight(r.payBy, "en", { dow: false }).toUpperCase()} · OVERDUE` : `DUE ${fmtNight(r.payBy).toUpperCase()}`;
  const older = new Set(open.filter((x) => x.night !== r.night).map((x) => x.night)).size;
  return `NIGHT ${fmtNight(r.night).toUpperCase()} · LOCKED ${lk?.at ? fmtTime(lk.at) : "—"} · ${due}${older ? ` · +${older} EARLIER NIGHT${older > 1 ? "S" : ""} OPEN` : ""}`;
}
