import { accessLog } from "@/db/schema";
import { getAuth, withAuth } from "@/server/auth";
import { csvResponse, filingList } from "@/server/domain/tax-filing";
import { formLabel } from "@/lib/tax";
import { bkkToday, fmtDocDateBE } from "@/lib/time";

/** F11 export — the month's filing list for one form (founders; logged as an export). */
export async function GET(req: Request) {
  const u = await getAuth();
  if (!u || u.role !== "founder" || u.status !== "active") return new Response("Founders only", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.get("month") ?? "") ? sp.get("month")! : bkkToday().slice(0, 7);
  const form = sp.get("form") === "pnd53" ? "pnd53" : "pnd3";
  return withAuth(async (tx) => {
    const f = await filingList(tx, `${month}-01`);
    const lines = f.lines.filter((l) => l.form === form);
    await tx.insert(accessLog).values({ userId: u.id, kind: "export", detail: `${formLabel(form)} filing list ${month} (${lines.length} lines)` });
    return csvResponse(`${form}-${month}.csv`, [
      ["line", "payee_legal_name", "tax_id", "address", "paid_date_be", "income", "wht", "rate", "income_line", "certificate_no", "form"],
      ...lines.map((l) => [l.lineNo, l.legalName, l.taxId, l.address, fmtDocDateBE(l.paidAt), l.amountPaid, l.tax, "3%", l.incomeLine, l.number, formLabel(l.form)]),
    ]);
  });
}
