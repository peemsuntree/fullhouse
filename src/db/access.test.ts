/**
 * Access rules live in the database (sql/03_access.sql). These tests run real
 * queries as each app role against the seeded dev database and roll back, so a
 * grant or policy change that leaks data fails here.
 *
 * Needs `docker compose up -d` + `pnpm db:reset`. Skipped when the DB is down.
 */
import { config } from "dotenv";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: ".env.local", override: true });

const app = postgres(process.env.DATABASE_URL ?? "", { max: 2, onnotice: () => {} });
const owner = postgres(process.env.DATABASE_OWNER_URL ?? "", { max: 1, onnotice: () => {} });

type Ctx = { role: string; user?: string; venue?: string; venueRole?: string; person?: string };
const ids: Record<string, string> = {};
let up = false;

/** Run `q` as a role inside a transaction that is always rolled back. */
async function as<T = Record<string, unknown>>(c: Ctx, q: string): Promise<T[]> {
  let out: T[] = [];
  try {
    await app.begin(async (tx) => {
      await tx.unsafe(`set local role ${c.role}`);
      await tx`select set_config('app.user_id', ${c.user ?? ""}, true), set_config('app.venue_id', ${c.venue ?? ""}, true),
        set_config('app.venue_role', ${c.venueRole ?? ""}, true), set_config('app.person_id', ${c.person ?? ""}, true)`;
      out = (await tx.unsafe(q)) as unknown as T[];
      throw new Error("__rollback__");
    });
  } catch (e) {
    if (!(e instanceof Error && e.message === "__rollback__")) throw e;
  }
  return out;
}
async function denied(c: Ctx, q: string) {
  await expect(as(c, q)).rejects.toThrow(/permission denied|violates row-level security/);
}

beforeAll(async () => {
  try {
    const one = async (q: string) => ((await owner.unsafe(q)) as unknown as { v: string }[])[0]?.v ?? "";
    ids.mn = await one(`select id as v from venues where name = 'Maison Noir'`);
    ids.sr = await one(`select id as v from venues where name = 'Sugar Ray'`);
    ids.note = await one(`select id as v from users where email = 'note@maisonnoir.co'`);
    ids.fai = await one(`select id as v from users where email = 'fai.door@gmail.com'`);
    ids.nat = await one(`select id as v from users where email = 'nat@fullhouse.agency'`);
    ids.mintUser = await one(`select id as v from users where email = 'mint@example.com'`);
    ids.mint = await one(`select person_id as v from users where email = 'mint@example.com'`);
    ids.kris = await one(`select id as v from people where ig_handle = 'kris.bkk'`);
    ids.acc = await one(`select id as v from users where email = 'acc@siamaccounting.co'`);
    up = !!ids.mn && !!ids.mint;
  } catch {
    up = false;
  }
});
afterAll(async () => {
  await app.end();
  await owner.end();
});

const venue = () => ({ role: "fh_venue", user: ids.note, venue: ids.mn, venueRole: "owner" });
const door = () => ({ role: "fh_door", user: ids.fai, venue: ids.mn, venueRole: "front_of_house" });
const kol = () => ({ role: "fh_kol", user: ids.mintUser, person: ids.mint });
const pic = () => ({ role: "fh_pic", user: ids.nat });

