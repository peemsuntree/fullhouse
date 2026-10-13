# Full House — build guide

Read with `docs/SPEC.md` (business rules) and the design files in `design/` (the visual spec: open the `.dc.html` source and read the markup + the `<script data-dc-script>` sample data at the bottom; screenshots in `design/screenshots/`). Three design files exist only as notes: `design/notes/*.md`.

## Stack (confirmed)
- **Next.js 16.4** App Router, React 19, TypeScript, Tailwind CSS v4 (tokens in `src/app/globals.css`). `cacheComponents` is **off** (classic dynamic rendering — every screen is per-user live data). Middleware is called **proxy** in Next 16. Read `node_modules/next/dist/docs/` before using an unfamiliar API.
- **Postgres 16** (docker compose, port 5455) + **Drizzle ORM**. Schema `src/db/schema.ts`; migrations `drizzle/`; access rules `sql/*.sql` (applied by `pnpm db:migrate`).
- Own auth: DB sessions (`src/server/auth.ts`), email + password (bcrypt), Google + LINE via `arctic` (`src/server/oauth.ts`).
- pnpm. Dev server: `pnpm dev --port 3456` → http://localhost:3456. `pnpm db:reset` rebuilds + seeds. `pnpm test` (vitest), `pnpm tsc --noEmit`.

