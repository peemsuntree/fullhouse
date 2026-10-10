import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { payments, whtCertificates } from "@/db/schema";
import { requireUser, withAuth } from "@/server/auth";
import { getT } from "@/lib/i18n/server";
import { bkkParts, fmtNight, monthLabel } from "@/lib/time";
import { add, baht } from "@/lib/money";
import { formLabel } from "@/lib/tax";
import { SectionTitle } from "@/components/kol/ui";

export const metadata = { title: "50 ทวิ" };

/** K6 · Withholding tax certificates (50 ทวิ) by month — one per transfer. */
export default async function CertificatesPage() {
  const u = await requireUser({ roles: ["kol"] });
  const { t, lang } = await getT("th");
  const rows = u.personId
    ? await withAuth((tx) =>
        tx
          .select({
            id: whtCertificates.id,
            number: whtCertificates.number,
            yearBe: whtCertificates.yearBe,
            form: whtCertificates.form,
            filingMonth: whtCertificates.filingMonth,
            amountPaid: whtCertificates.amountPaid,
            tax: whtCertificates.tax,
            paidAt: payments.paidAt,
          })
          .from(whtCertificates)
          .leftJoin(payments, eq(payments.id, whtCertificates.paymentId))
          .where(eq(whtCertificates.personId, u.personId!))
          .orderBy(desc(whtCertificates.filingMonth), desc(whtCertificates.seq)),
      )
    : [];
  const yearBe = bkkParts().y + 543;
  const thisYear = rows.filter((r) => r.yearBe === yearBe);
  const months = [...new Set(rows.map((r) => r.filingMonth))];

  return (
    <div className="flex flex-col gap-3.5 px-4 pt-4">
      <Link href="/kol/earnings" className="font-mono text-[11px] font-medium text-muted">
        ← {t("รายได้", "EARNINGS")}
      </Link>
      <div>
        <div className="display text-[48px] leading-none">50 ทวิ</div>
        <div className="mt-1 text-[13px] text-muted">
          {t(
            "หนังสือรับรองการหักภาษี ณ ที่จ่าย · 1 ใบต่อการโอน 1 ครั้ง ใช้ยื่นภาษีปลายปี",
            "Withholding tax certificates · one per transfer · use them for your annual tax return",
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px border border-line bg-line">
        <div className="flex flex-col gap-0.5 bg-white p-3">
          <span className="font-mono text-[10px] font-medium text-muted">{t(`ภาษีที่ถูกหัก ปี ${yearBe}`, `TAX WITHHELD ${yearBe - 543}`)}</span>
          <span className="display text-[26px]">{baht(add(...thisYear.map((r) => r.tax)), { decimals: true })}</span>
        </div>
        <div className="flex flex-col gap-0.5 bg-white p-3">
          <span className="font-mono text-[10px] font-medium text-muted">{t("รายได้ทั้งปี", "INCOME THIS YEAR")}</span>
          <span className="display text-[26px]">{baht(add(...thisYear.map((r) => r.amountPaid)))}</span>
        </div>
      </div>
      {rows.length === 0 && (
        <div className="border-[1.5px] border-dashed border-edge p-4 text-[13px] text-muted">
          {t("ยังไม่มีหนังสือรับรอง · ออกให้ทุกครั้งที่ Full House โอนเงิน", "No certificates yet · one is issued every time Full House pays you")}
        </div>
      )}
      {months.map((fm) => {
        const [y, m] = fm.split("-").map(Number);
        return (
          <div key={fm} className="flex flex-col gap-1.5">
            <SectionTitle size={20}>
              {monthLabel(m, lang, true)} {lang === "th" ? y + 543 : y}
            </SectionTitle>
            <div className="border border-line bg-white">
              {rows
                .filter((r) => r.filingMonth === fm)
                .map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-3 last:border-b-0">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-mono text-[13px] font-semibold">{c.number}</span>
                      <span className="text-[12px] text-muted">
                        {c.paidAt ? `${t("โอน", "Paid")} ${fmtNight(c.paidAt, lang, { dow: false })} · ` : ""}
                        {t("หัก", "WHT")} {baht(c.tax, { decimals: true })} · {formLabel(c.form)}
                      </span>
                    </div>
                    <a href={`/docs/wht/${c.id}`} target="_blank" rel="noreferrer" className="flex h-10 shrink-0 items-center border border-ink px-3 text-[13px] font-semibold">
                      ↓ PDF
                    </a>
                  </div>
                ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
