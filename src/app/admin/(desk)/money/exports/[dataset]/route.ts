import { accessLog } from "@/db/schema";
import { withSystem } from "@/db";
import { getAuth } from "@/server/auth";
import { csvResponse } from "@/server/domain/tax-filing";
import { DATASETS, runDataset } from "@/components/money/exports";
import { bkkToday } from "@/lib/time";

/**
 * CSV export of a list for the accountant. Founders + accountant only (checked
 * here); read as the system because the accountant's read-only grants don't
 * cover bookings — the datasets carry no sensitive personal fields. Logged.
 */
export async function GET(req: Request, { params }: { params: Promise<{ dataset: string }> }) {
  const u = await getAuth();
  if (!u || (u.role !== "founder" && u.role !== "accountant") || u.status !== "active") return new Response("Forbidden", { status: 403 });
  const { dataset } = await params;
  if (!DATASETS[dataset]) return new Response("Unknown list", { status: 404 });
  const sp = new URL(req.url).searchParams;
  const ok = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const from = ok(sp.get("from")) ?? "2000-01-01";
  const to = ok(sp.get("to")) ?? "2100-12-31";
  const rows = await withSystem({ userId: u.id }, async (tx) => {
    const r = await runDataset(tx, dataset, from, to);
    await tx.insert(accessLog).values({ userId: u.id, kind: "export", detail: `${dataset} ${from}…${to} (${r.length - 1} rows)` });
    return r;
  });
  return csvResponse(`fullhouse-${dataset}-${bkkToday()}.csv`, rows);
}
