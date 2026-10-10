# Full House

One webapp for Full House founders, PICs, venues (owner / manager / front of house) and KOLs — replacing the Google Sheets. Built from the Claude Design files in `design/` and the spec in `docs/SPEC.md`.

## Run it locally

```bash
docker compose up -d          # Postgres 16 on :5455
cp .env.example .env.local    # then set ENCRYPTION_KEY (openssl rand -base64 32) and FILE_URL_SECRET (openssl rand -hex 32)
pnpm install
pnpm db:reset                 # migrations + access rules + seed data
pnpm dev --port 3456          # http://localhost:3456
```

Sign in at `/sign-in` (venue, door, KOL) or `/staff/sign-in` (PIC, founder). Seeded test accounts are listed at the top of `scripts/seed.ts`.

| Who | App |
|---|---|
| Founder | `/admin` (desktop) · `/admin/m` (phone) |
| PIC | `/pic` |
| Venue owner / manager | `/venue` |
| Front of house | `/door` |
| KOL / F&F | `/kol` (applicants: `/kol/apply`) |
| Accountant | `/admin/money/exports` |

## How it's put together
- Next.js 16 (App Router) · Postgres + Drizzle · Tailwind v4 · own session auth (email + password, Google, LINE).
- **Access control lives in the database**: each app role runs as its own Postgres role with column grants and row-level security (`sql/03_access.sql`). Venues can't read net pay, other venues, or IG handles before a booking is confirmed — even through a direct link.
- **Every change is logged** by a trigger into `change_log` (who, when, before/after, reason). Sign-ins and views of ID/bank details go to `access_log`. Nothing is hard-deleted.
- Payee details are encrypted field by field (AES-256-GCM). Photos are private and served through short-lived signed links, watermarked for venues.
- Business rules: `src/server/domain/*` (shortlists, bookings, door/disputes, slots, blacklist, applications, payouts, billing) and `src/lib/tax.ts` (the tax module).
- More: `docs/BUILD.md`.

## Jobs
`pnpm jobs:tick` locks nights (04:00 or check-out + 30 min), builds payouts, sends reminders and the notification outbox (email / LINE when configured). Run it every few minutes in production (cron).

## Import from the Sheets
```bash
pnpm tsx scripts/import-sheets.ts --people "Master List - Main.csv" --people "Master List - KOL.csv" \
  --people "Master List - F&F.csv" --people "Master List - Reserve.csv" --venues "Venue CRM.csv" --dry-run
```
Handles are normalised and merged across tabs (one person can sit on several lists). Drop `--dry-run` to write.

## Checks
`pnpm tsc --noEmit` · `pnpm test` · `pnpm lint`
