import { redirect } from "next/navigation";
import { getAuth, homeFor } from "@/server/auth";

export default async function Home() {
  const u = await getAuth();
  redirect(u ? homeFor(u) : "/sign-in");
}
