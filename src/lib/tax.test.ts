import { describe, expect, it } from "vitest";
import { certNumber, filingDue, invoiceTotals, kolWht, partPaymentWht, thaiBahtText, whtFormFor } from "./tax";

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
