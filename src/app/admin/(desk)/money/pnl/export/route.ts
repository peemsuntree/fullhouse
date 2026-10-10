import { eq } from "drizzle-orm";
import { accessLog, settings } from "@/db/schema";
import { getAuth, withAuth } from "@/server/auth";
import { withSystem, type Tx } from "@/db";
import { csvResponse, pnlRows, pnlYear } from "@/server/domain/tax-filing";
import { fromSatang } from "@/lib/money";
import { bkkToday } from "@/lib/time";

/** F13 export — the P&L or cash table for a year. */
export async function GET(req: Request) {
  const u = await getAuth();
  if (!u || (u.role !== "founder" && u.role !== "accountant") || u.status !== "active") return new Response("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const view = sp.get("view") === "cash" ? "cash" : "pl";
  const year = /^\d{4}$/.test(sp.get("year") ?? "") ? Number(sp.get("year")) : Number(bkkToday().slice(0, 4));
  // the accountant has no grant on bookings: read as the system after the role check above
  const run = <T,>(fn: (tx: Tx) => Promise<T>) => (u.role === "founder" ? withAuth(fn) : withSystem({ userId: u.id }, fn));
  return run(async (tx) => {
    const [s] = await tx.select({ vat: settings.vatRegistered }).from(settings).where(eq(settings.id, 1));
    const list = await pnlYear(tx, year, { vatRegistered: !!s?.vat });
    await tx.insert(accessLog).values({ userId: u.id, kind: "export", detail: `${view === "pl" ? "P&L" : "cash"} ${year}` });
    return csvResponse(`${view === "pl" ? "pnl" : "cash"}-${year}.csv`, [
      ["line", ...list.map((m) => m.month.slice(0, 7)), "ytd"],
      ...pnlRows(list, view).map((r) => [r.label, ...r.values.map(fromSatang), fromSatang(r.ytd)]),
    ]);
  });
}
