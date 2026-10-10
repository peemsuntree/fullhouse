import { revalidatePath } from "next/cache";
import { getAuth } from "@/server/auth";
import { runTick } from "./tick";

/** Founders run the jobs tick by hand ("Run night lock now" on the pay run). */
export async function POST() {
  const u = await getAuth();
  if (!u || u.role !== "founder" || u.status !== "active") return Response.json({ error: "Founders only" }, { status: 403 });
  const r = await runTick({ actorId: u.id });
  revalidatePath("/admin/money", "layout");
  return Response.json(r);
}
