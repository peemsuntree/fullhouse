import { redirect } from "next/navigation";
import { beginOAuth, oauthEnabled } from "@/server/oauth";

export async function GET() {
  if (!oauthEnabled().google) redirect("/sign-in?error=Google+sign-in+is+not+set+up");
  redirect(await beginOAuth("google"));
}
