import { accessLog } from "@/db/schema";
import { getAuth, withAuth } from "@/server/auth";
import { payRunData, transferDetails } from "@/server/domain/payouts";
import { csvResponse } from "@/server/domain/tax-filing";
import { fromSatang, toSatang } from "@/lib/money";
import { bkkToday } from "@/lib/time";

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * Bank transfer list (CSV): one row per person — account name, bank, account
 * number (decrypted, founders only, logged as an export), net to transfer after
 * netting open overpayments, reference. ?ids=… limits it to selected payouts.
 */
export async function GET(req: Request) {
  const u = await getAuth();
  if (!u || u.role !== "founder" || u.status !== "active") return new Response("Founders only", { status: 403 });
  const ids = new URL(req.url).searchParams.get("ids")?.split(",").filter(Boolean);
  return withAuth(async (tx) => {
    const rows = (await payRunData(tx, u)).filter(
      (r) => (r.status === "due" || r.status === "part_paid") && !r.reason && toSatang(r.gross) > 0 && (!ids || ids.includes(r.id)),
    );
    const people = new Map<string, { nick: string; nights: string[]; net: number; off: number }>();
    for (const r of rows) {
      const p = people.get(r.personId) ?? { nick: r.nickname, nights: [], net: 0, off: toSatang(r.netOff) };
      p.net += toSatang(r.remNet);
      const [, m, d] = r.night.split("-").map(Number);
      p.nights.push(`${d}${MON[m - 1]}`);
      people.set(r.personId, p);
    }
    const acct = await transferDetails(tx, [...people.keys()]);
    const out: (string | number)[][] = [["name", "bank", "account", "net", "reference", "kol"]];
    for (const [pid, p] of people) {
      const a = acct.get(pid);
      if (p.net + p.off <= 0) continue; // fully netted against an overpayment — nothing to transfer
      out.push([a?.accountName ?? "", a?.bank ?? "", a?.account ?? "", fromSatang(Math.max(0, p.net + p.off)), `FH ${p.nights.join(" ")} ${p.nick}`.toUpperCase().slice(0, 50), p.nick]);
    }
    await tx.insert(accessLog).values({ userId: u.id, kind: "export", detail: `transfer list · ${people.size} payees (bank accounts)` });
    return csvResponse(`transfer-list-${bkkToday()}.csv`, out);
  });
}
