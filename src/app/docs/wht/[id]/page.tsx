import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withAuth } from "@/server/auth";
import { companyMissing } from "@/lib/tax";
import { BlockedDoc, DocDesk, WhtPapers } from "@/components/money/docs";
import { companyFor, denied } from "@/components/money/doc-data";
import { whtDoc } from "@/components/money/wht-doc";

export const metadata: Metadata = { title: "50 ทวิ" };

/** D3 — หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ), landscape, 4 copies. KOL: own certificate only (RLS). */
export default async function WhtDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await withAuth(async (tx, u) => {
    const w = await whtDoc(tx, u, id);
    return w ? { w, c: await companyFor(tx), founder: u.role === "founder" } : null;
  }).catch(denied);
  if (!d) notFound();
  const miss = companyMissing(d.c);
  if (miss.length) return <BlockedDoc missing={miss} founder={d.founder} />;
  return (
    <DocDesk landscape title={`50 ทวิ ${d.w.number} · 4 copies`}>
      <WhtPapers c={d.c} w={d.w} />
    </DocDesk>
  );
}
