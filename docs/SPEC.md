# Full House Webapp — Build Spec (9 Oct 2026 · @Peem)

> Source of truth for business rules. **Where the Claude Design files differ, the design wins** — see `docs/BUILD.md` → "Design changes to the spec".

## Decisions and scope
- **Who uses it:** founders, PICs, venue staff and KOLs, all from day one → four portals with role-based access.
- **How venues choose:** Full House curates a shortlist per venue per night, every day; the venue picks from it. No open roster browsing; founders and PICs need a shortlist builder.
- **Price visibility:** the venue sees its own price for each shortlisted KOL. Venues never see net pay, margin or another venue's price.
- **Availability:** a PIC confirms each pick with the KOL. Every venue pick waits for PIC confirmation before it is booked.
- **Pricing:** a set price per KOL per venue, the existing tiers as defaults, and a global average. Rate card with tier fallback; average computed from attended bookings.
- **F&F pay:** case by case. Venue price and net pay are optional on every booking.
- **Venue payment and KOL payout timing:** venue payment terms set per venue; KOLs paid after each night. One payout per KOL per night, released when the night locks.
- **Sign-in:** (design changed this — see BUILD.md).
- Out of scope for v1: public marketing site, the Full House Instagram, automated bank transfers (the app produces a transfer list; a person sends the money).

## Users and permissions
Four roles; company-wide finance stays with founders. Founders invite venue staff and PICs; Full House creates some KOL accounts from the roster and sends an invite; other KOLs sign up themselves and wait for a founder's approval.
- **Founder** — Full House partners — desktop.
- **PIC** — staff who build shortlists and run venue nights — phone.
- **Venue** — several users per venue: owner, manager or front of house — phone and desktop.
- **KOL / F&F** — talent and friends-and-family guests; F&F guests without an account are added by a PIC — phone.

| Data | Founder | PIC | Venue | KOL / F&F |
|---|---|---|---|---|
| Roster and profiles | All | All, except ID and bank | Shortlisted people only: photos, nickname, type, followers | Own profile |
| IG handle | Yes | Yes | Yes — always (changed by Peem, 10 Oct 2026; spec said only after a booking is confirmed) | Own |
| Venue price per KOL | Edit | Their venues | Own venue only | No |
| Net pay to the KOL | Edit | Yes | No | Own only |
| Global average price, margin, P&L | Yes | Margin and global average for their venues (KPI); no P&L | No | No |
| ID, tax and bank details | Yes, every view logged | No | No | Own |
| Bookings | All | Assigned venues | Own venue | Own |
| Invoices and receipts | All | No | Own venue | No |
| Payouts and 50 ทวิ certificates | All | No | No | Own |

## Data model (implemented in `src/db/schema.ts`)
Everything joins on stable IDs. Prices and pay are copied onto each booking when created, so a later rate change never rewrites past bookings, invoices or payouts. Entities: User, Person (replaces 3 Master List tabs; can sit on several lists), Payee details (encrypted, every view logged), Consent (PDPA, photo sharing, KOL Notice version), Venue (merges Venue CRM + invoice Clients; 9 pipeline stages Lead→Lost), Venue contact (one main), Tier (offer × fee tier → default venue price + net pay), Rate (person × venue, history kept), Venue night (open slots, times, dress code), Shortlist (one per venue night), Shortlist item (price copied when published), Booking, Change log (never edited/deleted), Content post, Incident, Invoice + lines (number stored once), Receipt (several per invoice), Venue WHT certificate, Payout, Payment (several per payout), WHT certificate (number BE-year/4 digits, form ภ.ง.ด.3/53, line no.), Expense (12 categories), Settings (one record, founders only).

## Business rules
Only **Attended** bookings reach invoices, payouts and the P&L. Every status change goes into the change log with who, when and why. A venue that passes with "Not a fit" blocks that KOL from its shortlists until a founder lifts the block.

### Pricing
The real price is per KOL, per venue, per night: the PIC (or founder) sets venue price and net pay on each shortlist item, on the suggested row before adding or in the shortlist after. Prices vary by day. The starting price is, in order: 1. this KOL's last price at this venue on the same weekday; 2. their last price at this venue on any day; 3. the rate for this KOL at this venue; 4. the tier default for the KOL's offer and fee tier. Rates and tiers are founder-set fallbacks. The price is fixed once the venue sends a pick; venue price and net pay are copied onto the booking. Shortlists save as a draft as they're built; the venue sees nothing until publish.
Global average = mean venue price of a KOL's attended bookings across all venues over the last 90 days; shown beside the rate card with average net pay and average margin, to founders, and to PICs for their own venues.

