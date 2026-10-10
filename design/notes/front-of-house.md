# FH Front of House — design notes (H1–H5)

Source: `FH Front of House.dc.html` in the Claude Design project (not on disk — these notes are the spec).
Venue role "front of house": **tonight's door list only · no prices, no ratings, no invoices · phone + desktop share live data.**
Light theme: page `#F5F2EF`, cards white, hairlines `#E2DCD7` / `#EFEAE6`.

Bottom tab bar (phone): 2 tabs — `GUEST LIST` · `ACCOUNT` (Anton 14px; active = red text + 3px red top border).
Desktop (1440): 220px white sidebar (logo 110px, chip `MAISON NOIR · DOOR` as mono 11px with 1px #CFC7C1 border, nav "Guest list" (active red bg) / "Account", footer "Fai / FRONT OF HOUSE").

## H1 · Guest list (phone) — tap a name for detail
Header block (padding 8/16/14, border-bottom):
- Row: black chip `MAISON NOIR · DOOR` (mono 600 11px, ink bg, white) … right: `FAI` (mono 11px muted).
- Row: left: mono label `SAT 10 OCT · IN BY 22:30 · UNTIL 03:30`, big `TONIGHT` (Anton 44px). Right: label `INSIDE`, value `{inside}<red>/</red>{total}` Anton 64px.
- Segments bar: one 6px segment per guest, gap 3px: in = `#1F9D55`, out = `#141111`, no-show / no entry = `#D6121F`, waiting = `#E2DCD7`.
- Search: white, 1px border, 48px, `⌕` + "Search nickname or IG".
- If the search (≥2 chars) matches a **blacklisted** person (use `app.door_check(q)`): red banner `KRIS · NOT ALLOWED` (Anton 24px) + "Do not let in. Call your PIC if there's a problem." + big ✕. (H2 is the full-screen version.)
- Filter tabs grid ×4: All / Waiting / Inside / Done (Done = out, no-show, no entry). Active = ink bg white text.

Guest rows (padding 12/16, border-bottom), button opens detail sheet:
- 48px photo (striped placeholder if none, `opacity .45` when no-show), nickname Anton 22px uppercase, type tag (mono 600 10px, 1px border: KOL = ink, F&F = `#9A6400`), line 2 mono 12px muted `@handle · pax N`.
- Right badge (mono 600 11px): WAITING (`#EFEAE6`/#6B6360) · `IN 22:24` (`#E6F4EC`/#1F7A45) · `IN 22:49 · LATE` (`#FDF3DE`/#9A6400) · `OUT 22:50` (ink/white) · NO-SHOW (`#FBEDEE`/red) · NO ENTRY (red/white).
- Waiting → 3 buttons grid 1.5fr/1fr/1fr, 52px, Anton: `CHECK IN` (green #1F9D55 white), `NO-SHOW` (white, 1.5px #CFC7C1), `NO ENTRY` (white, 1.5px red border, red text).
- Inside → full-width `CHECK OUT` (ink, Anton 19px).
- Refused → red 12px note: "Face doesn't match photos · blocked at this venue · sent for blacklist review".
- Footer text: "Your PIC sees the same list. If you and the PIC record different results, Full House reviews it."

Guest detail sheet (overlay rgba(20,17,17,.45), white panel, 4px red top border):
- `GUEST` label + ✕. Grid 120px photo (3:4, "PHOTO · MATCH AT DOOR") + nickname Anton 40px, `@handle · type`, status badge.
- 3 stat cells: PAX / IN / OUT (Anton 24px).
- "PIC tonight: Peem · 081 234 5678".
- Waiting: CHECK IN (green, 1.6fr) + NO-SHOW; then `NO ENTRY…` outline red. Inside: CHECK OUT. Any recorded state: "Undo · logged with your name" (outline grey).

No-entry sheet (`NO ENTRY` label): name Anton 36px, `WHY? · PICK ONE`, 5 reason buttons (selected = ink bg):
- face: "Face doesn't match photos" / "Not the person on the shortlist"
- dress: "Dress code" / "Not dressed to the night's brief"
- drunk: "Intoxicated / behaviour" / "Unsafe or rude at the door"
- id: "Can't show ID / under 20" / "No valid ID, or under 20"
- other: "Other" / "Add a note for Full House"
Toggles (paper bg rows, 44×26 square switch red/grey):
- "Don't send to this venue again" — "Blocked here only. Full House's shortlist builder hides them for Maison Noir. Only a founder can lift it." (default on; forced on for face/drunk)
- "Report to Full House" — "Ask founders to review for a blacklist across all venues. You won't see the outcome." (default on for id/face)
Button `CONFIRM NO ENTRY` (red, Anton 20px). Footnote: "Not charged, not paid. Logged with your name and time. Your PIC is notified now."
→ `markDoor(u, id, "no_entry", { noEntry: { reason, note, blockHere, reportForBlacklist } })`.

## H2 · Not allowed — full red screen
Red bg, white search box showing the query, giant `✕` (Anton 180px), `NOT ALLOWED.` (Anton 76px, two lines), card with photo + `KRIS` + `@kris.bkk`, text "This person can't be checked in at any Full House venue. Don't discuss the reason — call your PIC." Buttons: `CALL PIC` (white bg red text, tel: link) · `BACK TO LIST` (ink).

## H3 · Before opening — list not ready / no night
Chip header, white card: `TONIGHT · SAT 10 OCT`, `6 GUESTS CONFIRMED` (Anton 56px two lines), "Check-in opens at 21:30, one hour before 22:30. The list may still change until then." Then a card listing nicknames (Anton 20px) with `KOL · PAX 1`. Then dashed card `SUN 11 OCT` — "Picks still being confirmed. You'll see names once they're confirmed." (Show the guest list read-only before check-in opens; check-in opens 1h before the check-in time.)

## H4 · End of night — everyone out, night locks at 04:00
Black card: `SAT 10 OCT · DONE`, `NIGHT CLOSED.` (Anton 64px), "Locks at 04:00. After that only Full House can change it." 3 stat cells ATTENDED (green) / NO-SHOW (red) / PAX. List rows: nickname + mono `22:49 late → 03:31` / `22:35 → 22:50 early` / `22:31 → still inside`, badge ATTENDED / INSIDE (amber) / NO-SHOW. Amber notice: "1 guest still inside — check out Bam before you leave." Show after the check-out time (or when everyone is out).

## H5 · Account
`ACCOUNT` Anton 44px. Card: black square avatar initial + name + email (mono). Facts: Venue · Maison Noir / Role · Front of house / Invited by · Note (owner) / LINE alerts · Linked ✓ (green) / Language · English. Text: "Front of house sees tonight's guest list only. Ask your venue owner if you need more access." `SIGN OUT` outline ink button, Anton 18px.

## H1 desktop / door tablet
Main grid `minmax(0,1fr) 340px`. Header like phone but `TONIGHT` 56px and `INSIDE` 72px, segments 8px. Search + 4 filter tabs (80px each) in one row. Table columns `48px | GUEST · IG | PAX | STATUS | actions(270px)`; actions same buttons 46px. Right panel: no-entry form (2px red border) when open, otherwise `GUEST DETAIL` (2px ink border) with 4:5 photo, name 40px, badge, PAX/IN/OUT, PIC line, Undo.

Sample data (seeded): Mint in 22:24, Bam (pax 2) in 22:31, Kao in 22:49 late, Fern (F&F, pax 2) out 22:50, Nene + June waiting, Tar disputed (PIC attended / venue no-show).
