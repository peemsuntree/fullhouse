# FH Founder Mobile — design notes (M1–M7)

Source: `FH Founder Mobile.dc.html` (not on disk — these notes are the spec). "Decisions on the go · heavy screens (rate guide, tax, P&L, billing) stay desktop-first."
Phone 390, page `#F5F2EF`. Bottom tab bar ×5: `TODAY` · `INBOX` (badge = open items) · `PEOPLE` · `MONEY` (badge = payouts due) · `MORE`. Tab = Anton 13px + tiny red mono badge under it; active = red text + 3px red top border.

## M1 · Today — all venues tonight (`/admin/m`)
- Top row: logo 28px · role switch box `FOUNDER | PIC ⇄` (1.5px ink border, mono 600 10px, FOUNDER active ink).
- `SAT 10 OCT · LOCKS 04:00` label + `TONIGHT` Anton 52px.
- Red block, 3 columns: ARRIVED `11/17` · MARGIN `฿28.7K` (sum venue price − net pay of tonight's attended+confirmed) · VENUES `5` (Anton 34px white).
- Button card (2px ink border): `{n} NEED YOU` Anton 22px + "1 dispute · applications · low-margin sends" + red `→` → Inbox.
- Venue list card: per venue — name Anton 20px + `4/7` arrived/booked (mono 600 13px); segments bar 5px (green arrived, grey waiting, amber disputed, red no-show); mono 11px `PIC Peem · ฿9,500` + right flag ("1 disputed" amber / "1 slot unfilled").
- 2×2 stats: CASH `฿184,300` · PAYOUTS DUE AM `9 · ฿31,980` · OVERDUE `฿22,000` (red) · VAT THRESHOLD `34%`.

## M2 · Inbox — everything waiting on a founder (`/admin/m/inbox`)
`INBOX <red n>` Anton 48px. Cards (white, 4px left edge colour) with: tag (mono 600 10px coloured chip) · time (right) · title 15px bold · sub 12px muted · two action buttons (left ink, right white) → after action: green bar with result label + `UNDO`.
Item kinds (derive from data):
- DISPUTE (amber): "Tar @ Maison Noir" — "PIC: Attended 22:41 · Venue: No-show. Out of invoice + payout until you decide." → `Attended` / `No-show` (opens M3 for reason).
- APPLICATION (red soft): "Noon · DJ · 9.8K" — "No duplicate, no blacklist match, 20+ declared. 4 photos + IG screenshot." → `Approve` / `Review` (M4).
- LOW MARGIN (amber): "Nat → Sugar Ray · Benz" — "Venue ฿7,000 / net ฿5,600 · margin 20%. Shortlist not yet published." → `Allow` / `Ask Nat` (margin % below settings.low_margin_pct on draft shortlist items).
- HELD SIGN-UP (red): "Krista matches blacklisted Kris" — "Same phone and ID number." → `Reject` / `Link + block`.
- PAYOUT BLOCKED (grey): "Oat · ฿2,134 net" — "No book bank copy. Reminder sent by LINE." → `Remind again` / `Hold`.
- SLOTS (grey): "Thu 15 · 3 venues without slots" — "Lumen, Velvet Room, Neon Garden." → `Nudge venues` / `Enter for them`.

## M3 · Decide a disputed booking (`/admin/m/disputes/[id]`)
`← INBOX`, amber chip `DISPUTED`, name Anton 48px, mono `Maison Noir · Sat 10 Oct · ฿8,000 / ฿5,500`.
Two cells: `PIC · PEEM` ATTENDED (green Anton 24) `22:41 · pax 1` | `VENUE · FAI (DOOR)` NO-SHOW (red) `marked 23:10`.
EVIDENCE card: content link posted (time + tag), PIC note/incident, "No check-out recorded".
DECISION: two big toggle buttons ATTENDED (green when selected) / NO-SHOW (red when selected).
`REASON (REQUIRED · LOGGED)` textarea.
Consequence text: attended → "Maison Noir is billed ฿8,000 · Tar is paid ฿5,335 net (after 3% WHT) in the morning pay run · venue and PIC get a LINE note." / no-show → "Not billed, not paid · counts as a no-show on Tar's record · venue and PIC get a LINE note."
Sticky bottom: `CONFIRM ATTENDED` red button Anton 20 → `resolveDispute(u, id, outcome, reason)`.

## M4 · Applications — review one at a time (`/admin/m/applications`)
`APPLICATIONS` Anton 40 + `1 / 3` position. Photos: 110px 9:16 IG screenshot (2px ink border, label "1 · IG PROFILE") + 2×2 grid of photos. Nickname Anton 44, mono `@noon.wav · DJ · House · 9.8K`. Check chips: `✓ NO DUP` / `✓ NO BLACKLIST` / `✓ 20+` (green soft), `REFERRAL · OAT` (grey), `POSSIBLE DUP · @ploy.lives` (amber). Facts: Age / Area / Nights / TikTok / Past work. Decided → coloured bar ("✓ Approved · onboarding invite sent", "Waitlisted · added to Reserve", "Declined · polite email sent").
Sticky bottom: `Decline` (outline grey) · `Waitlist` (outline ink) · `APPROVE` (red, 1.4fr) + `NEXT APPLICANT →` link. Uses `decideJoinApplication`.

## M5 · Pay run (built by the money build — `/admin/m/payrun`)
## M6 · Person quick view — status, payee, blacklist (`/admin/m/people`, `/admin/m/people/[id]`)
Search box (`mint`). 120px 3:4 photo + nickname Anton 44 + `@mint.ss · Model · 48.2K` + status chip (ACTIVE green / BLACKLISTED red) + list chip `MAIN · KOL` (1px ink).
3 stats: NIGHTS 90D · RATING · AVG MARGIN. Facts: PIC / Last night / Next booking / Payee "✓ Ready to pay" (green) / Incidents "1 · lateness, Aug".
Button "View ID / book bank (logged)" (outline ink) → logs `view_id_copy` / `view_bank_book` in access_log.
`Blacklist…` (outline red) → inline panel (2px red border): `BLACKLIST MINT?` + "Cancels 2 future bookings and tells their venues she's unavailable. Venues never see the reason." + reason box (required, founders only) + Cancel / Blacklist (red). When blacklisted: `Lift blacklist…`.

## M7 · More — every admin area (`/admin/m/more`)
`MORE` Anton 48. Groups (mono 10px heading + white card rows with right-side red mono hint):
- PEOPLE + VENUES: Roster `276` · Applications `5` · Venues `11` · Blacklist `3`
- MONEY: Billing `3 to issue` · Payments received `1 overdue` · Pay run `9 due` · Tax · P&L · Expenses `BEST ON DESKTOP` (grey)
- SET-UP: Price guide `BEST ON DESKTOP` · Settings and users · Audit log
Bottom: `FOUNDER | SWITCH TO PIC ⇄` toggle (1.5px ink border).
