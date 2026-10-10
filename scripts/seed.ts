/**
 * Dev seed — mirrors the people and venues in the Claude Design files.
 * Test sign-ins (dev only): every seeded user's password is DEV_PASSWORD below.
 *   founder+PIC  peem@fullhouse.agency     founder  ice@fullhouse.agency
 *   PIC          nat@fullhouse.agency, fon@fullhouse.agency
 *   venue owner  note@maisonnoir.co        manager  arm@maisonnoir.co      door  fai.door@gmail.com
 *   KOL          mint@example.com, tar@example.com, bam@example.com
 *   applicant    noon@example.com (pending)        accountant  acc@siamaccounting.co
 */
import { config } from "dotenv";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCipheriv, randomBytes } from "node:crypto";
import * as s from "../src/db/schema";

config({ path: ".env.local", override: true });

export const DEV_PASSWORD = "fullhouse1";

const sql = postgres(process.env.DATABASE_OWNER_URL!, { max: 1, onnotice: () => {} });
const db = drizzle(sql, { schema: s });
const STORAGE = path.resolve(process.env.STORAGE_DIR || "./storage");

/* ───────── helpers ───────── */
/** same format as src/server/crypto.ts encrypt() */
function enc(plain: string) {
  const key = Buffer.from(process.env.ENCRYPTION_KEY!, "base64");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}
