# FH Sign-in and Documents — design notes (S1, S2, D1–D3)

Source: `FH Sign-in and Documents.dc.html` (not on disk — these notes are the spec).

**Changed vs the written spec:** two sign-ins.
- **S1 · MAIN** (venue, door, KOL): LINE · Google · email + password. Built at `src/app/(auth)/sign-in/page.tsx`.
- **S1 · STAFF** (PIC + founder): email + password only, invite only, every sign-in logged. Built at `src/app/(auth)/staff/sign-in/page.tsx`.
Bottom of S1 main: white bar "KOL ใหม่? ยังไม่มีบัญชี" / "สมัครแล้วรอ Full House อนุมัติ · ทีมร้านเข้าได้ด้วยคำเชิญเท่านั้น" + red `สมัคร →` → sign-up (K0).

## S2 · Accept invite (phone, red background)
White logo 120px. Mono label `INVITE FROM NOTE · MAISON NOIR OWNER`. `YOU'RE ON THE TEAM.` Anton 80px three lines. White card: Venue · Maison Noir / Your role · Manager / Email (mono) · then hairline + "Set open slots, pick KOLs from Full House shortlists, rate nights, see invoices." (role description changes per role: owner / manager / front of house / PIC / founder / KOL).
Fields on white: Create password (Show) · Confirm password. Mono `8+ CHARACTERS · ONE NUMBER`. Button `JOIN MAISON NOIR` (ink, Anton 22). Footer "Then link LINE to get shortlist alerts".
Also allow "Continue with Google / LINE" for venue + KOL invites (not staff).

## D1 · Invoice — ใบแจ้งหนี้, bilingual, A4 portrait (794×1123 at 96dpi)
Padding 56/60, 12px text, gap 26.
- Header: left logo 120px + company block: **บริษัท ฟูลเฮาส์ เอเจนซี่ จำกัด** / Full House Agency Co., Ltd. · สำนักงานใหญ่ / Head office / address / เลขประจำตัวผู้เสียภาษี / Tax ID. Right: `INVOICE` Anton 44 red, `ใบแจ้งหนี้` 20px bold, number mono 600 14 (INV-2026-0005).
- Box (1.5px ink): left `ลูกค้า / BILL TO` venue legal TH bold, EN · branch, address, Tax ID; right 2×2: `วันที่ / DATE` 12/10/2026 · `ครบกำหนด / DUE` 19/10/2026 · `รอบบริการ / PERIOD` "5 – 11 Oct 2026 · Mon–Sun".
- Lines table (1.5px ink; header ink bg white mono 10px): `# | รายการ / DESCRIPTION | QTY | UNIT PRICE | AMOUNT` (40px / 1fr / 60 / 100 / 110). Lines like "KOL · Mint · Fri 9 Oct 2026", "KOL · Bam · Wed 7, Fri 9, Sat 10 Oct 2026" (qty 3), "F&F guests · 2 (no charge)" 0.00, "No-shows · 1 (not charged)" 0.00.
- Bottom grid `1fr 300px`: left `ชำระโดยโอน / PAY BY TRANSFER` bank line; `หมายเหตุ / NOTES` "Charged on attended bookings only; no-shows not charged. F&F guests listed separately. Please send the 3% withholding tax certificate (50 ทวิ) with payment." + bold "Full House is not VAT-registered — this is not a tax invoice." Right totals box: รวม / Subtotal · ยอดรวม / Total · หัก ณ ที่จ่าย 3% / WHT (−735.00, muted) · red bar `ยอดชำระ / Amount due` ฿23,765.00 (Anton 24) · Thai words "(สองหมื่นสามพันเจ็ดร้อยหกสิบห้าบาทถ้วน)".
- Signatures (two columns, 50px line): ผู้รับวางบิล / Received by + วันที่ / Date ______ · ผู้มีอำนาจลงนาม / Authorised signature + Full House Agency Co., Ltd.

