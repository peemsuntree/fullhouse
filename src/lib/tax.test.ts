import { describe, expect, it } from "vitest";
import {
  type BillBooking,
  certNumber,
  companyMissing,
  filingDue,
  fmtTaxId,
  grossForNet,
  invoiceBalance,
  invoiceLines,
  invoiceTotals,
  kolWht,
  namesMatch,
  nightsLabel,
  partPaymentWht,
  payByDate,
  payoutBlockReason,
  payoutDelta,
  periodLabel,
  pickCarryOvers,
  planNetting,
  receiptWht,
  reconcileBudget,
  signedWht,
  splitPayment,
  thaiBahtText,
  unspentBudget,
  whtFormFor,
} from "./tax";

describe("tax", () => {
  it("withholds 3% on every payment with no minimum", () => {
    expect(kolWht("5500")).toEqual({ gross: "5500.00", wht: "165.00", net: "5335.00" });
    expect(kolWht("100")).toEqual({ gross: "100.00", wht: "3.00", net: "97.00" });
    expect(kolWht("333.33").wht).toBe("10.00");
  });
  it("splits WHT pro-rata on part payments", () => {
    expect(partPaymentWht("2000", "60", "1000")).toBe("30.00");
  });
  it("picks the form by payee type only", () => {
    expect(whtFormFor("individual")).toBe("pnd3");
    expect(whtFormFor("company")).toBe("pnd53");
  });
  it("formats certificate numbers", () => {
    expect(certNumber(2569, 1)).toBe("2569/0001");
    expect(certNumber(2569, 142)).toBe("2569/0142");
  });
  it("computes filing due dates", () => {
    expect(filingDue("2026-10-20")).toBe("2026-11-07");
    expect(filingDue("2026-12-01", true)).toBe("2027-01-15");
  });
  it("totals invoices without VAT and with venue WHT", () => {
    expect(invoiceTotals("24500", { venueWithholds: true, vatRegistered: false })).toEqual({
      subtotal: "24500.00", vat: "0.00", total: "24500.00", wht: "735.00", netExpected: "23765.00",
    });
  });
  it("reads baht in Thai", () => {
    expect(thaiBahtText("23765")).toBe("สองหมื่นสามพันเจ็ดร้อยหกสิบห้าบาทถ้วน");
    expect(thaiBahtText("17345")).toBe("หนึ่งหมื่นเจ็ดพันสามร้อยสี่สิบห้าบาทถ้วน");
    expect(thaiBahtText("165")).toBe("หนึ่งร้อยหกสิบห้าบาทถ้วน");
    expect(thaiBahtText("21")).toBe("ยี่สิบเอ็ดบาทถ้วน");
    expect(thaiBahtText("11")).toBe("สิบเอ็ดบาทถ้วน");
    expect(thaiBahtText("1000000")).toBe("หนึ่งล้านบาทถ้วน");
    expect(thaiBahtText("2100001.50")).toBe("สองล้านหนึ่งแสนเอ็ดบาทห้าสิบสตางค์");
  });
});

