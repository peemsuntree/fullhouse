/**
 * Applies drizzle migrations, then the idempotent SQL in ./sql (roles, audit
 * trigger, grants + RLS). Run with `pnpm db:migrate`.
 */
import { config } from "dotenv";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

config({ path: ".env.local", override: true });

async function main() {
  const sql = postgres(process.env.DATABASE_OWNER_URL!, { max: 1, onnotice: () => {} });
  await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  const dir = path.join(process.cwd(), "sql");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await sql.unsafe(readFileSync(path.join(dir, f), "utf8"));
    console.log("applied", f);
  }
  // fh_app / fh_system passwords come from their connection URLs (dev defaults are in sql/01_roles.sql)
  for (const [role, url] of [["fh_app", process.env.DATABASE_URL], ["fh_system", process.env.DATABASE_SYSTEM_URL]] as const) {
    const pw = url ? decodeURIComponent(new URL(url).password) : "";
    if (pw) await sql.unsafe(`alter role ${role} password '${pw.replace(/'/g, "''")}'`);
  }
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