### Shortlists and bookings
- One shortlist per venue per night, publishable up to a month ahead once the venue has set that night's slots. A KOL can sit on several venues' shortlists the same night, and drops off the others once booked at one. The builder hides Blacklisted and Inactive people, anyone blocked at that venue, and anyone already requested or confirmed elsewhere that night.
- The builder sorts by days since last attended, then venue rating, and shows the venue's budget left for the week.
- A night is a business date: anything before 06:00 belongs to the previous night.
- One person cannot be requested or confirmed at two venues on the same night.

### Opening slots
Each venue gives open slots per night; every night can differ. No slots → no shortlist. Venues can set slots a month ahead; should be in by 20:00 that day.
- Owner or manager sets slots in the portal; a founder can enter them on the venue's behalf.
- Slots count everyone booked, KOLs and F&F alike. The PIC decides how many go on each shortlist.
- Requested + confirmed can never exceed open slots. When a KOL declines, the slot reopens and the venue can pick again from the same shortlist.
- The venue can change slots until it confirms its picks, but can't go below the number already confirmed without cancelling first.
- Venues, PICs and founders all see slots filled vs open.

### Blacklist
- Founders and PICs blacklist; only founders lift. Each needs a reason, in the audit trail; founders are notified when a PIC blacklists. Blacklisted → can't be shortlisted, requested, confirmed or checked in anywhere; door search shows "Not allowed" without the reason.
- Blacklisting cancels future bookings and tells affected venues and PICs they're no longer available (venues never see the reason). Applies to F&F too.
- New self sign-ups are checked against blacklisted people by IG handle, phone, email and ID number; any match is held for a founder.
- Pay already earned stays payable unless a founder puts the payout on hold.

### Check-in and check-out
- PIC or the venue's front of house can check a guest in/out or mark No-show; who and when recorded. (Design: PIC doesn't check out.)
- Venue schedule e.g. in by 22:30, stay until 03:30, changeable per night. Check-in → Attended; > 15 min after check-in time → late. Check-out records exit; before check-out time → early. Founders see both flags. Times after midnight belong to the same night.
- PIC and venue disagree → Disputed; out of invoices and payouts until a founder decides.
- A night locks at 04:00 next morning, or check-out + 30 min if later. After that founders and the venue's PIC can still change a status with a reason, and the night's payouts are released. A change after payout creates an adjustment: underpaid → top-up; overpaid → comes off the next payout.

### Billing
- Week = Monday–Sunday, Bangkok time.
- Venue is charged the sum of venue prices on its Attended bookings, no fee on top (FH earns venue price − net pay). No-shows never charged; no same-night replacement.
- Invoice timing per venue terms: prepaid weekly budget, after the week, or per night. Due = invoice date + terms days (default 7); unpaid past due → overdue.
- Unspent budget = weekly budget − attended venue prices → refunded, carried over or kept per venue policy.
- VAT off while not VAT-registered. Titles ใบแจ้งหนี้ and ใบเสร็จรับเงิน, never ใบกำกับภาษี. Dashboard tracks gross receipts this year vs the ฿1.8M VAT threshold.
- Venue withholds 3%: WHT = subtotal × 3%, expected = total − WHT; venue's WHT certificate tracked until received.
- Numbers INV-2026-0001 / RC-2026-0001 assigned when issued, reset each calendar year, never reused. A voided invoice keeps its number.

### Payouts and tax (tax rules in their own module: `src/lib/tax.ts`)
- Paid per night. Gross = sum of net pay on that KOL's Attended bookings that night; released when the night locks; due that day.
- WHT = gross × 3% rounded to 2 decimals, every payment, no minimum. Net = gross − WHT. Part payment carries a pro-rata share of WHT.
- Payment blocked while legal name, tax ID, address, bank account or PromptPay is missing, or not verified 20+.
- Form by payee type only: individuals ภ.ง.ด.3, companies ภ.ง.ด.53.
- One 50 ทวิ per payment with WHT. Number (BE year / 4 digits, e.g. 2569/0001) fixed at issue. Line number follows the order of that month's filing for that form. Prints income line 5 (configurable), four copies, tax in Thai words.
- Monthly filing list due the 7th of next month, or the 15th online.

### P&L
- Revenue by night = sum of (venue price − net pay) on Attended bookings.
- Cash view = venue receipts after venue WHT − KOL payments − expenses.
- While not VAT-registered, expenses count at full amount.