## Design changes to the spec (the design wins)
1. **Light theme everywhere** (spec said dark for venue/KOL/PIC). Square corners, 1px hairlines, Anton display type, IBM Plex Mono labels, IBM Plex Sans Thai body.
2. **Two sign-ins:** main (KOL / F&F: **LINE only** — sign up, sign in and invites; venue + door: email + password, or Google/LINE after an invite) and staff (PIC + founder + accountant: email + password only). No email magic link. KOL accounts may have no email (LINE doesn't always share one); password sign-in and Google refuse KOLs, and invites ride a cookie through LINE so the invited KOL is linked whatever their LINE email.
3. **KOL self sign-up is an application** (K0: IG screenshot + 3+ photos + details + 20+/PDPA) → founder reviews (F16 desktop, M4 phone) → approve → payment onboarding (K1, 6 steps). Waitlist adds to Reserve. Decline → can re-apply after 90 days.
4. **KOLs apply to open venue nights** (K8) with pax + guest photos → PIC sets this send's venue price + net pay and approves (P9) → shortlist item. Every person in the group counts as one venue slot; companions aren't paid unless the PIC agreed.
5. **PIC roster** (P7/P8): PICs add/edit people — no ID/tax/bank, can't blacklist, tiers set by founders; duplicate check on IG; blacklist match → sent to a founder.
6. **Open slots calendar** (V10): weekly pattern → whole month; tap a night to change slots, times, dress code.
7. **Front of house** has its own app at `/door` (H1–H5): door list, **No entry** with a reason (face / dress / drunk / ID / other), optional "don't send to this venue again" block and "report to Full House".
8. **PIC doesn't check out** — the PIC checks in / marks no-show; front of house checks out.
9. **Founder mobile** (M1–M7) with an inbox: disputes, applications, low-margin sends, held sign-ups, blocked payouts, venues without slots.
10. **Founder ↔ PIC switch** for founders who also run nights (`users.alsoPic`, session `actingAs`).
11. **Accountant** user (read-only finance + CSV exports).

## Architecture rules
- **Reads:** server components call `withAuth(async (tx, u) => …)` (`src/server/auth.ts`). That runs as the user's DB role under grants + RLS. If you get `permission denied`, that role is not meant to see that column/table — select explicit columns (`tx.select({ … })`), never `select *` for venue/door/KOL.
  - Venue/door: people data only via the **`venue_person_cards`** view (`tx.execute(sql\`select * from venue_person_cards where person_id in ${ids}\`)` — Drizzle expands a JS array to `($1,$2,…)`; guard empty arrays); venues always see the IG handle. Door blacklist search: `select * from app.door_check(${q})`.
  - PIC / founder: payee readiness via the **`payee_readiness`** view (missing fields, never the details).
- **Writes:** server actions (`"use server"`) call **domain functions** in `src/server/domain/*` (they authorize explicitly, run as `fh_system`, enforce the rules, write notifications). Wrap with `attempt()` from `domain/errors.ts` → returns `{ error }` for rule violations. Simple own-row writes (e.g. KOL profile, venue rating) may use `withAuth` directly — RLS guards them. Always `revalidatePath(...)` after a mutation.
- Existing domain API (use it, don't re-implement):
  - `nights.ts`: `setNight`, `resetNightToPattern`, `setPattern`, `applyPattern`, `slotsUsed`, `ensureVenueNight`, `nightTimes`
  - `shortlists.ts`: `builderData`, `addToShortlist`, `removeFromShortlist`, `moveShortlistItem`, `setItemPrice`, `publishShortlist`, `venueDecide` (pick / pass + reason; "Not a fit" blocks), `sendPicks`, `confirmShortlist`, `weekBudget`, `blockReason`
  - `bookings.ts`: `confirmBooking`, `declineBooking`, `kolAccept`, `cancelBooking`, `markDoor` (attended / no_show / no_entry → disputed when sides disagree), `undoDoorMark`, `checkOut`, `resolveDispute`, `addWalkIn`, `rateBooking`, `isNightLocked`, `loadBooking`
  - `people.ts`: `blacklistPerson`, `liftBlacklist`, `liftVenueBlock`, `matchPerson`, `addPerson`, `mergePeople`
  - `applications.ts`: `submitJoinApplication`, `decideJoinApplication`, `applyToNight`, `withdrawNightApplication`, `decideNightApplication`, `undoNightApplication`
  - `pricing.ts`: `priceFor`, `globalAverage` · `notify.ts`: `notifyUsers`, … · `numbering.ts`: `nextNumber` · `payouts.ts`: owned by the money build
- **Libs:** `lib/time.ts` (business night, Bangkok formatting TH/EN, week Mon–Sun, late/early, lock time), `lib/money.ts` (satang-safe math, `baht()`, `followersShort()`, `marginPct()`), `lib/tax.ts` (WHT, forms, cert numbers, Thai baht words, invoice totals), `lib/handles.ts`.
- **Files:** `saveUpload(file, { kind, uploadedBy, personId })` → file id; `fileUrl(fileId, { watermark })` → short-lived signed URL. **Venue/door views must pass `{ watermark: true }`.** Only hand out URLs for rows the user could read.
- **Payee details:** encrypt with `encrypt()` / `decrypt()` (`src/server/crypto.ts`); log every view with `logSensitiveView(tx, …)`.
- **i18n:** inline strings `t("ไทย", "English")`. Server: `const { t, lang } = await getT("th")`; client: `const t = useT()`. Each portal layout wraps children in `<LangProvider lang={lang}>`. Defaults: KOL + PIC → Thai; venue, door, founder → English. Dates: `fmtNight(date, lang)`.
- **UI kit:** `src/components/ui/index.tsx` (Display, Label, PageTitle, Badge, Chip, Button, ButtonLink, Card, Facts, Stats, Segments + `SEG` colours, Meter, Photo, Field/Input/Select/Textarea, Notice, Empty, Table/TR, Logo) and `client.tsx` (Sheet, Toggle, LangToggle, Stepper, SubmitButton, ActionButton, Tabs). Shell: `AppShell` + `Page` (`src/components/shell/app-shell.tsx`) — sidebar at `lg`, bottom tabs on phone. Match the design pixel sizes (Anton 44/52/56/64 headlines, mono 10–11px labels, 46–56px buttons).
- **Responsive:** each screen designed at 390 (phone) and/or 1440 (desktop). Build one responsive page: phone layout below `lg`, desktop layout at `lg+` (use `hidden lg:block` / `lg:hidden` where the layouts differ a lot).
- **Shared files are frozen** for portal builds: `src/db/*`, `sql/*`, `src/server/{auth,crypto,files,oauth}.ts`, `src/server/domain/*` (except your owned file), `src/components/ui/*`, `src/components/shell/*`, `src/lib/*`. If you truly need a change, keep it tiny and additive, and list it in your report. **No schema/migration changes** — report the need instead.

## Route ownership
| Area | Routes / files |
|---|---|
| Venue portal V1–V10 | `src/app/venue/**`, `src/components/venue/**` |
| Front of house H1–H5 + invites/sign-up/reset (S2) | `src/app/door/**`, `src/app/(auth)/invite/**`, `src/app/(auth)/forgot/**`, `src/app/(auth)/reset/**`, `src/components/door/**` |
| PIC app P1–P9 | `src/app/pic/**`, `src/components/pic/**` |
| KOL app K0–K8 + KOL sign-up | `src/app/kol/**`, `src/app/(auth)/sign-up/**`, `src/components/kol/**` |
| Founder ops F1, F2, F3, F15, F16 | `src/app/admin/(desk)/page.tsx`, `…/applications/**`, `…/people/**`, `…/blacklist/**`, `src/components/admin/{dashboard,people,applications,blacklist}/**` |
| Shortlist builder F5 (+ PIC), rate card F4, bookings board F6, venues F7 | `src/app/admin/(desk)/{shortlists,rates,bookings,venues}/**`, `src/components/builder/**` (the PIC app mounts the builder at `/pic/shortlists/[venueNightId]`) |
| Founder mobile M1–M4, M6, M7 | `src/app/admin/m/**` (except `payrun`), `src/components/admin/mobile/**` |
| Money F8–F14, M5, D1–D3, payouts, jobs, exports | `src/app/admin/(desk)/{money,settings,audit}/**`, `src/app/admin/m/payrun/**`, `src/app/docs/**`, `src/server/domain/{payouts,billing}.ts`, `scripts/jobs.ts`, `src/components/money/**` |

## Seed data & test sign-ins
See the header of `scripts/seed.ts` (dev-only test accounts). Tonight = the current business night; Maison Noir has the door list from the designs (Mint, Bam, Kao, Fern, Nene, June, Tar disputed); next Maison Noir night has a published shortlist (V2); the night after has a draft (F5); 4 requests wait for PIC confirmation (P3); Noon's join application (F16/M4); Krista held as a blacklist match; Maya/Fah applied to open nights (P9).
