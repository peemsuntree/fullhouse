import { redirect } from "next/navigation";
import { beginOAuth, oauthEnabled } from "@/server/oauth";

export async function GET() {
  if (!oauthEnabled().line) redirect("/sign-in?error=LINE+sign-in+is+not+set+up");
  redirect(await beginOAuth("line"));
}
