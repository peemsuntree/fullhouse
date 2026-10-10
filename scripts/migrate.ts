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
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