describe("payouts", () => {
  it("moves the pay day past holidays", () => {
    expect(payByDate("2026-10-09", 1, [])).toBe("2026-10-10");
    // night Mon 12 Oct → due Tue 13 Oct (holiday) → Wed 14 Oct
    expect(payByDate("2026-10-12", 1, ["2026-10-13"])).toBe("2026-10-14");
    expect(payByDate("2026-04-12", 1, ["2026-04-13", "2026-04-14", "2026-04-15"])).toBe("2026-04-16");
  });
  it("labels blocked payouts", () => {
    expect(payoutBlockReason(["tax_id"])).toBe("NO TAX ID");
    expect(payoutBlockReason(["bank_book", "verified_20"])).toBe("NO BOOK BANK COPY · NOT VERIFIED 20+");
    expect(payoutBlockReason([])).toBeNull();
  });
  it("matches book bank names ignoring titles and spacing", () => {
    expect(namesMatch("นางสาว สุพิชชา กิตติ", "สุพิชชา  กิตติ")).toBe(true);
    expect(namesMatch("Ms. Supitcha K.", "supitcha k")).toBe(true);
    expect(namesMatch("Supitcha K.", "Thana W.")).toBe(false);
  });
  it("signs WHT on negative adjustments", () => {
    expect(signedWht("2000")).toEqual({ gross: "2000.00", wht: "60.00", net: "1940.00" });
    expect(signedWht("-2000")).toEqual({ gross: "-2000.00", wht: "-60.00", net: "-1940.00" });
  });
  it("computes the per-booking delta against settled lines", () => {
    // paid 5,500 for Tar; dispute decided no-show → −5,500
    expect(payoutDelta([{ bookingId: "t", amount: "0" }], [{ bookingId: "t", amount: "5500" }])).toEqual([{ bookingId: "t", amount: "-5500.00" }]);
    // paid nothing for Bam's second booking, now attended → +3,000 top-up
    expect(
      payoutDelta(
        [
          { bookingId: "a", amount: "2000" },
          { bookingId: "b", amount: "3000" },
        ],
        [{ bookingId: "a", amount: "2000" }],
      ),
    ).toEqual([{ bookingId: "b", amount: "3000.00" }]);
    // nothing changed → nothing to do
    expect(payoutDelta([{ bookingId: "a", amount: "2000" }], [{ bookingId: "a", amount: "2000.00" }])).toEqual([]);
  });
  it("splits part payments pro-rata and closes the last part exactly", () => {
    expect(splitPayment("2000", "60", "1000")).toEqual({ gross: "1000.00", wht: "30.00", net: "970.00" });
    expect(splitPayment("1000", "30", "1000")).toEqual({ gross: "1000.00", wht: "30.00", net: "970.00" });
    expect(splitPayment("3333.33", "100", "1111.11")).toEqual({ gross: "1111.11", wht: "33.33", net: "1077.78" });
    expect(grossForNet("2000", "60", "970")).toBe("1000.00");
    expect(grossForNet("2000", "60", "5000")).toBe("2000.00");
  });
  it("nets an overpayment off the next payout", () => {
    // overpaid 2,000 (WHT 60) on a disputed night; next payout 3,000 (WHT 90)
    const r = planNetting([{ id: "p", gross: "3000", wht: "90" }], [{ id: "n", remGross: "-2000", remWht: "-60" }]);
    expect(r.transfer).toBe("970.00");
    expect(r.payments).toEqual([
      { payoutId: "p", gross: "3000.00", wht: "90.00", amount: "2910.00" },
      { payoutId: "n", gross: "-2000.00", wht: "-60.00", amount: "-1940.00" },
    ]);
    // the 50 ทวิ shows what was really paid this time: 1,000 / 30
    expect(r.certs).toEqual([{ payoutId: "p", gross: "1000.00", wht: "30.00" }]);
  });
  it("never nets below zero; the rest of the overpayment waits", () => {
    const r = planNetting([{ id: "p", gross: "1500", wht: "45" }], [{ id: "n", remGross: "-2000", remWht: "-60" }]);
    expect(r.transfer).toBe("0.00");
    expect(r.payments[1]).toEqual({ payoutId: "n", gross: "-1500.00", wht: "-45.00", amount: "-1455.00" });
    expect(r.certs).toEqual([{ payoutId: "p", gross: "0.00", wht: "0.00" }]);
  });
  it("without overpayments pays each payout in full", () => {
    const r = planNetting(
      [
        { id: "a", gross: "2000", wht: "60" },
        { id: "b", gross: "5500", wht: "165" },
      ],
      [],
    );
    expect(r.transfer).toBe("7275.00");
    expect(r.certs.map((c) => c.wht)).toEqual(["60.00", "165.00"]);
  });
});

