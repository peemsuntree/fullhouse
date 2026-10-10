/**
 * Import people and venues from the Google Sheets (exported as CSV).
 *
 *   pnpm tsx scripts/import-sheets.ts --people "Master List - Main.csv" --people "Master List - KOL.csv" \
 *        --people "Master List - F&F.csv" --people "Master List - Reserve.csv" --venues "Venue CRM.csv" [--dry-run]
 *
 * - Handles are normalised (lowercase, no @ or URL) and are the unique key, so the
 *   repeated handles across tabs merge into one person sitting on several lists.
 * - The list comes from the file name (Main / KOL / F&F / Reserve) unless a "List" column exists.
 * - Column names are matched loosely (see PEOPLE_COLS / VENUE_COLS) — unknown columns go into remarks.
 * - Existing people (same handle) are updated only where the app has no value yet.
 * Prints a report of merges and anything it couldn't read. Runs as the DB owner.
 */
import { config } from "dotenv";
import { readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, sql } from "drizzle-orm";
import * as s from "../src/db/schema";
import { normalizeHandle, isValidHandle } from "../src/lib/handles";

config({ path: ".env.local", override: true });

type Row = Record<string, string>;

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, newlines in quotes). */
export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      cur.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cur.push(field);
      rows.push(cur);
      cur = [];
      field = "";
    } else field += c;
  }
  if (field || cur.length) {
    cur.push(field);
    rows.push(cur);
  }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");
function col(row: Row, names: string[]): string | undefined {
  const map = new Map(Object.keys(row).map((k) => [norm(k), k]));
  for (const n of names) {
    const k = map.get(norm(n));
    if (k && row[k]) return row[k];
  }
  return undefined;
}

const PEOPLE_COLS = {
  handle: ["IG", "IG handle", "Instagram", "IG Handle", "Handle", "ไอจี"],
  nickname: ["Nickname", "Nick", "Name", "ชื่อเล่น"],
  list: ["List"],
  type: ["Type", "Category"],
  subtype: ["Subtype", "Sub type", "Niche"],
  gender: ["Gender", "Sex", "เพศ"],
  followers: ["Followers", "Follower", "IG followers", "ผู้ติดตาม"],
  phone: ["Phone", "Tel", "Mobile", "เบอร์"],
  email: ["Email", "E-mail"],
  status: ["Status"],
  offer: ["Offer", "Default offer"],
  fee: ["Fee tier", "Tier", "Fee"],
  pic: ["PIC"],
  remarks: ["Remarks", "Notes", "Note", "หมายเหตุ"],
  tiktok: ["TikTok", "Tiktok"],
  area: ["Area", "Location"],
};
const USED = new Set(Object.values(PEOPLE_COLS).flat().map(norm));

function listFromFile(file: string): (typeof s.personList.enumValues)[number] {
  const f = file.toLowerCase();
  if (f.includes("f&f") || f.includes("ff") || f.includes("friend")) return "ff";
  if (f.includes("reserve")) return "reserve";
  if (f.includes("main")) return "main";
  return "kol";
}
function listFrom(v: string | undefined, fallback: ReturnType<typeof listFromFile>) {
  if (!v) return fallback;
  const x = v.toLowerCase();
  if (x.includes("f&f") || x === "ff") return "ff";
  if (x.includes("reserve")) return "reserve";
  if (x.includes("main")) return "main";
  return "kol";
}
function statusFrom(v?: string): (typeof s.personStatus.enumValues)[number] {
  const x = (v ?? "").toLowerCase();
  if (x.includes("black")) return "inactive"; // blacklisting needs a founder + reason in the app
  for (const st of ["new", "contacted", "confirmed", "active", "inactive"] as const) if (x.includes(st)) return st;
  return "new";
}
function offerFrom(v?: string): (typeof s.offer.enumValues)[number] {
  const x = (v ?? "").toLowerCase();
  if (x.includes("service")) return "bottle_service";
  if (x.includes("premium")) return "premium_bottle";
  return "standard_bottle";
}
function feeFrom(v?: string): (typeof s.feeTier.enumValues)[number] {
  const x = (v ?? "").toLowerCase();
  if (x.includes("content")) return "content";
  if (x.includes("upper")) return "upper";
  if (x.includes("none") || x === "0" || x === "-") return "none";
  return "standard";
}
function followersFrom(v?: string): number | null {
  if (!v) return null;
  const m = v.replace(/,/g, "").match(/([\d.]+)\s*([kKmM])?/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2]?.toLowerCase() === "m" ? 1_000_000 : m[2]?.toLowerCase() === "k" ? 1000 : 1);
  return Number.isFinite(n) ? Math.round(n) : null;
}

