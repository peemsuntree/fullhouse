import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

/**
 * Gap-free counters, assigned once at issue and stored on the document:
 *   INV-<year>, RC-<year> (reset each calendar year), WHT-<BE year>.
 * Row lock via upsert ... returning keeps two issuers from taking the same number.
 */
export async function nextNumber(tx: Tx, key: string): Promise<number> {
  const rows = await tx.execute<{ last: number }>(sql`
    insert into number_sequences (key, last) values (${key}, 1)
    on conflict (key) do update set last = number_sequences.last + 1
    returning last`);
  return Number(rows[0].last);
}
