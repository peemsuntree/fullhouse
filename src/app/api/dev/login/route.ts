import { redirect } from "next/navigation";
import { findUserByEmail, homeFor, startSession } from "@/server/auth";

/**
 * DEV ONLY: sign in as a seeded user without a password, for local testing on
 * http://<anything>.localhost:3456/api/dev/login?email=…&next=/path
 * Disabled outside `next dev` and for non-loopback hosts.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const host = url.hostname;
  const loopback = host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
  if (process.env.NODE_ENV !== "development" || !loopback) return new Response("Not found", { status: 404 });
  const email = url.searchParams.get("email") ?? "";
  const u = await findUserByEmail(email);
  if (!u) return new Response(`No user ${email}`, { status: 404 });
  await startSession(u.id, "dev");
  const next = url.searchParams.get("next");
  redirect(next && next.startsWith("/") ? next : homeFor({ role: u.role, actingAs: u.role, venueRole: u.venueRole, status: u.status }));
}
