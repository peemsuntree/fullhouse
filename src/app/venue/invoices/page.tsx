import { desc, eq, inArray } from "drizzle-orm";
import { invoices, receipts, venueWhtCerts } from "@/db/schema";
import { Page } from "@/components/shell/app-shell";
import { Empty } from "@/components/ui";
import { WhtUpload } from "@/components/venue/wht-upload";
import { rangeLabel } from "@/components/venue/helpers";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import { add, baht, num, sub, toSatang } from "@/lib/money";
import { addDays, bkkToday, diffDays, fmtNight } from "@/lib/time";
import { withAuth } from "@/server/auth";
import { fileUrl } from "@/server/files";
import { venueCreditList } from "@/server/domain/billing";
import { requireVenueManager } from "../_lib/data";

export const metadata = { title: "Invoices" };

/** V7 — Invoices and receipts (ใบแจ้งหนี้ / ใบเสร็จรับเงิน), and the venue's 3% WHT certificates. */
export default async function InvoicesPage() {
  const u = await requireVenueManager();
  const { t, lang } = await getT("en");
  const today = bkkToday();
  const data = await withAuth(async (tx) => {
    const inv = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        periodStart: invoices.periodStart,
        periodEnd: invoices.periodEnd,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        subtotal: invoices.subtotal,
        total: invoices.total,
        wht: invoices.wht,
        netExpected: invoices.netExpected,
        status: invoices.status,
      })
      .from(invoices)
      .where(eq(invoices.venueId, u.venueId))
      .orderBy(desc(invoices.periodStart));
    const ids = inv.map((i) => i.id);
    const rc = ids.length
      ? await tx
          .select({ id: receipts.id, number: receipts.number, invoiceId: receipts.invoiceId, date: receipts.date, amount: receipts.amount, voidedAt: receipts.voidedAt })
          .from(receipts)
          .where(inArray(receipts.invoiceId, ids))
          .orderBy(desc(receipts.date))
      : [];
    const certs = await tx
      .select({ invoiceId: venueWhtCerts.invoiceId, fileId: venueWhtCerts.fileId, receivedAt: venueWhtCerts.receivedAt })
      .from(venueWhtCerts)
      .where(eq(venueWhtCerts.venueId, u.venueId));
    const credits = (await venueCreditList(tx, { venueId: u.venueId })).filter((c) => c.kind !== "kept");
    return { inv: inv.filter((i) => i.status !== "draft"), rc: rc.filter((r) => !r.voidedAt), certs, credits };
  });

  const certBy = new Map(data.certs.map((c) => [c.invoiceId, c]));
  const rows = data.inv.map((i) => {
    const rcs = data.rc.filter((r) => r.invoiceId === i.id);
    const paid = rcs.reduce((s, r) => add(s, r.amount), "0");
    const cert = certBy.get(i.id);
    const hasWht = toSatang(i.wht) > 0;
    const certIn = !!(cert?.fileId || cert?.receivedAt);
    const overdue = (i.status === "issued" || i.status === "part_paid") && !!i.dueDate && i.dueDate < today;
    const dShort = (d: string | null) => (d ? fmtNight(d, lang, { dow: false }) : "—");
    const status =
      i.status === "void"
        ? { l: t("ยกเลิก", "VOID"), c: "bg-chip text-muted" }
        : i.status === "paid"
          ? { l: t("ชำระแล้ว", "PAID"), c: "bg-ok-soft text-ok-ink" }
          : overdue
            ? { l: t("เกินกำหนด", "OVERDUE"), c: "bg-brand text-white" }
            : i.status === "part_paid"
              ? { l: t("ชำระบางส่วน", "PART PAID"), c: "bg-warn-soft text-warn-ink" }
              : { l: `${t("ครบกำหนด", "DUE")} ${dShort(i.dueDate).toUpperCase()}`, c: "bg-warn-soft text-warn-ink" };
    const terms = i.issueDate && i.dueDate ? diffDays(i.dueDate, i.issueDate) : null;
    const last = rcs[0];
    const due =
      i.status === "paid" && last
        ? `${t("ใบเสร็จ", "Receipt")} ${last.number} · ${t("ชำระ", "paid")} ${dShort(last.date)}`
        : overdue
          ? `${t("ครบกำหนด", "Due")} ${dShort(i.dueDate)} · ${diffDays(today, i.dueDate!)} ${t("วันเกินกำหนด", "days overdue")}`
          : `${t("ออก", "Issued")} ${dShort(i.issueDate)}${terms !== null ? ` · ${terms}${t(" วัน", "-day terms")}` : ""}`;
    const payWord = i.status === "paid" ? t("ชำระแล้ว", "paid") : t("ชำระ", "pay");
    const math = hasWht
      ? `${t("ยอดรวม", "Subtotal")} ${baht(i.total)} − WHT 3% ${baht(i.wht, { decimals: toSatang(i.wht) % 100 !== 0 })} = ${payWord} ${baht(i.netExpected, { decimals: toSatang(i.netExpected) % 100 !== 0 })}`
      : `${t("ไม่หัก ณ ที่จ่าย", "No WHT")} · ${payWord} ${baht(i.total)}`;
    const toPay = i.status === "issued" || i.status === "part_paid" ? sub(i.netExpected, paid) : "0";
    return { i, rcs, status, due, math, hasWht, cert, certIn, toPay, period: rangeLabel(i.periodStart, i.periodEnd, lang) };
  });
  const toPay = rows.reduce((s, r) => add(s, num(r.toPay) > 0 ? r.toPay : "0"), "0");
  const owed = rows.filter((r) => r.hasWht && r.i.status !== "void" && !r.certIn).length;
  const credits = [...data.credits.filter((c) => c.status === "open"), ...data.credits.filter((c) => c.status !== "open").slice(0, 3)].map((c) => {
    const week = rangeLabel(c.weekStart, addDays(c.weekStart, 6), lang);
    const label =
      c.kind === "refund"
        ? c.status === "refunded"
          ? `${t("คืนเงินแล้ว", "Refunded")}${c.refundedAt ? ` ${fmtNight(c.refundedAt, lang, { dow: false })}` : ""}`
          : t("เงินคืนค้างจ่าย", "Refund owed")
        : c.status === "applied" && c.applied
          ? `${t("หักใน", "Deducted on")} ${c.applied}`
          : t("ยกไปสัปดาห์หน้า", "Carried to next week");
    return { id: c.id, label, week, amount: c.amount, done: c.status !== "open" };
  });

  const docs = (r: (typeof rows)[number], cls: string) => (
    <>
      <a href={`/docs/invoice/${r.i.id}`} target="_blank" rel="noreferrer" className={cls}>
        ↓ {t("ใบแจ้งหนี้", "Invoice")} PDF
      </a>
      {r.rcs.map((rc) => (
        <a key={rc.id} href={`/docs/receipt/${rc.id}`} target="_blank" rel="noreferrer" className={cls}>
          ↓ {t("ใบเสร็จ", "Receipt")} {rc.number}
        </a>
      ))}
    </>
  );
  const wht = (r: (typeof rows)[number], cls: string) => {
    if (!r.hasWht || r.i.status === "void") return <span className={cn(cls, "text-muted")}>—</span>;
    if (r.certIn) {
      const url = r.cert?.fileId ? fileUrl(r.cert.fileId, { watermark: true }) : null;
      return url ? (
        <a href={url} target="_blank" rel="noreferrer" className={cn(cls, "text-ok-ink")}>
          ✓ 50 ทวิ {t("ได้รับแล้ว", "received")}
        </a>
      ) : (
        <span className={cn(cls, "text-ok-ink")}>✓ 50 ทวิ {t("ได้รับแล้ว", "received")}</span>
      );
    }
    return <WhtUpload invoiceId={r.i.id} label={`↑ ${t("อัปโหลด", "Upload")} 50 ทวิ`} className={cls} />;
  };

  const stats = (
    <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-[220px_220px]">
      <div className="flex flex-col gap-1 bg-white p-3 lg:px-3.5">
        <span className="font-mono text-[10px] font-medium text-muted">
          {t("ยอดที่ต้องชำระ", "TO PAY")}
          <span className="hidden lg:inline"> · {t("หลังหัก 3%", "AFTER 3% WHT")}</span>
        </span>
        <span className="display text-[28px] leading-none">{baht(toPay)}</span>
        <span className="text-[11px] text-muted lg:hidden">{t("หลังหัก ณ ที่จ่าย 3%", "after 3% WHT")}</span>
      </div>
      <div className="flex flex-col gap-1 bg-white p-3 lg:px-3.5">
        <span className="font-mono text-[10px] font-medium text-muted">{t("หนังสือรับรองที่ค้าง", "WHT CERTS OWED")}</span>
        <span className={cn("display text-[28px] leading-none", owed ? "text-brand" : "text-ink")}>{owed}</span>
        <span className="text-[11px] text-muted lg:hidden">50 ทวิ {t("ถึง Full House", "to Full House")}</span>
      </div>
    </div>
  );

  return (
    <Page>
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
        <div className="display text-[44px] leading-none lg:text-[56px]">{t("ใบแจ้งหนี้", "INVOICES")}</div>
        {stats}
      </div>
      {credits.length > 0 && (
        <div className="flex flex-col border border-line bg-white">
          {credits.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 border-b border-hair px-3.5 py-2.5 text-[13px] last:border-b-0 lg:px-[18px]">
              <span className="min-w-0 truncate">
                <span className={cn("font-semibold", c.done ? "text-muted" : "text-ink")}>{c.label}</span>
                <span className="text-muted"> · {c.week}</span>
              </span>
              <span className={cn("shrink-0 font-mono text-[13px] font-semibold", c.done && "text-muted")}>{baht(c.amount, { decimals: toSatang(c.amount) % 100 !== 0 })}</span>
            </div>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <Empty title={t("ยังไม่มีใบแจ้งหนี้", "No invoices yet")} />
      ) : (
        <>
          {/* phone */}
          <div className="flex flex-col gap-3.5 lg:hidden">
            {rows.map((r) => (
              <div key={r.i.id} className="flex flex-col border border-line bg-white">
                <div className="flex flex-col gap-2 border-b border-hair p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[13px] font-semibold">{r.i.number}</span>
                    <span className={cn("px-2 py-[3px] font-mono text-[11px] font-semibold", r.status.c)}>{r.status.l}</span>
                  </div>
                  <div className="flex items-end justify-between">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[13px] text-muted">ใบแจ้งหนี้ · {r.period}</span>
                      <span className="text-[12px] text-muted">{r.due}</span>
                    </div>
                    <span className="display text-[28px] leading-none">{baht(r.i.total)}</span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-muted">{r.math}</span>
                </div>
                <div className="grid grid-cols-2">
                  <div className="flex flex-col border-r border-hair">{docs(r, "flex h-[46px] items-center justify-center text-[13px] font-semibold text-ink")}</div>
                  <div className="flex flex-col justify-center">{wht(r, "flex h-[46px] w-full items-center justify-center text-[13px] font-semibold")}</div>
                </div>
              </div>
            ))}
          </div>
          {/* desktop */}
          <div className="hidden border border-line bg-white lg:block">
            <div className="grid grid-cols-[150px_140px_minmax(0,1.1fr)_120px_minmax(0,1.6fr)_150px_170px] gap-4 border-b border-line px-[18px] py-2.5 font-mono text-[10.5px] font-medium text-muted">
              <span>{t("เลขที่", "NUMBER")}</span>
              <span>{t("รอบ", "PERIOD")}</span>
              <span>{t("ครบกำหนด / ชำระ", "DUE / PAID")}</span>
              <span className="text-right">{t("ยอดรวม", "TOTAL")}</span>
              <span>{t("การคำนวณ WHT", "WHT MATH")}</span>
              <span>{t("สถานะ", "STATUS")}</span>
              <span />
            </div>
            {rows.map((r) => (
              <div key={r.i.id} className="grid grid-cols-[150px_140px_minmax(0,1.1fr)_120px_minmax(0,1.6fr)_150px_170px] items-center gap-4 border-b border-hair px-[18px] py-3.5 text-[13px] last:border-b-0">
                <span className="font-mono text-[13px] font-semibold">{r.i.number}</span>
                <span>{r.period}</span>
                <span className="text-muted">{r.due}</span>
                <span className="display text-right text-[24px]">{baht(r.i.total)}</span>
                <span className="font-mono text-[11px] font-medium text-muted">{r.math}</span>
                <span className={cn("justify-self-start px-2 py-1 font-mono text-[11px] font-semibold", r.status.c)}>{r.status.l}</span>
                <div className="flex flex-col items-start gap-1">
                  {docs(r, "text-[13px] font-semibold text-ink hover:text-brand")}
                  {wht(r, "text-left text-[13px] font-semibold")}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