## D2 · Receipt — ใบเสร็จรับเงิน, A4 portrait
Same header with `RECEIPT` / `ใบเสร็จรับเงิน` / RC-2026-0006. Box: `ได้รับเงินจาก / RECEIVED FROM` venue; right: `วันที่ / DATE` · `อ้างอิง / INVOICE` INV-2026-0004 · `ชำระโดย / METHOD` "Bank transfer · KBANK · ref 2610100045".
Table `รายการ / DESCRIPTION | AMOUNT`: "KOL bookings · 28 Sep – 4 Oct 2026 · per INV-2026-0004 (total 38,500.00)" 38,500.00; "Withholding tax 3% deducted by customer" −1,155.00 (muted); "Previously received · RC-2026-0005 (2 Oct 2026)" −20,000.00 (muted); red bar `รับชำระครั้งนี้ / Received this payment` ฿17,345.00.
Thai words line + "Invoice INV-2026-0004 is now paid in full. Full House is not VAT-registered — this is not a tax invoice." Signatures: ผู้รับเงิน / Collector · ผู้มีอำนาจลงนาม / Authorised signature.

## D3 · 50 ทวิ certificate — A4 landscape (1123×794), copy 1 of 4
Padding 36/44, 11.5px. Header (2px ink bottom border): black chip `ฉบับที่ 1 · สำหรับผู้ถูกหักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี`, title `หนังสือรับรองการหักภาษี ณ ที่จ่าย` 22px bold, `ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร`. Right grid: `เล่มที่ / เลขที่` **2569/0142** (red 16px) · `ลำดับที่ในแบบ` 7 · `แบบ` ☑ ภ.ง.ด.3 ☐ ภ.ง.ด.53.
Two boxes: `ผู้มีหน้าที่หักภาษี ณ ที่จ่าย` (company, tax ID spaced "0 1055 69xxx xx x", address TH) · `ผู้ถูกหักภาษี ณ ที่จ่าย` (payee legal name, tax ID, address).
Income table (ink header): `ประเภทเงินได้พึงประเมินที่จ่าย | วัน เดือน ปี ที่จ่าย | จำนวนเงินที่จ่าย | ภาษีที่หักและนำส่งไว้` rows 1–6:
1. เงินเดือน ค่าจ้าง ฯลฯ ตามมาตรา 40 (1)
2. ค่าธรรมเนียม ค่านายหน้า ฯลฯ ตามมาตรา 40 (2)
3. ค่าแห่งลิขสิทธิ์ ฯลฯ ตามมาตรา 40 (3)
4. ดอกเบี้ย เงินปันผล ฯลฯ ตามมาตรา 40 (4)
5. การจ่ายเงินได้ที่ต้องหักภาษี ณ ที่จ่าย ตามคำสั่งกรมสรรพากร — ค่าบริการ (KOL · venue · date) ← filled (pink #FBEDEE row, 600) with date dd/mm/BE, amount, tax
6. อื่นๆ
(income line configurable in settings, default 5). Total row: `รวมเงินที่จ่ายและภาษีที่หักนำส่ง` amount + tax (red). `รวมเงินภาษีที่หักนำส่ง (ตัวอักษร)` **หนึ่งร้อยหกสิบห้าบาทถ้วน**.
Footer: `ผู้จ่ายเงิน ☑ หัก ณ ที่จ่าย ☐ ออกให้ตลอดไป ☐ ออกให้ครั้งเดียว ☐ อื่นๆ` + "ขอรับรองว่าข้อความและตัวเลขดังกล่าวข้างต้นถูกต้องตรงกับความจริงทุกประการ"; signature line `ลงชื่อ ผู้จ่ายเงิน · วันที่ออก 04/10/2569`.
Print **four copies** (ฉบับที่ 1–4: 1 ผู้ถูกหักภาษีแนบแบบ, 2 ผู้ถูกหักภาษีเก็บไว้เป็นหลักฐาน, 3 ผู้หักภาษีแนบแบบ, 4 ผู้หักภาษีเก็บไว้เป็นหลักฐาน), one per page.