const VENUE_COLS = {
  name: ["Venue", "Name", "Venue name"],
  legal: ["Legal name", "Company", "Company name"],
  tax: ["Tax ID", "TaxID", "เลขผู้เสียภาษี"],
  branch: ["Branch", "สาขา"],
  address: ["Address", "ที่อยู่"],
  stage: ["Stage", "Pipeline", "Status"],
  area: ["Area", "Location"],
  type: ["Type"],
  group: ["Group"],
  capacity: ["Capacity"],
  pic: ["PIC"],
  line: ["LINE group", "Line group", "LINE"],
  budget: ["Weekly budget", "Budget"],
  terms: ["Payment terms", "Terms"],
  contact: ["Contact", "Main contact"],
  phone: ["Phone", "Tel"],
  next: ["Next action"],
};
function stageFrom(v?: string): (typeof s.venueStage.enumValues)[number] {
  const x = (v ?? "").toLowerCase();
  for (const st of s.venueStage.enumValues) if (x.includes(st)) return st;
  if (x.includes("signed") || x.includes("live")) return "active";
  return "lead";
}

async function main() {
  const args = process.argv.slice(2);
  const peopleFiles: string[] = [];
  const venueFiles: string[] = [];
  let dry = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--people") peopleFiles.push(args[++i]);
    else if (args[i] === "--venues") venueFiles.push(args[++i]);
    else if (args[i] === "--dry-run") dry = true;
  }
  if (!peopleFiles.length && !venueFiles.length) {
    console.log("usage: pnpm tsx scripts/import-sheets.ts --people <csv> … --venues <csv> [--dry-run]");
    process.exit(1);
  }

  /* ── people: merge across tabs by normalised handle ── */
  type P = {
    handle: string;
    nickname: string;
    lists: Set<string>;
    fields: Partial<typeof s.people.$inferInsert>;
    extras: string[];
    sources: string[];
  };
  const byHandle = new Map<string, P>();
  const skipped: string[] = [];
  for (const file of peopleFiles) {
    const rows = parseCsv(readFileSync(file, "utf8"));
    const fallback = listFromFile(path.basename(file));
    rows.forEach((r, i) => {
      const raw = col(r, PEOPLE_COLS.handle);
      const handle = raw ? normalizeHandle(raw) : "";
      if (!handle || !isValidHandle(handle)) {
        skipped.push(`${path.basename(file)} row ${i + 2}: no usable IG handle (${raw ?? "empty"})`);
        return;
      }
      const p = byHandle.get(handle) ?? { handle, nickname: "", lists: new Set(), fields: {}, extras: [], sources: [] };
      p.sources.push(`${path.basename(file)}:${i + 2}`);
      p.lists.add(listFrom(col(r, PEOPLE_COLS.list), fallback));
      p.nickname ||= col(r, PEOPLE_COLS.nickname) ?? handle;
      const f = p.fields;
      f.type ??= col(r, PEOPLE_COLS.type) ?? null;
      f.subtype ??= col(r, PEOPLE_COLS.subtype) ?? null;
      f.gender ??= col(r, PEOPLE_COLS.gender) ?? null;
      f.followers ??= followersFrom(col(r, PEOPLE_COLS.followers));
      f.phone ??= col(r, PEOPLE_COLS.phone) ?? null;
      f.email ??= col(r, PEOPLE_COLS.email)?.toLowerCase() ?? null;
      f.tiktok ??= col(r, PEOPLE_COLS.tiktok) ?? null;
      f.area ??= col(r, PEOPLE_COLS.area) ?? null;
      f.status ??= statusFrom(col(r, PEOPLE_COLS.status));
      f.defaultOffer ??= offerFrom(col(r, PEOPLE_COLS.offer));
      f.defaultFeeTier ??= feeFrom(col(r, PEOPLE_COLS.fee));
      const rem = col(r, PEOPLE_COLS.remarks);
      if (rem) p.extras.push(rem);
      if (/black/i.test(col(r, PEOPLE_COLS.status) ?? "")) p.extras.push("Sheet status said BLACKLISTED — a founder must blacklist in the app with a reason.");
      for (const [k, v] of Object.entries(r)) if (v && !USED.has(norm(k))) p.extras.push(`${k}: ${v}`);
      byHandle.set(handle, p);
    });
  }
  const merged = [...byHandle.values()].filter((p) => p.sources.length > 1);
  const multiList = [...byHandle.values()].filter((p) => p.lists.size > 1);

  console.log(`people: ${byHandle.size} unique handles from ${peopleFiles.length} file(s)`);
  console.log(`  merged duplicates: ${merged.length}`);
  for (const m of merged.slice(0, 50)) console.log(`   @${m.handle} ← ${m.sources.join(", ")}`);
  console.log(`  on more than one list: ${multiList.length}`);
  if (skipped.length) console.log(`  skipped rows: ${skipped.length}\n   ${skipped.slice(0, 30).join("\n   ")}`);

  const sqlc = postgres(process.env.DATABASE_OWNER_URL!, { max: 1, onnotice: () => {} });
  const db = drizzle(sqlc, { schema: s });

  if (!dry) {
    await sqlc`select set_config('app.reason', 'Import from Google Sheets', false)`;
    let created = 0;
    let updated = 0;
    for (const p of byHandle.values()) {
      const [existing] = await db.select().from(s.people).where(eq(s.people.igHandle, p.handle));
      const lists = [...p.lists] as (typeof s.personList.enumValues)[number][];
      const remarks = p.extras.length ? [...new Set(p.extras)].join(" · ").slice(0, 2000) : null;
      if (!existing) {
        await db.insert(s.people).values({ igHandle: p.handle, nickname: p.nickname, lists, ...p.fields, remarks });
        created++;
      } else {
        const patch: Partial<typeof s.people.$inferInsert> = { lists: [...new Set([...existing.lists, ...lists])] };
        for (const [k, v] of Object.entries(p.fields)) {
          const key = k as keyof typeof existing;
          if (v !== null && v !== undefined && (existing[key] === null || existing[key] === undefined)) (patch as Record<string, unknown>)[k] = v;
        }
        if (remarks && !existing.remarks) patch.remarks = remarks;
        await db.update(s.people).set(patch).where(eq(s.people.id, existing.id));
        updated++;
      }
    }
    console.log(`  written: ${created} created, ${updated} updated`);
  }

  /* ── venues ── */
  for (const file of venueFiles) {
    const rows = parseCsv(readFileSync(file, "utf8"));
    let n = 0;
    for (const r of rows) {
      const name = col(r, VENUE_COLS.name);
      if (!name) continue;
      const values: typeof s.venues.$inferInsert = {
        name,
        legalName: col(r, VENUE_COLS.legal) ?? null,
        taxId: col(r, VENUE_COLS.tax)?.replace(/\D/g, "") || null,
        branch: col(r, VENUE_COLS.branch) ?? null,
        address: col(r, VENUE_COLS.address) ?? null,
        stage: stageFrom(col(r, VENUE_COLS.stage)),
        area: col(r, VENUE_COLS.area) ?? null,
        type: col(r, VENUE_COLS.type) ?? null,
        groupName: col(r, VENUE_COLS.group) ?? null,
        capacity: Number(col(r, VENUE_COLS.capacity)) || null,
        lineGroup: col(r, VENUE_COLS.line) ?? null,
        weeklyBudget: col(r, VENUE_COLS.budget)?.replace(/[^\d.]/g, "") || null,
        termsDays: Number(col(r, VENUE_COLS.terms)?.match(/\d+/)?.[0]) || 7,
        nextAction: col(r, VENUE_COLS.next) ?? null,
      };
      if (dry) {
        console.log(`  venue: ${name} (${values.stage})`);
        continue;
      }
      const [existing] = await db.select().from(s.venues).where(sql`lower(${s.venues.name}) = ${name.toLowerCase()}`);
      const [v] = existing
        ? await db.update(s.venues).set(values).where(eq(s.venues.id, existing.id)).returning()
        : await db.insert(s.venues).values(values).returning();
      const contact = col(r, VENUE_COLS.contact);
      if (contact && !existing) await db.insert(s.venueContacts).values({ venueId: v.id, name: contact, isMain: true, phone: col(r, VENUE_COLS.phone) ?? null });
      n++;
    }
    console.log(`venues: ${n} from ${path.basename(file)}${dry ? " (dry run)" : ""}`);
  }
  await sqlc.end();
}

if (process.argv[1]?.endsWith("import-sheets.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