describe.skipIf(!process.env.DATABASE_URL)("database access rules", () => {
  it("runs against the seeded database", () => {
    expect(up).toBe(true);
  });

  it("venue sees only its own bookings", async () => {
    if (!up) return;
    const own = await as<{ n: number }>(venue(), `select count(*)::int as n from bookings`);
    const other = await as<{ n: number }>(venue(), `select count(*)::int as n from bookings where venue_id = '${ids.sr}'`);
    expect(own[0].n).toBeGreaterThan(0);
    expect(other[0].n).toBe(0);
  });

  it("venue never reads net pay, tiers, people, payees or other venues' invoices", async () => {
    if (!up) return;
    await denied(venue(), `select net_pay from bookings limit 1`);
    await denied(venue(), `select net_pay from shortlist_items limit 1`);
    await denied(venue(), `select * from tiers limit 1`);
    await denied(venue(), `select nickname from people limit 1`);
    await denied(venue(), `select * from payees limit 1`);
    await denied(venue(), `select * from rates limit 1`);
    const inv = await as<{ n: number }>(venue(), `select count(*)::int as n from invoices where venue_id <> '${ids.mn}'`);
    expect(inv[0].n).toBe(0);
  });

  it("venue sees people on its lists through the card view, with IG handles", async () => {
    if (!up) return;
    const cards = await as<{ ig_handle: string | null }>(venue(), `select ig_handle from venue_person_cards`);
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((c) => !!c.ig_handle)).toBe(true);
  });

  it("door has no prices and only the night's list", async () => {
    if (!up) return;
    await denied(door(), `select venue_price from bookings limit 1`);
    await denied(door(), `select * from invoices limit 1`);
    const r = await as<{ n: number }>(door(), `select count(*)::int as n from bookings where night < current_date - 1`);
    expect(r[0].n).toBe(0);
  });

  it("door search says Not allowed for blacklisted people, never the reason", async () => {
    if (!up) return;
    const r = await as<Record<string, unknown>>(door(), `select * from app.door_check('kri')`);
    expect(r.map((x) => x.nickname)).toContain("Kris");
    expect(Object.keys(r[0])).not.toContain("blacklist_reason");
  });

  it("KOL sees only their own profile, bookings and pay — never venue prices", async () => {
    if (!up) return;
    const p = await as<{ n: number }>(kol(), `select count(*)::int as n from people`);
    expect(p[0].n).toBe(1);
    const b = await as<{ n: number }>(kol(), `select count(*)::int as n from bookings where person_id <> '${ids.mint}'`);
    expect(b[0].n).toBe(0);
    await denied(kol(), `select venue_price from bookings limit 1`);
    await denied(kol(), `select * from shortlist_items limit 1`);
    await denied(kol(), `select * from invoices limit 1`);
    const y = await as<{ n: number }>(kol(), `select count(*)::int as n from payees where person_id <> '${ids.mint}'`);
    expect(y[0].n).toBe(0);
  });

  it("KOL can't blacklist themselves or change their tier", async () => {
    if (!up) return;
    await denied(kol(), `update people set default_fee_tier = 'content' where id = '${ids.mint}'`);
    await denied(kol(), `update people set status = 'active' where id = '${ids.mint}'`);
  });

  it("PIC can't read ID / bank details or blacklist anyone", async () => {
    if (!up) return;
    await denied(pic(), `select * from payees limit 1`);
    const ready = await as<{ n: number }>(pic(), `select count(*)::int as n from payee_readiness`);
    expect(ready[0].n).toBeGreaterThan(0);
    await denied(pic(), `update people set status = 'blacklisted' where id = '${ids.mint}'`);
    await denied(pic(), `update people set default_fee_tier = 'content' where id = '${ids.mint}'`);
  });

  it("PIC can't set rates for a venue that isn't theirs", async () => {
    if (!up) return;
    await denied(
      pic(),
      `insert into rates (person_id, venue_id, venue_price, net_pay, effective_from) values ('${ids.mint}', '${ids.mn}', 1, 1, current_date)`,
    );
  });

  it("change log can't be edited, even by founders", async () => {
    if (!up) return;
    await denied({ role: "fh_founder", user: ids.note }, `update change_log set reason = 'x'`);
    await denied({ role: "fh_founder", user: ids.note }, `delete from change_log`);
    await denied(kol(), `select * from change_log limit 1`);
  });

  it("accountant reads finance only", async () => {
    if (!up) return;
    const inv = await as<{ n: number }>({ role: "fh_accountant", user: ids.acc }, `select count(*)::int as n from invoices`);
    expect(inv[0].n).toBeGreaterThanOrEqual(0);
    await denied({ role: "fh_accountant", user: ids.acc }, `select * from payees limit 1`);
    await denied({ role: "fh_accountant", user: ids.acc }, `update invoices set notes = 'x'`);
  });

  it("every change is written to the change log with who did it", async () => {
    if (!up) return;
    let logged: { by_user_id: string; before: unknown; after: unknown }[] = [];
    try {
      await app.begin(async (tx) => {
        await tx.unsafe(`set local role fh_founder`);
        await tx`select set_config('app.user_id', ${ids.note}, true), set_config('app.reason', 'test', true)`;
        await tx.unsafe(`update people set remarks = 'access-test' where id = '${ids.mint}'`);
        logged = (await tx.unsafe(
          `select by_user_id, before, after from change_log where table_name = 'people' and record_id = '${ids.mint}' and field = 'remarks' order by id desc limit 1`,
        )) as unknown as typeof logged;
        throw new Error("__rollback__");
      });
    } catch (e) {
      if (!(e instanceof Error && e.message === "__rollback__")) throw e;
    }
    expect(logged[0]?.by_user_id).toBe(ids.note);
    expect(logged[0]?.after).toBe("access-test");
  });
});
