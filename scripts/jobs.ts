/**
 * Jobs tick — `pnpm jobs:tick` (cron every 5 minutes in production).
 * Locks due nights + builds payouts, counts overdue invoices, queues booking
 * reminders, sends the notification outbox. See src/app/admin/(desk)/money/jobs/tick.ts.
 *
 *   pnpm jobs:tick            one tick
 *   pnpm jobs:tick --loop     every 5 minutes until stopped
 */
import { config } from "dotenv";
import Module from "node:module";

config({ path: ".env.local", override: true });

// server modules start with `import "server-only"`, which throws outside the
// React server runtime — make it a no-op for this Node script.
const req = Module.createRequire(__filename);
const so = req.resolve("server-only");
req.cache[so] = { id: so, filename: so, loaded: true, exports: {} } as unknown as NodeJS.Module;

async function once() {
  const { runTick } = await import("../src/app/admin/(desk)/money/jobs/tick");
  const r = await runTick();
  console.log(JSON.stringify(r, null, 2));
}

async function main() {
  if (process.argv.includes("--loop")) {
    for (;;) {
      await once().catch((e) => console.error(e));
      await new Promise((r) => setTimeout(r, 5 * 60_000));
    }
  }
  await once();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
