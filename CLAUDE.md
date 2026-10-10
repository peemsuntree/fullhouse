@AGENTS.md

# Full House webapp

Read `docs/BUILD.md` first (stack, architecture rules, route ownership), then `docs/SPEC.md` (business rules).
The design files in `design/` are the visual spec and override the written spec where they differ.

- Dev: `docker compose up -d` → `pnpm db:reset` → `pnpm dev --port 3456`
- Checks: `pnpm tsc --noEmit`, `pnpm test`, `pnpm lint`
- Reads go through `withAuth` (RLS); cross-role writes go through `src/server/domain/*`.
