import type { Metadata } from "next";
import { and, asc, eq } from "drizzle-orm";
import { whtCertificates } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { companyMissing, formLabel } from "@/lib/tax";
import { BlockedDoc, DocDesk, WhtPapers } from "@/components/money/docs";
import { companyFor } from "@/components/money/doc-data";
import { whtDoc } from "@/components/money/wht-doc";

export const metadata: Metadata = { title: "50 ทวิ — month" };

/** Every certificate of a filing month (and form), 4 copies each — founders print from F11. */
export default async function WhtMonthPage({ params, searchParams }: { params: Promise<{ month: string }>; searchParams: Promise<{ form?: string }> }) {
  await requireUser({ roles: ["founder"] });
  const { month } = await params;
  const { form } = await searchParams;
  const f = form === "pnd53" ? "pnd53" : "pnd3";
  const m = /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : null;
  const d = await withAuth(async (tx, u) => {
    const ids = m
      ? await tx
          .select({ id: whtCertificates.id })
          .from(whtCertificates)
          .where(and(eq(whtCertificates.filingMonth, m), eq(whtCertificates.form, f)))
          .orderBy(asc(whtCertificates.lineNo))
      : [];
    const docs = [];
    for (const r of ids) {
      const w = await whtDoc(tx, u, r.id);
      if (w) docs.push(w);
    }
    return { docs, c: await companyFor(tx) };
  });
  const miss = companyMissing(d.c);
  if (miss.length) return <BlockedDoc missing={miss} founder />;
  return (
    <DocDesk landscape title={`${formLabel(f)} · ${month} · ${d.docs.length} certificates × 4 copies`}>
      {d.docs.length ? d.docs.map((w) => <WhtPapers key={w.number} c={d.c} w={w} />) : <div className="p-10 text-muted">No certificates.</div>}
    </DocDesk>
  );
}