const BKK = 7 * 3600_000;
function bkkToday() {
  return new Date(Date.now() + BKK).toISOString().slice(0, 10);
}
/** business night (06:00 cut-off) */
function tonight() {
  const d = new Date(Date.now() + BKK);
  if (d.getUTCHours() < 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function addDays(date: string, n: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
}
function dow(date: string) {
  return new Date(date + "T00:00:00Z").getUTCDay();
}
/** instant for a Bangkok wall time on a night (before noon → next day) */
function at(night: string, hm: string) {
  const [h, m] = hm.split(":").map(Number);
  const day = h < 12 ? addDays(night, 1) : night;
  return new Date(Date.parse(day + "T00:00:00Z") + (h * 60 + m) * 60_000 - BKK);
}
let seed = 7;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
function pick<T>(a: T[]) {
  return a[Math.floor(rnd() * a.length)];
}

const PALETTE = ["#D6121F", "#141111", "#9A6400", "#1F7A45", "#6B6360", "#3A3434", "#B8323C", "#2E4057"];
async function photoFile(personId: string | null, label: string, i: number, kind: (typeof s.files)["$inferInsert"]["kind"] = "person_photo") {
  const bg = PALETTE[(label.charCodeAt(0) + i) % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#141111"/></linearGradient></defs>
    <rect width="600" height="800" fill="url(#g)"/>
    <circle cx="300" cy="300" r="120" fill="rgba(255,255,255,0.18)"/>
    <rect x="150" y="440" width="300" height="360" rx="150" fill="rgba(255,255,255,0.14)"/>
    <text x="40" y="760" font-family="Impact, Anton, sans-serif" font-size="88" fill="#fff">${label.toUpperCase()}</text>
    <text x="560" y="70" text-anchor="end" font-family="monospace" font-size="28" fill="rgba(255,255,255,.6)">${i + 1}</text>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
  const key = `${kind}/seed/${randomBytes(10).toString("hex")}.jpg`;
  await mkdir(path.dirname(path.join(STORAGE, key)), { recursive: true });
  await writeFile(path.join(STORAGE, key), buf);
  const [f] = await db
    .insert(s.files)
    .values({ storageKey: key, mime: "image/jpeg", size: buf.length, kind, personId, originalName: `${label}-${i + 1}.jpg` })
    .returning();
  return f.id;
}

async function main() {
  const existing = await db.select().from(s.users).limit(1);
  if (existing.length) {
    console.log("already seeded — run `pnpm db:reset` to start over");
    await sql.end();
    return;
  }
  const pw = await bcrypt.hash(DEV_PASSWORD, 10);
  const today = bkkToday();
  const night = tonight();

  /* settings + tiers */
  await db.insert(s.settings).values({
    id: 1,
    companyNameTh: "บริษัท ฟูลเฮาส์ เอเจนซี่ จำกัด",
    companyNameEn: "Full House Agency Co., Ltd.",
    taxId: null, // placeholder on purpose: documents can't be issued until company settings are complete
    addressTh: "88/8 ซ.สุขุมวิท 63 แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพฯ 10110",
    addressEn: "88/8 Sukhumvit 63, Khlong Tan Nuea, Watthana, Bangkok 10110",
    bankForVenues: "KBANK · 123-4-56789-0 · บจก. ฟูลเฮาส์ เอเจนซี่",
    supportPhone: "081 234 5678",
  });
  const tierRows: [(typeof s.tiers)["$inferInsert"]["offer"], (typeof s.tiers)["$inferInsert"]["feeTier"], string, string][] = [
    ["standard_bottle", "none", "1500", "0"],
    ["standard_bottle", "standard", "2500", "1500"],
    ["standard_bottle", "upper", "4000", "2500"],
    ["standard_bottle", "content", "6000", "4000"],
    ["premium_bottle", "none", "2000", "0"],
    ["premium_bottle", "standard", "3000", "2000"],
    ["premium_bottle", "upper", "4500", "3000"],
    ["premium_bottle", "content", "7000", "4500"],
    ["bottle_service", "none", "2500", "0"],
    ["bottle_service", "standard", "3500", "2200"],
    ["bottle_service", "upper", "5000", "3500"],
    ["bottle_service", "content", "8000", "5500"],
  ];
  await db.insert(s.tiers).values(tierRows.map(([offer, feeTier, venuePrice, netPay]) => ({ offer, feeTier, venuePrice, netPay })));
  const hol: [string, string][] = [
    ["2026-01-01", "New Year's Day"], ["2026-04-13", "Songkran"], ["2026-04-14", "Songkran"], ["2026-04-15", "Songkran"],
    ["2026-05-01", "Labour Day"], ["2026-06-03", "Queen's Birthday"], ["2026-07-28", "King's Birthday"], ["2026-08-12", "Mother's Day"],
    ["2026-10-13", "King Bhumibol Memorial Day"], ["2026-10-23", "Chulalongkorn Day"], ["2026-12-05", "Father's Day"], ["2026-12-31", "New Year's Eve"],
  ];
  await db.insert(s.holidays).values(hol.map(([date, name]) => ({ date, name })));

  /* staff */
  const [peem] = await db.insert(s.users).values({ email: "peem@fullhouse.agency", name: "Peem", role: "founder", alsoPic: true, status: "active", passwordHash: pw, phone: "081 234 5678" }).returning();
  await db.insert(s.users).values({ email: "ice@fullhouse.agency", name: "Ice", role: "founder", status: "active", passwordHash: pw });
  const [nat] = await db.insert(s.users).values({ email: "nat@fullhouse.agency", name: "Nat", role: "pic", status: "active", passwordHash: pw, phone: "089 555 0101" }).returning();
  const [fon] = await db.insert(s.users).values({ email: "fon@fullhouse.agency", name: "Fon", role: "pic", status: "active", passwordHash: pw, phone: "089 555 0202" }).returning();
  await db.insert(s.users).values({ email: "acc@siamaccounting.co", name: "Accountant", role: "accountant", status: "active", passwordHash: pw });

  /* venues */
  type V = { name: string; area: string; pic: string; budget: string | null; mode: "after_week" | "prepaid_weekly" | "per_night"; terms: number; wht: boolean; stage: (typeof s.venues)["$inferInsert"]["stage"]; nights: number[]; slots: number; legal?: string; legalTh?: string; tax?: string; addr?: string; branch?: string };
  const VENUES: V[] = [
    { name: "Maison Noir", area: "Thonglor", pic: peem.id, budget: "90000", mode: "after_week", terms: 7, wht: true, stage: "active", nights: [3, 4, 5, 6], slots: 7, legal: "Maison Noir Co., Ltd.", legalTh: "บริษัท เมซอง นัวร์ จำกัด", tax: "0105565012345", addr: "55 Sukhumvit 55, Khlong Tan Nuea, Watthana, Bangkok 10110", branch: "สำนักงานใหญ่" },
    { name: "Sugar Ray", area: "Ekkamai", pic: nat.id, budget: "30000", mode: "after_week", terms: 7, wht: true, stage: "active", nights: [4, 5, 6], slots: 4, legal: "Sugar Ray Co., Ltd.", legalTh: "บริษัท ชูการ์ เรย์ จำกัด", tax: "0105561000000", addr: "12 Ekkamai Soi 10, Khlong Tan Nuea, Watthana, Bangkok 10110", branch: "00001" },
    { name: "Lumen", area: "Sathorn", pic: peem.id, budget: "40000", mode: "prepaid_weekly", terms: 0, wht: false, stage: "active", nights: [5, 6], slots: 3, legal: "Lumen Bangkok Co., Ltd.", legalTh: "บริษัท ลูเมน แบงค็อก จำกัด", tax: "0105562000000", addr: "88 Sathorn Soi 12, Silom, Bang Rak, Bangkok 10500", branch: "สำนักงานใหญ่" },
    { name: "Velvet Room", area: "Silom", pic: nat.id, budget: null, mode: "per_night", terms: 3, wht: true, stage: "active", nights: [5, 6], slots: 4, legal: "Velvet Room Co., Ltd.", legalTh: "บริษัท เวลเวท รูม จำกัด", tax: "0105563000000", addr: "21 Silom Soi 4, Suriyawong, Bang Rak, Bangkok 10500", branch: "สำนักงานใหญ่" },
    { name: "Neon Garden", area: "Ari", pic: fon.id, budget: "20000", mode: "after_week", terms: 7, wht: true, stage: "trial", nights: [4, 5, 6], slots: 3, legal: "Neon Garden Co., Ltd.", legalTh: "บริษัท นีออน การ์เด้น จำกัด", tax: "0105564000000", addr: "7 Phahonyothin Soi 7, Samsen Nai, Phaya Thai, Bangkok 10400", branch: "สำนักงานใหญ่" },
    { name: "Club Halo", area: "RCA", pic: fon.id, budget: null, mode: "after_week", terms: 7, wht: true, stage: "negotiation", nights: [5, 6], slots: 0 },
    { name: "The Vault", area: "Thonglor", pic: peem.id, budget: null, mode: "after_week", terms: 7, wht: true, stage: "proposal", nights: [], slots: 0 },
    { name: "Mirage", area: "Sukhumvit 11", pic: nat.id, budget: null, mode: "after_week", terms: 7, wht: true, stage: "meeting", nights: [], slots: 0 },
    { name: "Ember", area: "Phrom Phong", pic: fon.id, budget: null, mode: "after_week", terms: 7, wht: true, stage: "contacted", nights: [], slots: 0 },
    { name: "Studio 9", area: "Ekkamai", pic: nat.id, budget: null, mode: "after_week", terms: 7, wht: true, stage: "lead", nights: [], slots: 0 },
    { name: "Paradox", area: "Silom", pic: peem.id, budget: null, mode: "after_week", terms: 7, wht: true, stage: "lost", nights: [], slots: 0 },
  ];
  const venueIds: Record<string, string> = {};
  for (const v of VENUES) {
    const [row] = await db
      .insert(s.venues)
      .values({
        name: v.name, area: v.area, type: "Club", picUserId: v.pic, weeklyBudget: v.budget, billingMode: v.mode,
        termsDays: v.terms || 7, withholdsWht: v.wht, stage: v.stage, openNights: v.nights, capacity: 300,
        legalName: v.legal ?? null, legalNameTh: v.legalTh ?? null, taxId: v.tax ?? null, address: v.addr ?? null, branch: v.branch ?? null,
        unspentPolicy: v.mode === "prepaid_weekly" ? "refund" : "refund",
        lineGroup: v.stage === "active" ? `FH × ${v.name}` : null,
        mapsUrl: `https://maps.google.com/?q=${encodeURIComponent(v.name + " " + v.area + " Bangkok")}`,
        igHandle: v.name.toLowerCase().replace(/\s+/g, "") + ".bkk",
        contractStart: v.stage === "active" ? "2026-08-01" : null,
        nextAction: v.stage === "active" ? null : "Follow up on proposal",
        nextActionDate: v.stage === "active" ? null : addDays(today, 3),
      })
      .returning();
    venueIds[v.name] = row.id;
    for (let d = 0; d < 7; d++) {
      await db.insert(s.venueSlotPatterns).values({ venueId: row.id, dow: d, slots: v.nights.includes(d) ? v.slots : 0 });
    }
    await db.insert(s.venueContacts).values({ venueId: row.id, name: v.name === "Maison Noir" ? "Note" : `${v.name} manager`, nickname: v.name === "Maison Noir" ? "Note" : null, role: "Owner", isMain: true, isDecisionMaker: true, phone: "02 000 0000", lineId: "@" + v.name.toLowerCase().replace(/\s/g, "") });
  }
  const MN = venueIds["Maison Noir"];

  /* venue users */
  const [note] = await db.insert(s.users).values({ email: "note@maisonnoir.co", name: "Note", role: "venue", venueId: MN, venueRole: "owner", status: "active", passwordHash: pw }).returning();
  await db.insert(s.users).values({ email: "arm@maisonnoir.co", name: "Arm", role: "venue", venueId: MN, venueRole: "manager", status: "active", passwordHash: pw, invitedBy: note.id });
  await db.insert(s.users).values({ email: "fai.door@gmail.com", name: "Fai", role: "venue", venueId: MN, venueRole: "front_of_house", status: "active", passwordHash: pw, invitedBy: note.id, lineUserId: "U-dev-fai" });
  await db.insert(s.users).values({ email: "owner@sugarray.co", name: "Golf", role: "venue", venueId: venueIds["Sugar Ray"], venueRole: "owner", status: "active", passwordHash: pw });

  /* people */
  type P = { nick: string; h: string; lists: (typeof s.people)["$inferInsert"]["lists"]; type: string; sub: string; f: number; fee?: (typeof s.people)["$inferInsert"]["defaultFeeTier"]; offer?: (typeof s.people)["$inferInsert"]["defaultOffer"]; status?: (typeof s.people)["$inferInsert"]["status"]; pic?: string; g?: string };
  const PEOPLE: P[] = [
    { nick: "Mint", h: "mint.ss", lists: ["main", "kol"], type: "Model", sub: "Fashion", f: 48200, fee: "upper", g: "F" },
    { nick: "Bam", h: "bambeauty", lists: ["kol"], type: "Influencer", sub: "Beauty", f: 88000, fee: "upper", g: "F" },
    { nick: "Kao", h: "kao.wav", lists: ["kol"], type: "DJ", sub: "House", f: 21000, fee: "standard", g: "M" },
    { nick: "Fern", h: "fernnn_", lists: ["ff"], type: "Friend", sub: "F&F", f: 3200, fee: "none", g: "F" },
    { nick: "Nene", h: "nene.cm", lists: ["kol"], type: "Model", sub: "Commercial", f: 15000, fee: "standard", g: "F" },
    { nick: "June", h: "junerunway", lists: ["main", "kol"], type: "Model", sub: "Runway", f: 34000, fee: "upper", g: "F" },
    { nick: "Tar", h: "tar.afterdark", lists: ["kol"], type: "Creator", sub: "Nightlife", f: 205000, fee: "content", offer: "bottle_service", g: "M" },
    { nick: "Ploy", h: "ploy.lives", lists: ["kol"], type: "Influencer", sub: "Lifestyle", f: 126000, fee: "content", g: "F" },
    { nick: "Pang", h: "pang.fit", lists: ["reserve"], type: "Model", sub: "Fitness", f: 18000, fee: "standard", g: "F" },
    { nick: "Benz Co.", h: "benz.studio", lists: ["kol"], type: "Creator", sub: "Photo", f: 41000, fee: "upper", offer: "premium_bottle", g: "M" },
    { nick: "Oat", h: "oat.ttw", lists: ["kol"], type: "Influencer", sub: "Travel", f: 27000, fee: "standard", offer: "premium_bottle", g: "M" },
    { nick: "Kai", h: "kai.lw", lists: ["kol"], type: "Model", sub: "Editorial", f: 12000, fee: "standard", g: "M" },
    { nick: "Kris", h: "kris.bkk", lists: ["kol"], type: "Influencer", sub: "Party", f: 30000, fee: "standard", status: "blacklisted", g: "M" },
    { nick: "May", h: "may.mayy", lists: ["ff"], type: "Friend", sub: "F&F", f: 2100, fee: "none", g: "F" },
    { nick: "Maya", h: "maya.rose", lists: ["kol"], type: "Model", sub: "Fashion", f: 9800, fee: "standard", g: "F" },
    { nick: "Tee", h: "tee.eats", lists: ["reserve"], type: "Creator", sub: "Food", f: 22000, fee: "standard", g: "M" },
    { nick: "Ice Cream", h: "icecream.y", lists: ["kol"], type: "Influencer", sub: "Lifestyle", f: 64000, fee: "upper", g: "F" },
    { nick: "Gift", h: "giftty", lists: ["kol"], type: "Model", sub: "Commercial", f: 11000, fee: "standard", g: "F" },
    { nick: "Beam", h: "beam.dj", lists: ["kol"], type: "DJ", sub: "Techno", f: 8400, fee: "standard", g: "M" },
    { nick: "Praew", h: "praew.p", lists: ["kol"], type: "Influencer", sub: "Beauty", f: 152000, fee: "content", g: "F" },
    { nick: "Mook", h: "mookky", lists: ["ff"], type: "Friend", sub: "F&F", f: 1500, fee: "none", g: "F" },
    { nick: "Win", h: "win.ww", lists: ["kol"], type: "Model", sub: "Runway", f: 26000, fee: "upper", g: "M" },
    { nick: "Fah", h: "fah.sky", lists: ["kol"], type: "Creator", sub: "Dance", f: 98000, fee: "content", g: "F" },
    { nick: "Ten", h: "tenten.bkk", lists: ["kol"], type: "DJ", sub: "Hip-hop", f: 17000, fee: "standard", status: "inactive", g: "M" },
  ];
  const pid: Record<string, string> = {};
  const picFor = [peem.id, nat.id, fon.id];
  for (const [idx, p] of PEOPLE.entries()) {
    const [row] = await db
      .insert(s.people)
      .values({
        igHandle: p.h, nickname: p.nick, lists: p.lists, type: p.type, subtype: p.sub, followers: p.f, followersCheckedAt: addDays(today, -10),
        defaultFeeTier: p.fee ?? "standard", defaultOffer: p.offer ?? "standard_bottle", status: p.status ?? "active",
        picUserId: picFor[idx % 3], gender: p.g ?? null, verified20: true,
        onboardingStatus: ["Ploy", "Oat", "Pang"].includes(p.nick) ? "in_progress" : "complete", onboardingStep: 6,
        phone: `08${String(10000000 + idx * 7919).slice(0, 8)}`, email: `${p.h.replace(/[^a-z]/g, "")}@example.com`,
        blacklistReason: p.status === "blacklisted" ? "Harassed venue staff · Sep 2026" : null,
        blacklistedBy: p.status === "blacklisted" ? peem.id : null,
        blacklistedAt: p.status === "blacklisted" ? new Date(Date.parse("2026-09-20T12:00:00Z")) : null,
        createdBy: peem.id,
      })
      .returning();
    pid[p.nick] = row.id;
    for (let i = 0; i < 3; i++) {
      const f = await photoFile(row.id, p.nick, i);
      await db.insert(s.personPhotos).values({ personId: row.id, fileId: f, position: i });
    }
    if (!["Ploy", "Oat", "Pang", "Fern", "May", "Mook"].includes(p.nick)) {
      const individual = p.nick !== "Benz Co.";
      await db.insert(s.payees).values({
        personId: row.id,
        payeeType: individual ? "individual" : "company",
        legalNameEnc: enc(individual ? `${p.nick} (legal name)` : "Benz Studio Co., Ltd."),
        taxIdEnc: enc(individual ? `1103700${String(100000 + idx * 37).slice(0, 6)}` : "0105566000000"),
        addressEnc: enc("99/12 Sukhumvit 49, Khlong Tan Nuea, Watthana, Bangkok 10110"),
        bank: pick(["KBANK", "SCB", "BBL", "KTB", "BAY"]),
        accountNameEnc: enc(individual ? `${p.nick} (legal name)` : "Benz Studio Co., Ltd."),
        accountNoEnc: enc(`123456${String(1000 + idx)}`),
        accountLast4: String(1000 + idx),
        phoneEnc: enc(`08${String(10000000 + idx * 7919).slice(0, 8)}`),
        idCopyFileId: await photoFile(row.id, "ID", 0, "id_copy"),
        bankBookFileId: await photoFile(row.id, "BANK", 0, "bank_book"),
      });
    }
    for (const kind of ["pdpa", "photo_sharing", "kol_notice"] as const) {
      await db.insert(s.consents).values({ personId: row.id, kind, version: kind === "kol_notice" ? "2026-10" : null });
    }
  }
  // Oat has a payee row but no bank-book copy → blocked payout
  await db.insert(s.payees).values({ personId: pid["Oat"], payeeType: "individual", legalNameEnc: enc("Oattawut T."), taxIdEnc: enc("1100500123456"), addressEnc: enc("45 Ekkamai, Bangkok"), bank: "SCB", accountNameEnc: enc("Oattawut T."), accountNoEnc: enc("4012346623"), accountLast4: "6623" });

  /* KOL users */
  for (const [email, nick] of [["mint@example.com", "Mint"], ["tar@example.com", "Tar"], ["bam@example.com", "Bam"], ["ploy@example.com", "Ploy"]] as const) {
    await db.insert(s.users).values({ email, name: nick, role: "kol", personId: pid[nick], status: "active", passwordHash: pw, locale: "th" });
  }
  const [noon] = await db.insert(s.users).values({ email: "noon@example.com", name: "Noon", role: "kol", status: "pending", passwordHash: pw, locale: "th" }).returning();
  const igShot = await photoFile(null, "IG", 0, "ig_screenshot");
  const noonPhotos = [await photoFile(null, "Noon", 0, "person_photo"), await photoFile(null, "Noon", 1, "person_photo"), await photoFile(null, "Noon", 2, "person_photo"), await photoFile(null, "Noon", 3, "person_photo")];
  await db.insert(s.joinApplications).values({
    userId: noon.id, igHandle: "noon.wav", nickname: "Noon", type: "DJ", subtype: "House", followers: 9800, age: 25,
    area: "Thonglor, Ekkamai", nightsPreferred: "Fri, Sat", tiktok: "@noonwav · 31K", pastWork: "Sugar Ray (other agency)",
    igScreenshotFileId: igShot, photoFileIds: noonPhotos, declared20: true, pdpaAcceptedAt: new Date(), status: "pending",
    matchFlags: { duplicatePersonIds: [], blacklistPersonIds: [], matchedOn: [] },
  });
  const [krista] = await db.insert(s.users).values({ email: "krista@example.com", name: "Krista", role: "kol", status: "pending", passwordHash: pw }).returning();
  await db.insert(s.joinApplications).values({
    userId: krista.id, igHandle: "krista.bkk", nickname: "Krista", type: "Influencer", subtype: "Party", followers: 12000, age: 24,
    igScreenshotFileId: await photoFile(null, "IG", 1, "ig_screenshot"),
    photoFileIds: [await photoFile(null, "Krista", 0), await photoFile(null, "Krista", 1), await photoFile(null, "Krista", 2)],
    declared20: true, pdpaAcceptedAt: new Date(), status: "held", phone: "0810007919",
    matchFlags: { duplicatePersonIds: [], blacklistPersonIds: [pid["Kris"]], matchedOn: ["phone", "ID number"] },
  });

  /* rates (some people have a set price at Maison Noir) */
  const rate = async (nick: string, venue: string, vp: string, np: string) =>
    db.insert(s.rates).values({ personId: pid[nick], venueId: venueIds[venue], venuePrice: vp, netPay: np, effectiveFrom: "2026-09-01", setBy: peem.id });
  await rate("Tar", "Maison Noir", "8000", "5500");
  await rate("Bam", "Maison Noir", "4500", "3000");
  await rate("Mint", "Maison Noir", "3500", "2000");
  await rate("June", "Maison Noir", "4000", "2500");
  await rate("Kao", "Maison Noir", "2500", "1500");
  await rate("Benz Co.", "Sugar Ray", "7000", "5600");

  /* nights + bookings history (3 weeks) */
  const venueByName = async (n: string) => (await db.select().from(s.venues).where(eq(s.venues.id, venueIds[n])))[0];
  async function vnight(venue: string, d: string, slots: number | null) {
    const v = await venueByName(venue);
    const [row] = await db
      .insert(s.venueNights)
      .values({ venueId: v.id, night: d, openSlots: slots, closed: slots === 0, checkIn: v.defaultCheckIn, checkOut: v.defaultCheckOut, setBy: note.id, setAt: new Date(), dressCode: venue === "Maison Noir" ? "All black" : "Smart night out", tagHandles: `@${v.igHandle} @fullhouse.agency`, lockedAt: d < addDays(night, 0) ? at(d, "04:00") : null })
      .onConflictDoNothing()
      .returning();
    return row ?? (await db.select().from(s.venueNights).where(eq(s.venueNights.venueId, v.id))).find((x) => x.night === d)!;
  }
  async function book(venue: string, d: string, nick: string, status: (typeof s.bookings)["$inferInsert"]["status"], extra: Partial<(typeof s.bookings)["$inferInsert"]> = {}) {
    const v = await venueByName(venue);
    const vn = await vnight(venue, d, null);
    const [p] = await db.select().from(s.people).where(eq(s.people.id, pid[nick]));
    const [r] = await db.select().from(s.rates).where(eq(s.rates.personId, p.id));
    const [t] = (await db.select().from(s.tiers)).filter((x) => x.offer === p.defaultOffer && x.feeTier === p.defaultFeeTier);
    const vp = p.lists.includes("ff") ? null : r && r.venueId === v.id ? r.venuePrice : t.venuePrice;
    const np = p.lists.includes("ff") ? null : r && r.venueId === v.id ? r.netPay : t.netPay;
    const [b] = await db
      .insert(s.bookings)
      .values({
        night: d, venueId: v.id, venueNightId: vn.id, personId: p.id, source: "shortlist", pax: 1, status,
        offer: p.defaultOffer, feeTier: p.defaultFeeTier, venuePrice: vp, netPay: np, picUserId: v.picUserId,
        requestedBy: note.id, requestedAt: at(d, "14:00"),
        confirmedBy: ["confirmed", "attended", "no_show", "disputed", "no_entry"].includes(status) ? v.picUserId : null,
        confirmedAt: ["confirmed", "attended", "no_show", "disputed", "no_entry"].includes(status) ? at(d, "16:00") : null,
        ...(status === "attended" ? { arrivalAt: at(d, "22:2" + Math.floor(rnd() * 9)), exitAt: at(d, "03:3" + Math.floor(rnd() * 9)), picMark: "attended", venueMark: "attended", venueRating: 3 + Math.floor(rnd() * 3), ratedAt: at(d, "14:00") } : {}),
        ...extra,
      })
      .returning();
    return b;
  }

  const crew = ["Mint", "Bam", "Kao", "June", "Nene", "Tar", "Benz Co.", "Ice Cream", "Gift", "Beam", "Praew", "Win", "Fah", "Maya", "Kai", "Oat", "Ploy"];
  for (let w = 21; w >= 1; w--) {
    const d = addDays(night, -w);
    for (const venue of ["Maison Noir", "Sugar Ray", "Lumen", "Velvet Room", "Neon Garden"]) {
      const V = VENUES.find((x) => x.name === venue)!;
      if (!V.nights.includes(dow(d))) continue;
      await vnight(venue, d, V.slots);
      const n = Math.max(1, V.slots - 1 - Math.floor(rnd() * 2));
      const used = new Set<string>();
      for (let i = 0; i < n; i++) {
        let who = pick(crew);
        let guard = 0;
        while (used.has(who) && guard++ < 20) who = pick(crew);
        if (used.has(who)) continue;
        used.add(who);
        // one person per night across venues
        const clash = await db.select().from(s.bookings).where(eq(s.bookings.personId, pid[who]));
        if (clash.some((b) => b.night === d)) continue;
        await book(venue, d, who, rnd() < 0.08 ? "no_show" : "attended");
      }
    }
  }

  /* tonight at Maison Noir — matches the door + PIC designs */
  const mnTonight = await vnight("Maison Noir", night, 10);
  // 7 guests, 9 people with groups (every person counts as a slot)
  await db.update(s.venueNights).set({ openSlots: 10, manual: true, lockedAt: null }).where(eq(s.venueNights.id, mnTonight.id));
  const [slTonight] = await db.insert(s.shortlists).values({ venueNightId: mnTonight.id, status: "confirmed", publishedAt: at(addDays(night, -2), "12:00"), publishedBy: peem.id, venueConfirmedAt: at(addDays(night, -1), "18:00"), venueConfirmedBy: note.id, createdBy: peem.id }).returning();
  const tn = async (nick: string, status: (typeof s.bookings)["$inferInsert"]["status"], extra: Partial<(typeof s.bookings)["$inferInsert"]>) => {
    const [p] = await db.select().from(s.people).where(eq(s.people.id, pid[nick]));
    const [item] = await db.insert(s.shortlistItems).values({ shortlistId: slTonight.id, personId: p.id, decision: "sent", sortPosition: 1, venuePrice: null, netPay: null }).returning();
    const b = await book("Maison Noir", night, nick, status, { shortlistItemId: item.id, venueRating: null, ratedAt: null, ...extra });
    await db.update(s.shortlistItems).set({ venuePrice: b.venuePrice, netPay: b.netPay, priceSource: "rate" }).where(eq(s.shortlistItems.id, item.id));
    return b;
  };
  await tn("Mint", "attended", { arrivalAt: at(night, "22:24"), exitAt: null, picMark: "attended", venueMark: "attended" });
  await tn("Bam", "attended", { pax: 2, arrivalAt: at(night, "22:31"), exitAt: null, picMark: "attended", venueMark: "attended" });
  await tn("Kao", "attended", { arrivalAt: at(night, "22:49"), late: true, exitAt: null, picMark: "attended", venueMark: "attended" });
  await tn("Fern", "attended", { pax: 2, arrivalAt: at(night, "22:35"), exitAt: at(night, "22:50"), leftEarly: true, picMark: null, venueMark: "attended" });
  await tn("Nene", "confirmed", {});
  await tn("June", "confirmed", {});
  await tn("Tar", "disputed", { arrivalAt: at(night, "22:41"), picMark: "attended", picMarkAt: at(night, "22:41"), picMarkBy: peem.id, venueMark: "no_show", venueMarkAt: at(night, "23:10"), exitAt: null });
  await db.insert(s.contentPosts).values({ bookingId: (await db.select().from(s.bookings).where(eq(s.bookings.personId, pid["Tar"]))).find((b) => b.night === night)!.id, personId: pid["Tar"], url: "https://instagram.com/p/tar-maisonnoir", platform: "instagram", postedAt: at(night, "23:02") });

  /* tonight elsewhere */
  for (const [venue, people] of [["Sugar Ray", ["Benz Co.", "Oat"]], ["Lumen", ["Ice Cream", "Gift", "Praew"]], ["Velvet Room", ["Win"]], ["Neon Garden", ["Fah"]]] as const) {
    const V = VENUES.find((x) => x.name === venue)!;
    const vn = await vnight(venue, night, V.slots);
    await db.update(s.venueNights).set({ openSlots: V.slots, lockedAt: null }).where(eq(s.venueNights.id, vn.id));
    for (const nick of people) await book(venue, night, nick, "confirmed", { venueRating: null });
  }

  /* upcoming nights: pattern for the next 5 weeks, a draft shortlist for Maison Noir next Wed (F5), a published one for tomorrow (V2) */
  for (let i = 1; i <= 35; i++) {
    const d = addDays(night, i);
    for (const v of VENUES.filter((x) => x.stage === "active" || x.stage === "trial")) {
      if (v.name === "Velvet Room" && i === 5) continue; // missing slots → founder inbox
      await vnight(v.name, d, v.nights.includes(dow(d)) ? v.slots : 0);
    }
  }
  const nextNightMN = (() => {
    for (let i = 1; i < 8; i++) if (VENUES[0].nights.includes(dow(addDays(night, i)))) return addDays(night, i);
    return addDays(night, 1);
  })();
  const allMN = await db.select().from(s.venueNights).where(eq(s.venueNights.venueId, MN));
  const nextVN = allMN.find((x) => x.night === nextNightMN)!;
  const [pub] = await db.insert(s.shortlists).values({ venueNightId: nextVN.id, status: "published", publishedAt: new Date(), publishedBy: peem.id, createdBy: peem.id }).returning();
  let pos = 1;
  for (const nick of ["Ploy", "Pang", "Tar", "Bam", "Mint", "June", "Ice Cream", "Win", "May"]) {
    const [p] = await db.select().from(s.people).where(eq(s.people.id, pid[nick]));
    const [r] = (await db.select().from(s.rates).where(eq(s.rates.personId, p.id))).filter((x) => x.venueId === MN);
    const [t] = (await db.select().from(s.tiers)).filter((x) => x.offer === p.defaultOffer && x.feeTier === p.defaultFeeTier);
    const ff = p.lists.includes("ff");
    await db.insert(s.shortlistItems).values({
      shortlistId: pub.id, personId: p.id, sortPosition: pos++, priceSource: r ? "rate" : "tier",
      venuePrice: ff ? "0" : (r?.venuePrice ?? t.venuePrice), netPay: ff ? "0" : (r?.netPay ?? t.netPay),
      decision: nick === "Bam" ? "picked" : null,
    });
  }
  // next Wednesday-ish draft for the builder screenshot
  const wedNight = allMN.find((x) => x.night > nextNightMN && dow(x.night) === 3) ?? allMN.find((x) => x.night > nextNightMN && (x.openSlots ?? 0) > 0)!;
  const [draft] = await db.insert(s.shortlists).values({ venueNightId: wedNight.id, status: "draft", createdBy: peem.id }).returning();
  pos = 1;
  for (const nick of ["Bam", "Kao", "Mint", "June"]) {
    const [p] = await db.select().from(s.people).where(eq(s.people.id, pid[nick]));
    const [r] = (await db.select().from(s.rates).where(eq(s.rates.personId, p.id))).filter((x) => x.venueId === MN);
    await db.insert(s.shortlistItems).values({ shortlistId: draft.id, personId: p.id, sortPosition: pos++, priceSource: "rate", venuePrice: r?.venuePrice ?? "2500", netPay: r?.netPay ?? "1500" });
  }

  /* requests waiting for PIC confirmation (P3) */
  for (const [venue, nick] of [["Sugar Ray", "Gift"], ["Maison Noir", "Nene"], ["Lumen", "Win"], ["Maison Noir", "Praew"]] as const) {
    const V = VENUES.find((x) => x.name === venue)!;
    let reqNight = addDays(night, 1);
    while (!V.nights.includes(dow(reqNight))) reqNight = addDays(reqNight, 1);
    await book(venue, reqNight, nick, "requested", { venueRating: null });
  }

  /* K8 applications to open nights (P9) */
  const openForApps = allMN.filter((x) => x.night > night && (x.openSlots ?? 0) > 0).slice(0, 2);
  for (const vn of openForApps) {
    await db.insert(s.nightApplications).values({ personId: pid["Maya"], venueNightId: vn.id, pax: 2, status: "pending" }).onConflictDoNothing();
  }
  await db.insert(s.nightApplications).values({ personId: pid["Fah"], venueNightId: openForApps[0].id, pax: 1, status: "pending" }).onConflictDoNothing();

  /* blocks + incidents */
  await db.insert(s.venueBlocks).values({ venueId: MN, personId: pid["Kai"], source: "not_a_fit", createdBy: note.id });
  await db.insert(s.incidents).values({ personId: pid["Mint"], venueId: MN, night: "2026-08-15", kind: "lateness", note: "Arrived 23:20, venue informed", createdBy: peem.id });

  /* expenses */
  const ex: [string, string, string, string, string, boolean, string][] = [
    ["2026-10-08", "Staff / PIC", "PIC stipend · Nat · week 40", "Nat", "6000", false, "180"],
    ["2026-10-08", "Professional fees", "Accountant · September close", "Siam Accounting", "4500", true, "135"],
    ["2026-10-07", "Entertainment", "Venue tasting · Neon Garden trial", "Neon Garden", "5800", false, "0"],
    ["2026-10-06", "Software", "Hosting + database", "Supabase Inc.", "1450", false, "0"],
    ["2026-10-05", "Marketing", "IG ads · Oct week 1", "Meta", "3100", false, "0"],
    ["2026-10-04", "Photography", "KOL portfolio shoot · 6 people", "Studio 22", "2600", false, "78"],
    ["2026-10-03", "Transport", "Grab · PIC to venues", "Grab", "1240", false, "0"],
    ["2026-10-02", "Office", "Co-working · October", "The Hive", "3200", true, "0"],
    ["2026-10-01", "Bank fees", "Transfer fees · Sep", "KBANK", "420", false, "0"],
  ];
  for (const [datePaid, category, description, vendor, amount, taxInvoice, wht] of ex) {
    await db.insert(s.expenses).values({ datePaid, category, description, vendor, amount, taxInvoice, whtWithheld: wht, createdBy: peem.id });
  }

  /* notifications for the founder inbox / venue */
  await db.insert(s.notifications).values([
    { userId: note.id, kind: "shortlist_published", title: `Shortlist ready · ${nextNightMN}`, link: `/venue/nights/${nextNightMN}` },
    { userId: peem.id, kind: "dispute", title: "Disputed · Tar @ Maison Noir", link: "/admin/m/disputes" },
  ]);

  console.log("seeded. tonight =", night, "· next Maison Noir night =", nextNightMN, "· draft =", wedNight.night);
  await sql.end();
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
