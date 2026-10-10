import { redirect } from "next/navigation";
import { finishOAuth } from "@/server/oauth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  redirect(await finishOAuth("line", url.searchParams.get("code"), url.searchParams.get("state")));
}