## Features by role (summary — screens are in the design files)
- **Venue portal:** owner (all + invite/remove users), manager (slots, pick, rate, invoices, reports), front of house (tonight's list, check in/out, no-show; no prices). Home (tonight + week, slots filled vs open, budget meter), shortlist (cards with 3 photos, nickname, type/subtype, followers, venue price, times here, avg rating; pick or pass with reason Not a fit / Not tonight / Too expensive / Other; confirm picks), requests & bookings, check-in, rate the night (1–5 + comment), invoices & receipts (download, upload WHT cert), weekly report (KOLs attended, followers reached, content links).
- **KOL app:** onboarding (pre-filled when FH created the account: photos, payee details, ID copy, 20+, PDPA, photo-sharing consent, KOL Notice), bookings (offers to accept/decline, upcoming nights, night brief: times, dress code, handles to tag, PIC contact), content links, earnings (net pay per booking, payouts, 50 ทวิ downloads), profile (editing bank details → founder review).
- **PIC app (phone):** confirm queue, tonight + shortlists (incl. F&F; prices from rate card), check-in (Attended/No-show, arrival time, actual pax, walk-in F&F), incident note, My KPI (margin, nights run, attendance/no-show rate, venue ratings; week/month).
- **Founder admin:** dashboard, roster (search/filter, merge duplicates, status, tiers, lists, blacklist), person profile, rate card grid, shortlist builder, bookings board, venues (pipeline, profile, contacts, terms, users), billing, pay run (export transfer list), tax, expenses, P&L, settings/users/audit log.

## Problems in the Sheets the app must not copy
VAT added though not registered (VAT off; no tax-invoice wording) · placeholder company details (documents can't be issued until company settings are complete) · inconsistent WHT/form rules (one rule, one form rule, tax module) · joins on typed names (stable IDs) · recalculated certificate numbers (assigned once, stored) · P&L missing agency fee and counting venue cash before WHT (revenue includes fees; cash after venue WHT) · fixed years/months/venues/row limits (none) · blank status shown as Approved (status required; venue sees only its own statuses) · Fillout responses retyped (onboarding writes straight to person + payee) · "Not a fit" free text (fixed pass reasons) · Billing counts F&F as KOLs (split KOL/F&F everywhere) · CRM/billing/invoices unlinked, venue WHT certs untracked (one venue record) · duplicate handles (unique; merged on import) · pay day ignores holidays (holiday list in settings).

## Security, PDPA and notifications
- Access control lives in the database (grants + RLS — `sql/03_access.sql`). A venue user can never load another venue's data, even through a direct link.
- Sensitive data (tax ID, bank account, ID copy, address) encrypted field by field, shown only to founders and the KOL, every view logged.
- Photos private, served through short-lived links; venue views carry a light Full House watermark.
- Consents with timestamps; a new KOL Notice version asks KOLs to accept again.
- Deletion requests: anonymise profile/photos/contact; keep payment and tax records as the law requires.
- Audit trail: every change to every record with who, when, before/after, reason where required. Nothing hard-deleted. Every record has a History tab; founders see the full change log. Sign-ins and ID/bank views logged.
- Notifications: email + LINE (Full House LINE OA): shortlist published, pick confirmed/declined, booking reminder, payment sent, invoice issued.
- Time: Asia/Bangkok; nights cut off at 06:00. Daily backups; CSV export of every list for the accountant.

## Build order
1. Fix the Sheets now (VAT off, company details, WHT rule). 2. Design (done). 3. Core build: sign-in and roles · import people (merge duplicates) and venues · tiers and rate card · shortlist builder · venue portal · PIC confirm queue and check-in · KOL onboarding. 4. Money build: invoices and receipts, payouts and pay run, tax module and certificates, expenses, P&L. 5. Parallel run 2–3 weeks. 6. Retire the Sheets.
Certificate numbering starts at 2569/0001.

## Open questions settled by Peem (9 Oct 2026)
PIC sees net pay: yes · no-shows never charged, no replacement · WHT 3% every payment, no minimum · KOLs paid after each night · shortlist stays open until the venue confirms · venue can pick over weekly budget: warn but allow · F&F appear in shortlists when a PIC adds them · no venue fee on top · email + LINE notifications · brand colour from the logo · everyone booked counts against slots · PIC decides shortlist size · slots requested by 20:00 · night locks 04:00 or check-out + 30m · PICs see venue prices and margin for their venues · shortlists up to a month ahead · LINE OA exists · founders and the venue's PIC fix locked nights with a reason (adjustments after payout) · late = > 15 min after check-in time.
