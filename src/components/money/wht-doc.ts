import "server-only";
import { eq } from "drizzle-orm";
import { accessLog, payments, people, whtCertificates } from "@/db/schema";
import type { Tx } from "@/db";
import { decrypt } from "@/server/crypto";
import type { AuthUser } from "@/server/auth";
import { bkkToday } from "@/lib/time";
import { certDetail } from "./doc-data";
import type { WhtDoc } from "./docs";

/**
 * A certificate the user can read under RLS (KOL: own; founders; accountant),
 * with the payee snapshot decrypted server-side. Every view is logged.
 */
export async function whtDoc(tx: Tx, u: AuthUser, certId: string): Promise<WhtDoc | null> {
  const [r] = await tx
    .select({ c: whtCertificates, paidAt: payments.paidAt, nickname: people.nickname })
    .from(whtCertificates)
    .innerJoin(payments, eq(payments.id, whtCertificates.paymentId))
    .innerJoin(people, eq(people.id, whtCertificates.personId))
    .where(eq(whtCertificates.id, certId));
  if (!r) return null;
  let snap: { legalName?: string; taxId?: string; address?: string } = {};
  try {
    snap = JSON.parse(decrypt(r.c.payeeSnapshotEnc) ?? "{}");
  } catch {
    snap = {};
  }
  await tx.insert(accessLog).values({ userId: u.id, personId: r.c.personId, kind: "view_payee", detail: `50 ทวิ ${r.c.number}` });
  return {
    number: r.c.number,
    lineNo: r.c.lineNo,
    form: r.c.form,
    incomeLine: r.c.incomeLine,
    paidAt: r.paidAt,
    amountPaid: r.c.amountPaid,
    tax: r.c.tax,
    issuedAt: r.c.issuedAt ? bkkToday(new Date(r.c.issuedAt)) : r.paidAt,
    payee: { legalName: snap.legalName ?? "", taxId: snap.taxId ?? "", address: snap.address ?? "" },
    detail: await certDetail(r.c.paymentId, r.nickname),
  };
}
