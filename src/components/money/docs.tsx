/* eslint-disable @next/next/no-img-element */
import { amount } from "@/lib/money";
import { companyMissing, formLabel, periodLabel, spacedTaxId, thaiBahtText, fmtTaxId } from "@/lib/tax";
import { fmtDocDate, fmtDocDateBE, type ISODate } from "@/lib/time";
import { PrintButton } from "./print-button";

/**
 * Print layouts D1 (invoice), D2 (receipt), D3 (50 ทวิ, 4 copies).
 * A4 at 96dpi: portrait 794×1123, landscape 1123×794. On screen the paper sits
 * on a grey desk with a Print button; in print only the paper shows.
 */

export type Company = {
  companyNameTh: string | null;
  companyNameEn: string | null;
  taxId: string | null;
  branch: string | null;
  addressTh: string | null;
  addressEn: string | null;
  bankForVenues: string | null;
  vatRegistered: boolean;
};

export type DocVenue = { name: string; legalName: string | null; legalNameTh: string | null; address: string | null; taxId: string | null; branch: string | null };

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)", fontWeight: 500 };
const ANTON: React.CSSProperties = { fontFamily: "var(--font-display)", fontWeight: 400, textTransform: "uppercase", lineHeight: 1 };

export function DocDesk({ children, landscape, title }: { children: React.ReactNode; landscape?: boolean; title: string }) {
  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@media print { @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 0 } .doc-page { box-shadow: none !important; margin: 0 !important; break-after: page; } .doc-page:last-child { break-after: auto; } }`}</style>
      <div className="no-print mx-auto mb-4 flex items-center justify-between px-4" style={{ maxWidth: landscape ? 1123 : 794 }}>
        <span className="font-mono text-[11px] font-semibold text-muted">{title}</span>
        <PrintButton />
      </div>
      <div className="flex flex-col items-center gap-6 print:gap-0">{children}</div>
    </div>
  );
}

export function Paper({ children, landscape, stamp }: { children: React.ReactNode; landscape?: boolean; stamp?: string | null }) {
  return (
    <div
      className={`doc-page relative bg-white text-ink ${landscape ? "overflow-hidden" : ""}`}
      style={{
        width: landscape ? 1123 : 794,
        // portrait grows when a long invoice needs a second page; the 50 ทวิ is one page per copy
        height: landscape ? 794 : undefined,
        minHeight: landscape ? undefined : 1123,
        padding: landscape ? "36px 44px" : "56px 60px",
        fontSize: landscape ? 11.5 : 12,
        boxShadow: "0 24px 60px rgba(20,17,17,.15)",
        display: "flex",
        flexDirection: "column",
        gap: landscape ? 14 : 26,
      }}
    >
      {stamp && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 border-4 border-brand px-6 py-2 text-brand opacity-25"
          style={{ ...ANTON, fontSize: 120 }}
        >
          {stamp}
        </div>
      )}
      {children}
    </div>
  );
}

/** Shown instead of a document while company settings are incomplete. */
export function BlockedDoc({ missing, founder }: { missing: string[]; founder: boolean }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper p-6">
      <div className="max-w-[460px] border-2 border-brand bg-white p-6">
        <div className="label text-brand">DOCUMENT CAN&apos;T BE ISSUED</div>
        <div className="display mt-1 text-[32px]">COMPANY DETAILS INCOMPLETE</div>
        <p className="mt-3 text-[14px] leading-relaxed text-body2">
          Invoices, receipts and 50 ทวิ certificates carry Full House&apos;s legal name, tax ID and address. Missing: <b>{missing.join(", ")}</b>.
        </p>
        {founder ? (
          <a href="/admin/settings" className="mt-4 inline-block bg-brand px-4 py-3 font-semibold text-white">
            Complete company settings →
          </a>
        ) : (
          <p className="mt-3 text-[13px] text-muted">Full House will send it as soon as its company details are complete.</p>
        )}
      </div>
    </div>
  );
}

export function companyBlock(c: Company) {
  return companyMissing(c);
}

function CompanyHeader({ c, title, titleTh, number }: { c: Company; title: string; titleTh: string; number: string }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="flex gap-4">
        <img src="/brand/fh-logo-600.png" alt="Full House" style={{ width: 120, height: "auto" }} />
        <div className="flex flex-col gap-0.5 leading-snug">
          <b style={{ fontSize: 13 }}>{c.companyNameTh}</b>
          <span>{c.companyNameEn}</span>
          <span className="text-muted">{c.branch === "สำนักงานใหญ่" || !c.branch ? "สำนักงานใหญ่ / Head office" : `สาขา / Branch ${c.branch}`}</span>
          <span className="text-muted">{c.addressTh || c.addressEn}</span>
          <span className="text-muted">
            เลขประจำตัวผู้เสียภาษี / Tax ID <span style={MONO}>{fmtTaxId(c.taxId)}</span>
          </span>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-brand" style={{ ...ANTON, fontSize: 44 }}>
          {title}
        </span>
        <b style={{ fontSize: 20 }}>{titleTh}</b>
        <span style={{ ...MONO, fontWeight: 600, fontSize: 14 }}>{number}</span>
      </div>
    </div>
  );
}

function Cell({ l, children }: { l: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
        {l}
      </span>
      <span style={{ ...MONO, fontSize: 12.5, fontWeight: 600 }}>{children}</span>
    </div>
  );
}

function VenueBox({ label, v, right }: { label: string; v: DocVenue; right: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" style={{ border: "1.5px solid #141111" }}>
      <div className="flex flex-col gap-0.5 p-4 leading-snug" style={{ borderRight: "1.5px solid #141111" }}>
        <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
          {label}
        </span>
        <b style={{ fontSize: 13 }}>{v.legalNameTh || v.legalName || v.name}</b>
        {v.legalNameTh && v.legalName && <span>{v.legalName}</span>}
        <span className="text-muted">{v.branch && v.branch !== "สำนักงานใหญ่" ? `สาขา / Branch ${v.branch}` : "สำนักงานใหญ่ / Head office"}</span>
        <span className="text-muted">{v.address}</span>
        <span className="text-muted">
          Tax ID <span style={MONO}>{fmtTaxId(v.taxId)}</span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-4 p-4">{right}</div>
    </div>
  );
}

function Signatures({ left, right }: { left: [string, string]; right: [string, string] }) {
  return (
    <div className="mt-auto grid grid-cols-2 gap-16 pt-4">
      {[left, right].map(([a, b], i) => (
        <div key={i} className="flex flex-col items-center gap-1">
          <div style={{ height: 50, width: "100%", borderBottom: "1px solid #141111" }} />
          <b>{a}</b>
          <span className="text-muted">{b}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── D1 · invoice ───────────── */

export type InvoiceDoc = {
  number: string | null;
  status: string;
  periodStart: ISODate;
  periodEnd: ISODate;
  issueDate: ISODate | null;
  dueDate: ISODate | null;
  subtotal: string;
  vat: string;
  total: string;
  wht: string;
  netExpected: string;
  lines: { description: string; qty: string; unitPrice: string; amount: string }[];
};

export function InvoicePaper({ c, v, inv }: { c: Company; v: DocVenue; inv: InvoiceDoc }) {
  const hasWht = Number(inv.wht) > 0;
  return (
    <Paper stamp={inv.status === "draft" ? "DRAFT" : inv.status === "void" ? "VOID" : null}>
      <CompanyHeader
        c={c}
        title={c.vatRegistered ? "TAX INVOICE" : "INVOICE"}
        titleTh={c.vatRegistered ? "ใบแจ้งหนี้ / ใบกำกับภาษี" : "ใบแจ้งหนี้"}
        number={inv.number ?? "DRAFT · NO NUMBER YET"}
      />
      <VenueBox
        label="ลูกค้า / BILL TO"
        v={v}
        right={
          <>
            <Cell l="วันที่ / DATE">{inv.issueDate ? fmtDocDate(inv.issueDate) : "—"}</Cell>
            <Cell l="ครบกำหนด / DUE">{inv.dueDate ? fmtDocDate(inv.dueDate) : "—"}</Cell>
            <div className="col-span-2">
              <Cell l="รอบบริการ / PERIOD">
                {periodLabel(inv.periodStart, inv.periodEnd)}
                {inv.periodStart !== inv.periodEnd ? " · Mon–Sun" : ""}
              </Cell>
            </div>
          </>
        }
      />
      <div style={{ border: "1.5px solid #141111" }}>
        <div className="grid bg-ink text-white" style={{ gridTemplateColumns: "40px 1fr 60px 100px 110px", ...MONO, fontSize: 10 }}>
          {["#", "รายการ / DESCRIPTION", "QTY", "UNIT PRICE", "AMOUNT"].map((h, i) => (
            <span key={h} className="px-2.5 py-2" style={{ textAlign: i >= 2 ? "right" : "left" }}>
              {h}
            </span>
          ))}
        </div>
        {inv.lines.map((l, i) => (
          <div key={i} className="grid border-t border-hair" style={{ gridTemplateColumns: "40px 1fr 60px 100px 110px" }}>
            <span className="px-2.5 py-2" style={MONO}>
              {i + 1}
            </span>
            <span className="px-2.5 py-2">{l.description}</span>
            <span className="px-2.5 py-2 text-right" style={MONO}>
              {Number(l.qty)}
            </span>
            <span className="px-2.5 py-2 text-right" style={MONO}>
              {amount(l.unitPrice)}
            </span>
            <span className="px-2.5 py-2 text-right" style={{ ...MONO, fontWeight: 600 }}>
              {amount(l.amount)}
            </span>
          </div>
        ))}
      </div>
      <div className="grid gap-6" style={{ gridTemplateColumns: "1fr 300px" }}>
        <div className="flex flex-col gap-3 leading-relaxed">
          <div>
            <div className="text-muted" style={{ ...MONO, fontSize: 10 }}>
              ชำระโดยโอน / PAY BY TRANSFER
            </div>
            <b>{c.bankForVenues || "—"}</b>
          </div>
          <div>
            <div className="text-muted" style={{ ...MONO, fontSize: 10 }}>
              หมายเหตุ / NOTES
            </div>
            <div>
              Charged on attended bookings only; no-shows not charged. F&amp;F guests listed separately.
              {hasWht ? " Please send the 3% withholding tax certificate (50 ทวิ) with payment." : ""}
            </div>
            {!c.vatRegistered && <b>Full House is not VAT-registered — this is not a tax invoice.</b>}
          </div>
        </div>
        <div style={{ border: "1.5px solid #141111" }}>
          <TotRow l="รวม / Subtotal" v={amount(inv.subtotal)} />
          {c.vatRegistered && <TotRow l="ภาษีมูลค่าเพิ่ม 7% / VAT" v={amount(inv.vat)} />}
          <TotRow l="ยอดรวม / Total" v={amount(inv.total)} bold />
          {hasWht && <TotRow l="หัก ณ ที่จ่าย 3% / WHT" v={`−${amount(inv.wht)}`} muted />}
          <div className="flex items-center justify-between bg-brand px-3 py-2.5 text-white">
            <b>ยอดชำระ / Amount due</b>
            <span style={{ ...ANTON, fontSize: 24 }}>฿{amount(inv.netExpected)}</span>
          </div>
          <div className="px-3 py-2 text-center" style={{ fontSize: 11 }}>
            ({thaiBahtText(inv.netExpected)})
          </div>
        </div>
      </div>
      <Signatures left={["ผู้รับวางบิล / Received by", "วันที่ / Date ______________"]} right={["ผู้มีอำนาจลงนาม / Authorised signature", c.companyNameEn ?? ""]} />
    </Paper>
  );
}

function TotRow({ l, v, bold, muted }: { l: string; v: string; bold?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between border-b border-hair px-3 py-2">
      <span className={muted ? "text-muted" : undefined}>{l}</span>
      <span style={{ ...MONO, fontWeight: bold ? 600 : 500, color: muted ? "#6B6360" : undefined }}>{v}</span>
    </div>
  );
}

/* ───────────── D2 · receipt ───────────── */

export type ReceiptDoc = {
  number: string;
  date: ISODate;
  amount: string;
  whtDeducted: string;
  method: string;
  reference: string | null;
  voided: boolean;
  invoice: { number: string | null; periodStart: ISODate; periodEnd: ISODate; total: string };
  prior: { number: string; date: ISODate; amount: string; whtDeducted: string }[];
  balanceAfter: string;
};

export function ReceiptPaper({ c, v, r }: { c: Company; v: DocVenue; r: ReceiptDoc }) {
  const whtSoFar = r.prior.reduce((s, p) => s + Number(p.whtDeducted), 0) + Number(r.whtDeducted);
  const method = r.method === "transfer" ? "Bank transfer" : r.method === "cash" ? "Cash" : "Cheque";
  const paidInFull = Number(r.balanceAfter) <= 0;
  return (
    <Paper stamp={r.voided ? "VOID" : null}>
      <CompanyHeader c={c} title="RECEIPT" titleTh="ใบเสร็จรับเงิน" number={r.number} />
      <VenueBox
        label="ได้รับเงินจาก / RECEIVED FROM"
        v={v}
        right={
          <>
            <Cell l="วันที่ / DATE">{fmtDocDate(r.date)}</Cell>
            <Cell l="อ้างอิง / INVOICE">{r.invoice.number}</Cell>
            <div className="col-span-2">
              <Cell l="ชำระโดย / METHOD">
                {method}
                {r.reference ? ` · ref ${r.reference}` : ""}
              </Cell>
            </div>
          </>
        }
      />
      <div style={{ border: "1.5px solid #141111" }}>
        <div className="grid bg-ink text-white" style={{ gridTemplateColumns: "1fr 140px", ...MONO, fontSize: 10 }}>
          <span className="px-2.5 py-2">รายการ / DESCRIPTION</span>
          <span className="px-2.5 py-2 text-right">AMOUNT</span>
        </div>
        <RcLine d={`KOL bookings · ${periodLabel(r.invoice.periodStart, r.invoice.periodEnd)} · per ${r.invoice.number} (total ${amount(r.invoice.total)})`} v={amount(r.invoice.total)} />
        {whtSoFar > 0 && <RcLine d="Withholding tax 3% deducted by customer" v={`−${amount(whtSoFar)}`} muted />}
        {r.prior.map((p) => (
          <RcLine key={p.number} d={`Previously received · ${p.number} (${fmtDocDate(p.date)})`} v={`−${amount(p.amount)}`} muted />
        ))}
        {!paidInFull && <RcLine d="Balance still open after this payment" v={`−${amount(r.balanceAfter)}`} muted />}
        <div className="flex items-center justify-between bg-brand px-3 py-2.5 text-white">
          <b>รับชำระครั้งนี้ / Received this payment</b>
          <span style={{ ...ANTON, fontSize: 24 }}>฿{amount(r.amount)}</span>
        </div>
      </div>
      <div className="flex flex-col gap-1 leading-relaxed">
        <span>({thaiBahtText(r.amount)})</span>
        <span>
          {paidInFull ? `Invoice ${r.invoice.number} is now paid in full.` : `Invoice ${r.invoice.number} stays open: ฿${amount(r.balanceAfter)} left including withholding tax.`}{" "}
          {!c.vatRegistered && <b>Full House is not VAT-registered — this is not a tax invoice.</b>}
        </span>
      </div>
      <Signatures left={["ผู้รับเงิน / Collector", "วันที่ / Date ______________"]} right={["ผู้มีอำนาจลงนาม / Authorised signature", c.companyNameEn ?? ""]} />
    </Paper>
  );
}

function RcLine({ d, v, muted }: { d: string; v: string; muted?: boolean }) {
  return (
    <div className="grid border-t border-hair" style={{ gridTemplateColumns: "1fr 140px" }}>
      <span className={`px-2.5 py-2 ${muted ? "text-muted" : ""}`}>{d}</span>
      <span className="px-2.5 py-2 text-right" style={{ ...MONO, fontWeight: muted ? 500 : 600, color: muted ? "#6B6360" : undefined }}>
        {v}
      </span>
    </div>
  );
}

/* ───────────── D3 · 50 ทวิ ───────────── */

export type WhtDoc = {
  number: string;
  lineNo: number;
  form: "pnd3" | "pnd53";
  incomeLine: number;
  paidAt: ISODate;
  amountPaid: string;
  tax: string;
  issuedAt: ISODate;
  payee: { legalName: string; taxId: string; address: string };
  detail: string;
};

const INCOME = [
  "เงินเดือน ค่าจ้าง เบี้ยเลี้ยง โบนัส ฯลฯ ตามมาตรา 40 (1)",
  "ค่าธรรมเนียม ค่านายหน้า ฯลฯ ตามมาตรา 40 (2)",
  "ค่าแห่งลิขสิทธิ์ ฯลฯ ตามมาตรา 40 (3)",
  "ดอกเบี้ย เงินปันผล ฯลฯ ตามมาตรา 40 (4)",
  "การจ่ายเงินได้ที่ต้องหักภาษี ณ ที่จ่าย ตามคำสั่งกรมสรรพากร",
  "อื่นๆ",
];
const COPIES = [
  "ฉบับที่ 1 · สำหรับผู้ถูกหักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี",
  "ฉบับที่ 2 · สำหรับผู้ถูกหักภาษี ณ ที่จ่าย เก็บไว้เป็นหลักฐาน",
  "ฉบับที่ 3 · สำหรับผู้หักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี",
  "ฉบับที่ 4 · สำหรับผู้หักภาษี ณ ที่จ่าย เก็บไว้เป็นหลักฐาน",
];

const Box = ({ on }: { on: boolean }) => (
  <span className="inline-flex items-center justify-center" style={{ width: 13, height: 13, border: "1.2px solid #141111", fontSize: 10, marginRight: 4 }}>
    {on ? "✓" : ""}
  </span>
);

export function WhtPapers({ c, w }: { c: Company; w: WhtDoc }) {
  return (
    <>
      {COPIES.map((copy) => (
        <Paper key={copy} landscape>
          <div className="flex items-end justify-between gap-6 pb-3" style={{ borderBottom: "2px solid #141111" }}>
            <div className="flex flex-col gap-1">
              <span className="self-start bg-ink px-2 py-1 text-white" style={{ ...MONO, fontSize: 10.5, fontWeight: 600 }}>
                {copy}
              </span>
              <b style={{ fontSize: 22 }}>หนังสือรับรองการหักภาษี ณ ที่จ่าย</b>
              <span className="text-muted">ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร</span>
            </div>
            <div className="grid grid-cols-3 gap-5">
              <div className="flex flex-col">
                <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
                  เล่มที่ / เลขที่
                </span>
                <b className="text-brand" style={{ ...MONO, fontSize: 16, fontWeight: 600 }}>
                  {w.number}
                </b>
              </div>
              <div className="flex flex-col">
                <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
                  ลำดับที่ในแบบ
                </span>
                <b style={{ ...MONO, fontSize: 16, fontWeight: 600 }}>{w.lineNo}</b>
              </div>
              <div className="flex flex-col">
                <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
                  แบบ
                </span>
                <span>
                  <Box on={w.form === "pnd3"} />
                  ภ.ง.ด.3 <Box on={w.form === "pnd53"} />
                  ภ.ง.ด.53
                </span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <PartyBox title="ผู้มีหน้าที่หักภาษี ณ ที่จ่าย" name={`${c.companyNameTh ?? ""}`} taxId={c.taxId} address={c.addressTh || c.addressEn || ""} />
            <PartyBox title="ผู้ถูกหักภาษี ณ ที่จ่าย" name={w.payee.legalName} taxId={w.payee.taxId} address={w.payee.address} />
          </div>
          <div style={{ border: "1.5px solid #141111" }}>
            <div className="grid bg-ink text-white" style={{ gridTemplateColumns: "1fr 130px 140px 140px", ...MONO, fontSize: 10 }}>
              <span className="px-2.5 py-2">ประเภทเงินได้พึงประเมินที่จ่าย</span>
              <span className="px-2.5 py-2 text-center">วัน เดือน ปี ที่จ่าย</span>
              <span className="px-2.5 py-2 text-right">จำนวนเงินที่จ่าย</span>
              <span className="px-2.5 py-2 text-right">ภาษีที่หักและนำส่งไว้</span>
            </div>
            {INCOME.map((t, i) => {
              const on = i + 1 === w.incomeLine;
              return (
                <div key={i} className="grid border-t border-hair" style={{ gridTemplateColumns: "1fr 130px 140px 140px", background: on ? "#FBEDEE" : undefined, fontWeight: on ? 600 : 400 }}>
                  <span className="px-2.5 py-[5px]">
                    {i + 1}. {t}
                    {on ? ` — ค่าบริการ (${w.detail})` : ""}
                  </span>
                  <span className="px-2.5 py-[5px] text-center" style={MONO}>
                    {on ? fmtDocDateBE(w.paidAt) : ""}
                  </span>
                  <span className="px-2.5 py-[5px] text-right" style={MONO}>
                    {on ? amount(w.amountPaid) : ""}
                  </span>
                  <span className="px-2.5 py-[5px] text-right" style={MONO}>
                    {on ? amount(w.tax) : ""}
                  </span>
                </div>
              );
            })}
            <div className="grid border-t-[1.5px] border-ink" style={{ gridTemplateColumns: "1fr 130px 140px 140px", fontWeight: 600 }}>
              <span className="px-2.5 py-2">รวมเงินที่จ่ายและภาษีที่หักนำส่ง</span>
              <span />
              <span className="px-2.5 py-2 text-right" style={{ ...MONO, fontWeight: 600 }}>
                {amount(w.amountPaid)}
              </span>
              <span className="px-2.5 py-2 text-right text-brand" style={{ ...MONO, fontWeight: 600 }}>
                {amount(w.tax)}
              </span>
            </div>
            <div className="flex gap-3 border-t border-hair px-2.5 py-2">
              <span className="text-muted">รวมเงินภาษีที่หักนำส่ง (ตัวอักษร)</span>
              <b>{thaiBahtText(w.tax)}</b>
            </div>
          </div>
          <div className="mt-auto grid grid-cols-[1fr_320px] items-end gap-6">
            <div className="flex flex-col gap-2">
              <span>
                ผู้จ่ายเงิน <Box on /> หัก ณ ที่จ่าย <Box on={false} /> ออกให้ตลอดไป <Box on={false} /> ออกให้ครั้งเดียว <Box on={false} /> อื่นๆ
              </span>
              <span className="text-muted">ขอรับรองว่าข้อความและตัวเลขดังกล่าวข้างต้นถูกต้องตรงกับความจริงทุกประการ</span>
              <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
                {formLabel(w.form)} · ลำดับที่ {w.lineNo} · {w.number}
              </span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <div style={{ height: 44, width: "100%", borderBottom: "1px solid #141111" }} />
              <span>ลงชื่อ ผู้จ่ายเงิน</span>
              <span className="text-muted">วันที่ออก {fmtDocDateBE(w.issuedAt)}</span>
            </div>
          </div>
        </Paper>
      ))}
    </>
  );
}

function PartyBox({ title, name, taxId, address }: { title: string; name: string; taxId: string | null; address: string }) {
  return (
    <div className="flex flex-col gap-1 p-3" style={{ border: "1.5px solid #141111" }}>
      <span className="text-muted" style={{ ...MONO, fontSize: 10 }}>
        {title}
      </span>
      <b style={{ fontSize: 13 }}>{name || "—"}</b>
      <span>
        เลขประจำตัวผู้เสียภาษีอากร <span style={{ ...MONO, fontWeight: 600, letterSpacing: 1 }}>{spacedTaxId(taxId)}</span>
      </span>
      <span className="text-muted">{address || "—"}</span>
    </div>
  );
}
