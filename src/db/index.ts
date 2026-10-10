import "server-only";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

const g = globalThis as unknown as { __fhApp?: postgres.Sql; __fhSys?: postgres.Sql };

function client(url: string | undefined, name: string) {
  if (!url) throw new Error(`${name} is not set`);
  return postgres(url, { max: 10, idle_timeout: 20, prepare: false, onnotice: () => {} });
}

const appSql = (g.__fhApp ??= client(process.env.DATABASE_URL, "DATABASE_URL"));
const sysSql = (g.__fhSys ??= client(process.env.DATABASE_SYSTEM_URL, "DATABASE_SYSTEM_URL"));

/** Connection as fh_app — has NO privileges until withUser() sets a role. */
const appDb = drizzle(appSql, { schema });
/** Connection as fh_system — bypasses RLS. Only for auth internals, jobs and src/server/domain/*. */
const systemDb = drizzle(sysSql, { schema });

/** DB role for an app role (front of house gets its own, price-free role). */
export type DbRole = "fh_founder" | "fh_pic" | "fh_venue" | "fh_door" | "fh_kol" | "fh_accountant";

export type DbContext = {
  dbRole: DbRole;
  userId: string;
  venueId?: string | null;
  venueRole?: string | null;
  personId?: string | null;
  /** written to change_log.reason for every change in this transaction */
  reason?: string | null;
};

/**
 * Run `fn` in a transaction as the signed-in user. Grants + row-level security
 * decide what can be read or written. Use this for every request-scoped query.
 * Prefer `withAuth` (src/server/auth.ts) which builds the context for you.
 */
export async function withContext<T>(ctx: DbContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return appDb.transaction(async (tx) => {
    await tx.execute(sql.raw(`set local role ${ctx.dbRole}`));
    await tx.execute(sql`select
      set_config('app.user_id', ${ctx.userId}, true),
      set_config('app.venue_id', ${ctx.venueId ?? ""}, true),
      set_config('app.venue_role', ${ctx.venueRole ?? ""}, true),
      set_config('app.person_id', ${ctx.personId ?? ""}, true),
      set_config('app.reason', ${ctx.reason ?? ""}, true)`);
    return fn(tx);
  });
}

/**
 * Run `fn` as fh_system (bypasses RLS). ONLY call this after an explicit
 * authorization check, for writes that cross what the caller's role may see
 * (e.g. a venue sending picks copies net pay onto bookings). `actorId` and
 * `reason` still land in the change log.
 */
export async function withSystem<T>(
  actor: { userId: string | null; reason?: string | null },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return systemDb.transaction(async (tx) => {
    await tx.execute(sql`select
      set_config('app.user_id', ${actor.userId ?? ""}, true),
      set_config('app.reason', ${actor.reason ?? ""}, true)`);
    return fn(tx);
  });
}

export { schema };
