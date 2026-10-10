import { runTick } from "@/app/admin/(desk)/money/jobs/tick";
import { safeEqual } from "@/server/crypto";

/**
 * Cron entry point (every 5 minutes): night lock + payouts, reminders, outbox.
 *   curl -X POST -H "Authorization: Bearer $JOBS_SECRET" https://app/api/jobs/tick
 */
export async function POST(req: Request) {
  const secret = process.env.JOBS_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !safeEqual(got, secret)) return new Response("Forbidden", { status: 403 });
  return Response.json(await runTick());
}
