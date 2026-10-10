/** Dev only: drops and recreates the public + drizzle schemas. */
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", override: true });

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("refusing to reset in production");
  const sql = postgres(process.env.DATABASE_OWNER_URL!, { max: 1, onnotice: () => {} });
  await sql.unsafe(`drop schema if exists public cascade; drop schema if exists drizzle cascade; drop schema if exists app cascade; create schema public; grant all on schema public to public;`);
  await sql.end();
  console.log("reset done");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
