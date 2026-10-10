/* eslint-disable @next/next/no-img-element */
import { amount } from "@/lib/money";
import { companyMissing, periodLabel, spacedTaxId, thaiBahtText, fmtTaxId } from "@/lib/tax";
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
      {/* Each sheet fills exactly one printed page whatever margins the browser keeps (Safari keeps its own),
          so the signatures never spill onto a second page; backgrounds print without the "Print backgrounds" box. */}
      <style>{`@media print {
        @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 0 }
        html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .doc-page { box-shadow: none !important; margin: 0 !important; width: 100% !important; break-after: page; break-inside: auto; }
        .doc-page { min-height: calc(100vh - 2px) !important; }
        .doc-page.doc-land { height: calc(100vh - 2px) !important; overflow: hidden; }
        .doc-page:last-child { break-after: auto; }
      }`}</style>
      <div className="no-print mx-auto mb-4 flex items-center justify-between px-4" style={{ maxWidth: landscape ? 1123 : 794 }}>
        <span className="font-mono text-[11px] font-semibold text-muted">{title}</span>
        <PrintButton />
      </div>
      <div className="flex flex-col items-center gap-6 print:gap-0">{children}</div>
    </div>
  );
}

export function Paper({
  children,
  landscape,
  stamp,
  pad,
  gap,
  fontSize,
}: {
  children: React.ReactNode;
  landscape?: boolean;
  stamp?: string | null;
  pad?: string;
  gap?: number;
  fontSize?: number;
}) {
  return (
    <div
      className={`doc-page relative bg-white text-ink ${landscape ? "doc-land overflow-hidden" : ""}`}
      style={{
        width: landscape ? 1123 : 794,
        // portrait grows when a long invoice needs a second page; the 50 ทวิ is one page per copy
        height: landscape ? 794 : undefined,
        minHeight: landscape ? undefined : 1123,
        padding: pad ?? (landscape ? "36px 44px" : "56px 60px"),
        fontSize: fontSize ?? (landscape ? 11.5 : 12),
        boxShadow: "0 24px 60px rgba(20,17,17,.15)",
        display: "flex",
        flexDirection: "column",
        gap: gap ?? (landscape ? 14 : 26),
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
          Missing: <b>{missing.join(", ")}</b>.
        </p>
        {founder && (
          <a href="/admin/settings" className="mt-4 inline-block bg-brand px-4 py-3 font-semibold text-white">
            Complete company settings →
          </a>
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

// Rows of the official form (กรมสรรพากร). `line` is the income line the amounts go on (Settings → income line).
const INCOME_ROWS: { text: string; indent?: number; line?: number }[] = [
  { text: "1. เงินเดือน ค่าจ้าง เบี้ยเลี้ยง โบนัส ฯลฯ ตามมาตรา 40 (1)", line: 1 },
  { text: "2. ค่าธรรมเนียม ค่านายหน้า ฯลฯ ตามมาตรา 40 (2)", line: 2 },
  { text: "3. ค่าแห่งลิขสิทธิ์ ฯลฯ ตามมาตรา 40 (3)", line: 3 },
  { text: "4. (ก) ค่าดอกเบี้ย ฯลฯ ตามมาตรา 40 (4) (ก)", line: 4 },
  { text: "(ข) เงินปันผล เงินส่วนแบ่งของกำไร ฯลฯ ตามมาตรา 40 (4) (ข)", indent: 1 },
  { text: "(1) กรณีผู้ได้รับเงินปันผลได้รับเครดิตภาษี โดยจ่ายจากกำไรสุทธิของกิจการที่ต้องเสียภาษีเงินได้นิติบุคคลในอัตราดังนี้", indent: 2 },
  { text: "(1.1) อัตราร้อยละ 30 ของกำไรสุทธิ", indent: 3 },
  { text: "(1.2) อัตราร้อยละ 25 ของกำไรสุทธิ", indent: 3 },
  { text: "(1.3) อัตราร้อยละ 20 ของกำไรสุทธิ", indent: 3 },
  { text: "(1.4) อัตราอื่น ๆ (ระบุ) .......... ของกำไรสุทธิ", indent: 3 },
  { text: "(2) กิจการที่ได้รับยกเว้นภาษีเงินได้นิติบุคคลซึ่งผู้รับเงินปันผลไม่ได้รับเครดิตภาษี", indent: 2 },
  { text: "(2.1) กำไรสุทธิของกิจการที่ได้รับยกเว้นภาษีเงินได้นิติบุคคล", indent: 3 },
  { text: "(2.2) เงินปันผลหรือเงินส่วนแบ่งของกำไรที่ได้รับยกเว้นไม่ต้องนำมารวมคำนวณเป็นรายได้เพื่อเสียภาษีเงินได้นิติบุคคล", indent: 3 },
  { text: "(2.3) กำไรสุทธิส่วนที่ได้หักผลขาดทุนสุทธิยกมาไม่เกิน 5 ปี ก่อนรอบระยะเวลาบัญชีปัจจุบัน", indent: 3 },
  { text: "(2.4) กำไรที่รับรู้ทางบัญชีโดยวิธีส่วนได้เสีย (equity method)", indent: 3 },
  { text: "(2.5) อื่น ๆ (ระบุ) ..........", indent: 3 },
  {
    text: "5. การจ่ายเงินได้ที่ต้องหักภาษี ณ ที่จ่าย ตามคำสั่งกรมสรรพากรที่ออกตามมาตรา 3 เตรส เช่น รางวัล ส่วนลดหรือประโยชน์ใด ๆ เนื่องจากการส่งเสริมการขาย รางวัลในการประกวด การแข่งขัน การชิงโชค ค่าแสดงของนักแสดงสาธารณะ ค่าบริการ ค่าขนส่ง ค่าจ้างทำของ ค่าจ้างโฆษณา ค่าเช่า ค่าเบี้ยประกันวินาศภัย ฯลฯ",
    line: 5,
  },
  { text: "6. อื่น ๆ (ระบุ)", line: 6 },
];
const COPIES = [
  "ฉบับที่ 1 ( สำหรับผู้ถูกหักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี )",
  "ฉบับที่ 2 ( สำหรับผู้ถูกหักภาษี ณ ที่จ่าย เก็บไว้เป็นหลักฐาน )",
  "ฉบับที่ 3 ( สำหรับผู้หักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี )",
  "ฉบับที่ 4 ( สำหรับผู้หักภาษี ณ ที่จ่าย เก็บไว้เป็นหลักฐาน )",
];
const FORMS: { n: number; label: string; key?: "pnd3" | "pnd53" }[] = [
  { n: 1, label: "ภ.ง.ด.1ก" },
  { n: 2, label: "ภ.ง.ด.1ก พิเศษ" },
  { n: 3, label: "ภ.ง.ด.2" },
  { n: 4, label: "ภ.ง.ด.2ก" },
  { n: 5, label: "ภ.ง.ด.3", key: "pnd3" },
  { n: 6, label: "ภ.ง.ด.3ก" },
  { n: 7, label: "ภ.ง.ด.53", key: "pnd53" },
];

const LINE = "1px solid #141111";
const DOTS = "1px dotted #6B6360";
const FILL: React.CSSProperties = { color: "#1B3FA0", fontWeight: 600 };

const Box = ({ on, size = 14 }: { on: boolean; size?: number }) => (
  <span
    className="inline-flex shrink-0 items-center justify-center"
    style={{ width: size, height: size, border: LINE, fontSize: size - 3, lineHeight: 1, fontWeight: 700, verticalAlign: "middle" }}
  >
    {on ? "✓" : ""}
  </span>
);

/** "2569/0033" → เล่มที่ 2569, เลขที่ 0033 */
function bookAndNo(n: string): [string, string] {
  const [a, b] = n.split("/");
  return b ? [a, b] : ["", n];
}

/** Label + value on a dotted line, the way the paper form is filled. */
function Field({ label, value, mono, className }: { label?: string; value?: React.ReactNode; mono?: boolean; className?: string }) {
  return (
    <div className={`flex min-w-0 items-end gap-2 ${className ?? ""}`}>
      {label && <span className="shrink-0">{label}</span>}
      <span className="min-w-0 flex-1 truncate px-1" style={{ borderBottom: DOTS, minHeight: 16, ...FILL, ...(mono ? { ...MONO, fontWeight: 600, letterSpacing: 0.5 } : {}) }}>
        {value || " "}
      </span>
    </div>
  );
}

function Party({
  title,
  name,
  idCard,
  taxId,
  address,
  children,
}: {
  title: string;
  name: string;
  idCard: string | null;
  taxId: string | null;
  address: string;
  children?: React.ReactNode;
}) {
  const hint = { fontSize: 9, color: "#6B6360", paddingLeft: 36, lineHeight: 1.2 };
  return (
    <div className="flex flex-col gap-0.5 px-2.5 py-1.5" style={{ border: LINE }}>
      <div className="grid items-end gap-x-4 gap-y-0.5" style={{ gridTemplateColumns: "1fr 330px" }}>
        <b>{title} :-</b>
        <Field label="เลขประจำตัวประชาชน" value={idCard ? spacedTaxId(idCard) : ""} mono />
        <Field label="ชื่อ" value={name} />
        <Field label="เลขประจำตัวผู้เสียภาษีอากร" value={taxId ? spacedTaxId(taxId) : ""} mono />
      </div>
      <span style={hint}>( ให้ระบุว่าเป็น บุคคล นิติบุคคล บริษัท สมาคม หรือ คณะบุคคล )</span>
      <Field label="ที่อยู่" value={address} />
      <span style={hint}>( ให้ระบุ เลขที่ ตรอก/ซอย หมู่ที่ ถนน ตำบล/แขวง อำเภอ/เขต จังหวัด )</span>
      {children}
    </div>
  );
}

/** D3 — the Revenue Department's 50 ทวิ form, one A4 portrait page per copy (ฉบับที่ 1–4). */
export function WhtPapers({ c, w }: { c: Company; w: WhtDoc }) {
  const [book, no] = bookAndNo(w.number);
  const individual = w.form === "pnd3";
  const cols = "1fr 96px 108px 108px";
  return (
    <>
      {COPIES.map((copy) => (
        <Paper key={copy} pad="26px 36px" gap={5} fontSize={10.5}>
          <span style={{ fontSize: 10.5 }}>{copy}</span>

          <div className="grid items-center px-2.5 py-1.5" style={{ border: LINE, gridTemplateColumns: "1fr 150px" }}>
            <div className="flex flex-col items-center">
              <b style={{ fontSize: 17 }}>หนังสือรับรองการหักภาษี ณ ที่จ่าย</b>
              <span>ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร</span>
            </div>
            <div className="flex flex-col gap-1">
              <Field label="เล่มที่" value={book} mono />
              <Field label="เลขที่" value={no} mono />
            </div>
          </div>

          <Party title="ผู้มีหน้าที่หักภาษี ณ ที่จ่าย" name={c.companyNameTh ?? c.companyNameEn ?? ""} idCard={null} taxId={c.taxId} address={c.addressTh || c.addressEn || ""} />

          <Party
            title="ผู้ถูกหักภาษี ณ ที่จ่าย"
            name={w.payee.legalName}
            idCard={individual ? w.payee.taxId : null}
            taxId={individual ? null : w.payee.taxId}
            address={w.payee.address}
          >
            <div className="mt-1 grid items-start gap-x-3" style={{ gridTemplateColumns: "230px 1fr" }}>
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span>ลำดับที่</span>
                  <span className="inline-flex h-[18px] min-w-[44px] items-center justify-center px-1" style={{ border: LINE, ...FILL, ...MONO, fontWeight: 600 }}>
                    {w.lineNo}
                  </span>
                  <span>ในแบบ</span>
                </div>
                <span style={{ fontSize: 9, color: "#6B6360", lineHeight: 1.3 }}>
                  ( ให้สามารถอ้างอิงหรือสอบยันกันได้ระหว่างลำดับที่ตามหนังสือรับรองฯ กับแบบยื่นรายการภาษีหักที่จ่าย )
                </span>
              </div>
              <div className="grid grid-cols-4 gap-x-2 gap-y-1">
                {FORMS.map((f) => (
                  <span key={f.n} className="flex items-center gap-1.5">
                    <Box on={f.key === w.form} />({f.n}) {f.label}
                  </span>
                ))}
              </div>
            </div>
          </Party>

          <div style={{ border: LINE }}>
            <div className="grid text-center" style={{ gridTemplateColumns: cols, borderBottom: LINE }}>
              <span className="flex items-center justify-center px-2 py-1">ประเภทเงินได้พึงประเมินที่จ่าย</span>
              <span className="px-1 py-1" style={{ borderLeft: LINE, lineHeight: 1.25 }}>
                วัน เดือน
                <br />
                หรือปีภาษี ที่จ่าย
              </span>
              <span className="flex items-center justify-center px-1 py-1" style={{ borderLeft: LINE }}>
                จำนวนเงินที่จ่าย
              </span>
              <span className="px-1 py-1" style={{ borderLeft: LINE, lineHeight: 1.25 }}>
                ภาษีที่หัก
                <br />
                และนำส่งไว้
              </span>
            </div>
            {INCOME_ROWS.map((r, i) => {
              const on = r.line !== undefined && r.line === w.incomeLine;
              return (
                <div key={i} className="grid" style={{ gridTemplateColumns: cols }}>
                  <span className="px-2" style={{ paddingLeft: 8 + (r.indent ?? 0) * 14, lineHeight: 1.28 }}>
                    {r.text}
                    {on && r.line === 6 && w.detail ? <span style={FILL}> {w.detail}</span> : null}
                  </span>
                  <span className="flex items-end justify-center px-1" style={{ borderLeft: LINE, ...(on ? { ...FILL, ...MONO, fontWeight: 600 } : {}) }}>
                    {on ? fmtDocDateBE(w.paidAt) : ""}
                  </span>
                  <span className="flex items-end justify-end px-1.5" style={{ borderLeft: LINE, ...(on ? { ...FILL, ...MONO, fontWeight: 600 } : {}) }}>
                    {on ? amount(w.amountPaid) : ""}
                  </span>
                  <span className="flex items-end justify-end px-1.5" style={{ borderLeft: LINE, ...(on ? { ...FILL, ...MONO, fontWeight: 600 } : {}) }}>
                    {on ? amount(w.tax) : ""}
                  </span>
                </div>
              );
            })}
            <div className="grid" style={{ gridTemplateColumns: cols, borderTop: LINE }}>
              <span className="px-2 py-1 text-right" style={{ gridColumn: "1 / span 2" }}>
                รวมเงินที่จ่ายและภาษีที่นำส่ง
              </span>
              <span className="px-1.5 py-1 text-right" style={{ borderLeft: LINE, ...FILL, ...MONO, fontWeight: 600 }}>
                {amount(w.amountPaid)}
              </span>
              <span className="px-1.5 py-1 text-right" style={{ borderLeft: LINE, ...FILL, ...MONO, fontWeight: 600 }}>
                {amount(w.tax)}
              </span>
            </div>
            <div className="flex items-center gap-3 px-2 py-1.5" style={{ borderTop: LINE }}>
              <span className="shrink-0">รวมเงินภาษีที่หักนำส่ง (ตัวอักษร)</span>
              <span className="flex-1 px-3 py-1 text-center" style={{ border: "1.5px solid #141111", ...FILL }}>
                ( {thaiBahtText(w.tax)} )
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1 px-2.5 py-1.5" style={{ border: LINE }}>
            <div className="flex items-end gap-2">
              <span className="shrink-0">เงินสะสมจ่ายเข้ากองทุนสำรองเลี้ยงชีพ ใบอนุญาตเลขที่</span>
              <Field className="flex-1" />
              <span className="shrink-0">จำนวนเงิน</span>
              <Field className="w-[110px] flex-none" />
              <span>บาท</span>
            </div>
            <div className="flex items-end gap-2">
              <span className="shrink-0">เงินสมทบจ่ายเข้ากองทุนประกันสังคม จำนวน</span>
              <Field className="w-[140px] flex-none" />
              <span>บาท</span>
            </div>
            <div className="flex items-end gap-2">
              <span className="shrink-0">เลขที่บัญชีนายจ้าง</span>
              <Field className="flex-1" />
              <span className="shrink-0">เลขที่บัตรประกันสังคม ของผู้ถูกหักภาษี ณ ที่จ่าย</span>
              <Field className="flex-1" />
            </div>
          </div>

          <div className="grid" style={{ border: LINE, gridTemplateColumns: "200px 1fr" }}>
            <div className="flex flex-col gap-0.5 px-2.5 py-1.5" style={{ borderRight: LINE }}>
              <span>ผู้จ่ายเงิน</span>
              {["(1) หักภาษี ณ ที่จ่าย", "(2) ออกภาษีให้ตลอดไป", "(3) ออกภาษีให้ครั้งเดียว", "(4) อื่น ๆ (ระบุ) .........."].map((t, i) => (
                <span key={t} className="flex items-center gap-1.5">
                  <Box on={i === 0} />
                  {t}
                </span>
              ))}
            </div>
            <div className="flex flex-col items-center gap-2 px-4 py-1.5">
              <span>ขอรับรองว่าข้อความและตัวเลขดังกล่าวข้างต้น ถูกต้องตรงกับความจริงทุกประการ</span>
              <div className="mt-3 flex w-full items-end gap-2">
                <span>ลงชื่อ</span>
                <Field className="flex-1" />
                <span>ผู้มีหน้าที่หักภาษี ณ ที่จ่าย</span>
              </div>
              <div className="flex w-full items-end gap-2">
                <span className="invisible">ลงชื่อ</span>
                <Field className="flex-1" value={fmtDocDateBE(w.issuedAt)} mono />
                <span>วัน เดือน ปี ที่ออกหนังสือรับรองฯ</span>
              </div>
            </div>
          </div>

          <div className="grid gap-4" style={{ gridTemplateColumns: "1fr 1fr", fontSize: 9, lineHeight: 1.35 }}>
            <div className="flex gap-2">
              <b className="shrink-0">คำเตือน</b>
              <span>
                ผู้มีหน้าที่ออกหนังสือรับรองการหักภาษี ณ ที่จ่าย ฝ่าฝืนไม่ปฏิบัติตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร ต้องรับโทษทางอาญาตามมาตรา 35 แห่งประมวลรัษฎากร
              </span>
            </div>
            <div className="flex flex-col">
              <b>หมายเหตุ เลขประจำตัวผู้เสียภาษีอากร (13 หลัก)* หมายถึง</b>
              <span>1. กรณีบุคคลธรรมดาไทย ให้ใช้เลขประจำตัวประชาชนของกรมการปกครอง</span>
              <span>2. กรณีนิติบุคคล ให้ใช้เลขทะเบียนนิติบุคคลของกรมพัฒนาธุรกิจการค้า</span>
              <span>3. กรณีอื่น ๆ นอกเหนือจาก 1. และ 2. ให้ใช้เลขประจำตัวผู้เสียภาษีอากร (13 หลัก)</span>
            </div>
          </div>
        </Paper>
      ))}
    </>
  );
}