describe("billing", () => {
  const b = (id: string, nick: string, night: string, status: string, price: string | null, kind: "kol" | "ff" = "kol"): BillBooking => ({
    id,
    personId: nick,
    nickname: nick,
    kind,
    night,
    status,
    venuePrice: price,
  });
  it("labels nights compactly", () => {
    expect(nightsLabel(["2026-10-10", "2026-10-07", "2026-10-09"])).toBe("Wed 7, Fri 9, Sat 10 Oct 2026");
    expect(nightsLabel(["2026-09-30", "2026-10-01"])).toBe("Wed 30 Sep, Thu 1 Oct 2026");
    expect(periodLabel("2026-10-05", "2026-10-11")).toBe("5 – 11 Oct 2026");
    expect(periodLabel("2026-09-28", "2026-10-04")).toBe("28 Sep – 4 Oct 2026");
  });
  it("groups lines by person and price, lists F&F and no-shows uncharged, leaves disputes out", () => {
    const r = invoiceLines([
      b("1", "Mint", "2026-10-09", "attended", "3000"),
      b("2", "Kao", "2026-10-09", "attended", "3000"),
      b("3", "Bam", "2026-10-07", "attended", "5000"),
      b("4", "Bam", "2026-10-09", "attended", "5000"),
      b("5", "Bam", "2026-10-10", "attended", "5000"),
      b("6", "Oat", "2026-10-10", "attended", "3500"),
      b("7", "Fern", "2026-10-09", "attended", null, "ff"),
      b("8", "Fern", "2026-10-10", "attended", null, "ff"),
      b("9", "Tar", "2026-10-10", "no_show", "8000"),
      b("10", "June", "2026-10-10", "disputed", "4000"),
    ]);
    expect(r.lines.map((l) => [l.description, l.qty, l.amount])).toEqual([
      ["KOL · Bam · Wed 7, Fri 9, Sat 10 Oct 2026", 3, "15000.00"],
      ["KOL · Kao · Fri 9 Oct 2026", 1, "3000.00"],
      ["KOL · Mint · Fri 9 Oct 2026", 1, "3000.00"],
      ["KOL · Oat · Sat 10 Oct 2026", 1, "3500.00"],
      ["F&F guests · 2 (no charge)", 2, "0.00"],
      ["No-shows · 1 (not charged)", 1, "0.00"],
    ]);
    expect(r.subtotal).toBe("24500.00");
    expect(r.disputed.map((x) => x.id)).toEqual(["10"]);
    expect([r.kolCount, r.ffCount]).toEqual([6, 2]);
  });
  it("splits a person's nights at different prices", () => {
    const r = invoiceLines([b("1", "Bam", "2026-10-07", "attended", "4500"), b("2", "Bam", "2026-10-09", "attended", "5000")]);
    expect(r.lines.length).toBe(2);
    expect(r.subtotal).toBe("9500.00");
  });
  it("charges F&F only when a venue price was set", () => {
    const r = invoiceLines([b("1", "Fern", "2026-10-09", "attended", "1500", "ff")]);
    expect(r.lines[0].description).toBe("F&F · Fern · Fri 9 Oct 2026");
    expect(r.subtotal).toBe("1500.00");
  });
  it("reconciles a prepaid budget", () => {
    expect(unspentBudget("40000", "36000")).toEqual({ unspent: "4000.00", over: "0.00" });
    expect(unspentBudget("40000", "42500")).toEqual({ unspent: "0.00", over: "2500.00" });
  });
  it("turns unspent budget into a venue credit per policy", () => {
    expect(reconcileBudget("40000", "10500", "refund")).toEqual({ unspent: "29500.00", over: "0.00", credit: { kind: "refund", amount: "29500.00", status: "open" } });
    expect(reconcileBudget("40000", "36000.50", "carry_over").credit).toEqual({ kind: "carry_over", amount: "3999.50", status: "open" });
    expect(reconcileBudget("40000", "36000", "keep").credit).toEqual({ kind: "kept", amount: "4000.00", status: "kept" });
  });
  it("makes no credit when the budget is used exactly or overspent", () => {
    expect(reconcileBudget("40000", "40000", "refund")).toEqual({ unspent: "0.00", over: "0.00", credit: null });
    expect(reconcileBudget("40000", "42500", "carry_over")).toEqual({ unspent: "0.00", over: "2500.00", credit: null });
  });
  it("deducts carry-overs oldest first without taking the budget below zero", () => {
    const c = (id: string, weekStart: string, amount: string) => ({ id, weekStart, amount });
    expect(pickCarryOvers("40000", [c("b", "2026-10-05", "1500"), c("a", "2026-09-28", "4000")])).toEqual({
      picked: [c("a", "2026-09-28", "4000"), c("b", "2026-10-05", "1500")],
      total: "5500.00",
    });
    // a credit bigger than what's left waits; a smaller later one still fits
    const r = pickCarryOvers("10000", [c("a", "2026-09-21", "8000"), c("b", "2026-09-28", "5000"), c("c", "2026-10-05", "2000")]);
    expect(r.picked.map((x) => x.id)).toEqual(["a", "c"]);
    expect(r.total).toBe("10000.00");
    expect(pickCarryOvers("40000", []).total).toBe("0.00");
  });
  it("tracks receipts against total and venue WHT (F9 example)", () => {
    const inv = { total: "38500", wht: "1155" };
    const first = { amount: "20000", whtDeducted: receiptWht(inv, { cashLeft: "37345", whtLeft: "1155" }, "20000") };
    expect(first.whtDeducted).toBe("618.56");
    const mid = invoiceBalance(inv, [first]);
    expect(mid.status).toBe("part_paid");
    expect(mid.cashLeft).toBe("17345.00");
    const second = { amount: "17345", whtDeducted: receiptWht(inv, mid, "17345") };
    expect(second.whtDeducted).toBe("536.44");
    const end = invoiceBalance(inv, [first, second]);
    expect(end.status).toBe("paid");
    expect(end.left).toBe("0.00");
  });
  it("formats tax IDs and checks company details", () => {
    expect(fmtTaxId("1103700123456")).toBe("1-1037-00123-45-6");
    expect(companyMissing({ companyNameTh: "บริษัท", companyNameEn: "Co", taxId: null, addressEn: "x" })).toEqual(["tax ID (13 digits)"]);
    expect(companyMissing({ companyNameTh: "บริษัท", companyNameEn: "Co", taxId: "0105569000001", addressEn: "x" })).toEqual([]);
  });
});
