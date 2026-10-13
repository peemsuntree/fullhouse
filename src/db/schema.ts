/**
 * Full House data model.
 *
 * Rules that shape this file:
 * - Everything joins on stable uuids, never on typed names.
 * - Prices and pay are COPIED onto shortlist items and bookings when they are
 *   created, so a later rate change never rewrites history.
 * - Nothing is hard-deleted: rows carry `deletedAt`. Every change to a business
 *   table is written to `change_log` by a Postgres trigger (see sql/0002_audit.sql).
 * - Money is numeric(12,2) and handled as strings in TS (see lib/money.ts).
 * - A "night" is a business date (Asia/Bangkok, anything before 06:00 belongs to
 *   the previous night) stored as a `date`.
 */
import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  date,
  time,
  numeric,
  jsonb,
  bigserial,
  primaryKey,
  uniqueIndex,
  index,
  smallint,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const deletedAt = () => timestamp("deleted_at", { withTimezone: true });
const money = (name: string) => numeric(name, { precision: 12, scale: 2 });

/* ───────────────────────────── Enums ───────────────────────────── */

export const userRole = pgEnum("user_role", ["founder", "pic", "venue", "kol", "accountant"]);
export const userStatus = pgEnum("user_status", ["invited", "pending", "active", "disabled"]);
export const venueRole = pgEnum("venue_role", ["owner", "manager", "front_of_house"]);

export const personList = pgEnum("person_list", ["main", "kol", "ff", "reserve"]);
export const personStatus = pgEnum("person_status", [
  "new",
  "contacted",
  "confirmed",
  "active",
  "inactive",
  "blacklisted",
]);
export const offer = pgEnum("offer", ["standard_bottle", "premium_bottle", "bottle_service"]);
export const feeTier = pgEnum("fee_tier", ["none", "standard", "upper", "content"]);
export const onboardingStatus = pgEnum("onboarding_status", [
  "not_started",
  "in_progress",
  "submitted", // waiting for founder review (also after a bank-detail change)
  "complete",
]);
export const payeeType = pgEnum("payee_type", ["individual", "company"]);
export const consentKind = pgEnum("consent_kind", ["pdpa", "photo_sharing", "kol_notice"]);

export const joinStatus = pgEnum("join_status", [
  "pending",
  "held", // possible duplicate / blacklist match — founder must review
  "approved",
  "waitlisted",
  "declined",
]);

export const venueStage = pgEnum("venue_stage", [
  "lead",
  "contacted",
  "meeting",
  "proposal",
  "negotiation",
  "trial",
  "active",
  "paused",
  "lost",
]);
export const billingMode = pgEnum("billing_mode", ["prepaid_weekly", "after_week", "per_night"]);
export const unspentPolicy = pgEnum("unspent_policy", ["refund", "carry_over", "keep"]);

export const shortlistStatus = pgEnum("shortlist_status", ["draft", "published", "confirmed"]);
export const itemDecision = pgEnum("item_decision", ["picked", "passed", "sent"]);
export const passReason = pgEnum("pass_reason", ["not_a_fit", "not_tonight", "too_expensive", "other"]);
export const itemSource = pgEnum("item_source", ["builder", "application"]);

export const nightAppStatus = pgEnum("night_app_status", ["pending", "approved", "declined", "withdrawn"]);

export const bookingStatus = pgEnum("booking_status", [
  "requested", // venue picked, waiting for PIC/KOL confirmation
  "confirmed",
  "declined", // KOL can't make it — slot reopens
  "cancelled",
  "attended",
  "no_show",
  "no_entry", // refused at the door
  "disputed", // PIC and venue disagree — founder decides
]);
export const bookingSource = pgEnum("booking_source", ["shortlist", "staff_added", "application"]);
export const doorMark = pgEnum("door_mark", ["attended", "no_show", "no_entry"]);
export const noEntryReason = pgEnum("no_entry_reason", ["face", "dress", "drunk", "id", "other"]);
export const incidentKind = pgEnum("incident_kind", ["lateness", "conduct", "safety"]);

export const invoiceStatus = pgEnum("invoice_status", ["draft", "issued", "part_paid", "paid", "void"]);
export const venueCreditKind = pgEnum("venue_credit_kind", ["refund", "carry_over", "kept"]);
export const venueCreditStatus = pgEnum("venue_credit_status", ["open", "applied", "refunded", "kept"]);
export const payoutStatus = pgEnum("payout_status", [
  "pending", // night not locked yet
  "due",
  "blocked", // payee details missing / not 20+ verified (computed reason in blockReason)
  "on_hold", // founder hold, or booking disputed
  "part_paid",
  "paid",
]);
export const payoutKind = pgEnum("payout_kind", ["regular", "adjustment"]);
export const whtForm = pgEnum("wht_form", ["pnd3", "pnd53"]);

/* ───────────────────────────── Files ───────────────────────────── */

/** Private files. Served only through short-lived signed links (lib/files.ts). */
export const files = pgTable("files", {
  id: id(),
  storageKey: text("storage_key").notNull().unique(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  originalName: text("original_name"),
  /** person_photo | ig_screenshot | id_copy | bank_book | slip | receipt | wht_cert | content | guest_photo | doc */
  kind: text("kind").notNull(),
  /** person this file belongs to, if any — used by RLS */
  personId: uuid("person_id"),
  venueId: uuid("venue_id"),
  uploadedBy: uuid("uploaded_by"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
});

/* ───────────────────────────── Users & auth ───────────────────────────── */

export const users = pgTable(
  "users",
  {
    id: id(),
    /** null for KOLs who signed up with LINE and didn't share an email */
    email: text("email"),
    name: text("name").notNull(),
    passwordHash: text("password_hash"),
    googleSub: text("google_sub").unique(),
    lineSub: text("line_sub").unique(),
    role: userRole("role").notNull(),
    /** founders who also run nights can switch to the PIC app */
    alsoPic: boolean("also_pic").notNull().default(false),
    status: userStatus("status").notNull().default("invited"),
    venueId: uuid("venue_id"),
    venueRole: venueRole("venue_role"),
    personId: uuid("person_id"),
    phone: text("phone"),
    /** LINE Official Account user id once linked (for push messages) */
    lineUserId: text("line_user_id"),
    locale: text("locale"), // 'th' | 'en' — null = role default
    invitedBy: uuid("invited_by"),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)],
);

export const sessions = pgTable("sessions", {
  /** sha256 of the cookie token */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  /** founders with alsoPic can act as 'pic' */
  actingAs: userRole("acting_as"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
});

export const invites = pgTable("invites", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  email: text("email").notNull(),
  name: text("name"),
  role: userRole("role").notNull(),
  alsoPic: boolean("also_pic").notNull().default(false),
  venueId: uuid("venue_id"),
  venueRole: venueRole("venue_role"),
  personId: uuid("person_id"),
  invitedBy: uuid("invited_by").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** Sign-ins and views of ID / bank details. Never edited or deleted. */
export const accessLog = pgTable(
  "access_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id"),
    /** sign_in | sign_in_failed | sign_out | view_payee | view_id_copy | view_bank_book | export */
    kind: text("kind").notNull(),
    personId: uuid("person_id"),
    detail: text("detail"),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("access_log_at_idx").on(t.at)],
);

/* ───────────────────────────── People ───────────────────────────── */

export const people = pgTable(
  "people",
  {
    id: id(),
    /** unique, lowercase, no @ or URL — see lib/handles.ts */
    igHandle: text("ig_handle").notNull(),
    nickname: text("nickname").notNull(),
    lists: personList("lists").array().notNull().default(sql`'{}'::person_list[]`),
    /** Model | Influencer | DJ | Creator | … */
    type: text("type"),
    subtype: text("subtype"),
    gender: text("gender"),
    followers: integer("followers"),
    followersCheckedAt: date("followers_checked_at"),
    tiktok: text("tiktok"),
    area: text("area"),
    phone: text("phone"),
    email: text("email"),
    birthYear: smallint("birth_year"),
    defaultOffer: offer("default_offer").notNull().default("standard_bottle"),
    defaultFeeTier: feeTier("default_fee_tier").notNull().default("standard"),
    status: personStatus("status").notNull().default("new"),
    blacklistReason: text("blacklist_reason"),
    blacklistedBy: uuid("blacklisted_by"),
    blacklistedAt: timestamp("blacklisted_at", { withTimezone: true }),
    picUserId: uuid("pic_user_id"),
    verified20: boolean("verified_20").notNull().default(false),
    onboardingStatus: onboardingStatus("onboarding_status").notNull().default("not_started"),
    /** step reached in K1 onboarding (1..6) */
    onboardingStep: smallint("onboarding_step").notNull().default(1),
    remarks: text("remarks"),
    mergedIntoId: uuid("merged_into_id"),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex("people_ig_handle_uq").on(t.igHandle).where(sql`${t.deletedAt} is null and ${t.mergedIntoId} is null`),
    index("people_status_idx").on(t.status),
  ],
);

export const personPhotos = pgTable(
  "person_photos",
  {
    id: id(),
    personId: uuid("person_id").notNull(),
    fileId: uuid("file_id").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("person_photos_person_idx").on(t.personId)],
);

/**
 * Payee details. Sensitive columns are encrypted field by field
 * (lib/crypto.ts — `*Enc` columns hold "v1:iv:tag:cipher" base64).
 * Visible only to founders and the KOL themselves; every view is logged.
 */
export const payees = pgTable("payees", {
  personId: uuid("person_id").primaryKey(),
  payeeType: payeeType("payee_type").notNull().default("individual"),
  legalNameEnc: text("legal_name_enc"),
  taxIdEnc: text("tax_id_enc"),
  addressEnc: text("address_enc"),
  bank: text("bank"), // KBANK, SCB, BBL, KTB, BAY …
  accountNameEnc: text("account_name_enc"),
  accountNoEnc: text("account_no_enc"),
  /** last 4 digits for display ("KBANK •••4821"); not sensitive on its own */
  accountLast4: text("account_last4"),
  promptPayEnc: text("prompt_pay_enc"),
  promptPayLast4: text("prompt_pay_last4"),
  phoneEnc: text("phone_enc"),
  email: text("email"),
  idCopyFileId: uuid("id_copy_file_id"),
  bankBookFileId: uuid("bank_book_file_id"),
  /** true after the KOL edits bank details — founder must re-approve before pay */
  needsReview: boolean("needs_review").notNull().default(false),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const consents = pgTable("consents", {
  id: id(),
  personId: uuid("person_id").notNull(),
  kind: consentKind("kind").notNull(),
  /** KOL Notice version, e.g. "2026-10" */
  version: text("version"),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
});

/** Self sign-ups (K0 → F16). No app access until approved. */
export const joinApplications = pgTable("join_applications", {
  id: id(),
  userId: uuid("user_id").notNull(),
  igHandle: text("ig_handle").notNull(),
  nickname: text("nickname").notNull(),
  type: text("type"),
  subtype: text("subtype"),
  gender: text("gender"),
  followers: integer("followers"),
  age: smallint("age"),
  area: text("area"),
  nightsPreferred: text("nights_preferred"),
  tiktok: text("tiktok"),
  pastWork: text("past_work"),
  referral: text("referral"),
  phone: text("phone"),
  idNumberHash: text("id_number_hash"), // sha256, only for blacklist matching
  igScreenshotFileId: uuid("ig_screenshot_file_id"),
  photoFileIds: uuid("photo_file_ids").array().notNull().default(sql`'{}'::uuid[]`),
  declared20: boolean("declared_20").notNull().default(false),
  pdpaAcceptedAt: timestamp("pdpa_accepted_at", { withTimezone: true }),
  status: joinStatus("status").notNull().default("pending"),
  /** { duplicatePersonIds: [], blacklistPersonIds: [], matchedOn: ['phone','ig',…] } */
  matchFlags: jsonb("match_flags").notNull().default(sql`'{}'::jsonb`),
  internalNote: text("internal_note"),
  picUserId: uuid("pic_user_id"),
  decidedBy: uuid("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  personId: uuid("person_id"),
  reapplyAfter: date("reapply_after"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── Venues ───────────────────────────── */

export const venues = pgTable("venues", {
  id: id(),
  name: text("name").notNull(),
  legalName: text("legal_name"),
  legalNameTh: text("legal_name_th"),
  address: text("address"),
  taxId: text("tax_id"),
  branch: text("branch"), // "สำนักงานใหญ่" or "00001"
  stage: venueStage("stage").notNull().default("lead"),
  area: text("area"),
  type: text("type"),
  groupName: text("group_name"),
  capacity: integer("capacity"),
  /** 0=Sun … 6=Sat */
  openNights: smallint("open_nights").array().notNull().default(sql`'{}'::smallint[]`),
  defaultCheckIn: time("default_check_in").notNull().default("22:30"),
  defaultCheckOut: time("default_check_out").notNull().default("03:30"),
  picUserId: uuid("pic_user_id"),
  lineGroup: text("line_group"),
  mapsUrl: text("maps_url"),
  igHandle: text("ig_handle"),
  weeklyBudget: money("weekly_budget"),
  unspentPolicy: unspentPolicy("unspent_policy").notNull().default("refund"),
  billingMode: billingMode("billing_mode").notNull().default("after_week"),
  termsDays: integer("terms_days").notNull().default(7),
  withholdsWht: boolean("withholds_wht").notNull().default(true),
  contractStart: date("contract_start"),
  contractEnd: date("contract_end"),
  nextAction: text("next_action"),
  nextActionDate: date("next_action_date"),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

export const venueContacts = pgTable("venue_contacts", {
  id: id(),
  venueId: uuid("venue_id").notNull(),
  name: text("name").notNull(),
  nickname: text("nickname"),
  role: text("role"),
  isMain: boolean("is_main").notNull().default(false),
  isDecisionMaker: boolean("is_decision_maker").notNull().default(false),
  phone: text("phone"),
  lineId: text("line_id"),
  email: text("email"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
});

/** V10 weekly pattern. slots = 0 means closed that weekday. */
export const venueSlotPatterns = pgTable(
  "venue_slot_patterns",
  {
    venueId: uuid("venue_id").notNull(),
    dow: smallint("dow").notNull(), // 0=Sun … 6=Sat
    slots: integer("slots").notNull().default(0),
    checkIn: time("check_in"),
    checkOut: time("check_out"),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.venueId, t.dow] })],
);

/** "Not a fit" (venue pass) or "no entry + block" → hidden from that venue's shortlists. Only founders lift. */
export const venueBlocks = pgTable("venue_blocks", {
  id: id(),
  venueId: uuid("venue_id").notNull(),
  personId: uuid("person_id").notNull(),
  /** not_a_fit | no_entry */
  source: text("source").notNull(),
  note: text("note"),
  shortlistItemId: uuid("shortlist_item_id"),
  bookingId: uuid("booking_id"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  liftedBy: uuid("lifted_by"),
  liftedAt: timestamp("lifted_at", { withTimezone: true }),
  liftReason: text("lift_reason"),
});

/* ───────────────────────────── Pricing ───────────────────────────── */

export const tiers = pgTable(
  "tiers",
  {
    id: id(),
    offer: offer("offer").notNull(),
    feeTier: feeTier("fee_tier").notNull(),
    venuePrice: money("venue_price").notNull(),
    netPay: money("net_pay").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("tiers_offer_fee_uq").on(t.offer, t.feeTier)],
);

/** The rate card. History kept: the current rate is the latest effectiveFrom <= night. */
export const rates = pgTable(
  "rates",
  {
    id: id(),
    personId: uuid("person_id").notNull(),
    venueId: uuid("venue_id").notNull(),
    venuePrice: money("venue_price").notNull(),
    netPay: money("net_pay").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    setBy: uuid("set_by"),
    createdAt: createdAt(),
  },
  (t) => [index("rates_person_venue_idx").on(t.personId, t.venueId, t.effectiveFrom)],
);

/* ───────────────────────────── Nights, shortlists, bookings ───────────────────────────── */

export const venueNights = pgTable(
  "venue_nights",
  {
    id: id(),
    venueId: uuid("venue_id").notNull(),
    night: date("night").notNull(),
    /** KOLs and F&F both count. null = not set → no shortlist */
    openSlots: integer("open_slots"),
    closed: boolean("closed").notNull().default(false),
    /** changed by hand (pattern won't overwrite) */
    manual: boolean("manual").notNull().default(false),
    setBy: uuid("set_by"),
    setAt: timestamp("set_at", { withTimezone: true }),
    checkIn: time("check_in"),
    checkOut: time("check_out"),
    dressCode: text("dress_code"),
    notes: text("notes"),
    /** handles to tag, shown in the KOL night brief */
    tagHandles: text("tag_handles"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("venue_nights_uq").on(t.venueId, t.night)],
);

export const shortlists = pgTable("shortlists", {
  id: id(),
  venueNightId: uuid("venue_night_id").notNull().unique(),
  status: shortlistStatus("status").notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishedBy: uuid("published_by"),
  venueConfirmedAt: timestamp("venue_confirmed_at", { withTimezone: true }),
  venueConfirmedBy: uuid("venue_confirmed_by"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const shortlistItems = pgTable(
  "shortlist_items",
  {
    id: id(),
    shortlistId: uuid("shortlist_id").notNull(),
    personId: uuid("person_id").notNull(),
    /** copied from rate/tier when added; re-copied on publish */
    venuePrice: money("venue_price"),
    netPay: money("net_pay"),
    /** where the price came from: rate | tier | manual */
    priceSource: text("price_source"),
    sortPosition: integer("sort_position").notNull().default(0),
    note: text("note"),
    pax: integer("pax").notNull().default(1),
    source: itemSource("source").notNull().default("builder"),
    nightApplicationId: uuid("night_application_id"),
    decision: itemDecision("decision"),
    passReason: passReason("pass_reason"),
    passNote: text("pass_note"),
    decidedBy: uuid("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** removed from the list (dropped because booked elsewhere, or by the PIC) */
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedReason: text("removed_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("shortlist_items_list_idx").on(t.shortlistId), index("shortlist_items_person_idx").on(t.personId)],
);

/** K8 — a KOL applies to an open venue night; the PIC approves (with price) → shortlist item. */
export const nightApplications = pgTable(
  "night_applications",
  {
    id: id(),
    personId: uuid("person_id").notNull(),
    venueNightId: uuid("venue_night_id").notNull(),
    pax: integer("pax").notNull().default(1),
    status: nightAppStatus("status").notNull().default("pending"),
    venuePrice: money("venue_price"),
    netPay: money("net_pay"),
    decidedBy: uuid("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    declineReason: text("decline_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("night_app_uq").on(t.personId, t.venueNightId)],
);

/** People coming with a KOL (K8) — photos shown to the venue before it picks. */
export const groupGuests = pgTable("group_guests", {
  id: id(),
  nightApplicationId: uuid("night_application_id"),
  bookingId: uuid("booking_id"),
  nickname: text("nickname"),
  igHandle: text("ig_handle"),
  photoFileId: uuid("photo_file_id"),
  position: integer("position").notNull().default(0),
  createdAt: createdAt(),
});

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    night: date("night").notNull(),
    venueId: uuid("venue_id").notNull(),
    venueNightId: uuid("venue_night_id").notNull(),
    personId: uuid("person_id").notNull(),
    shortlistItemId: uuid("shortlist_item_id"),
    source: bookingSource("source").notNull(),
    pax: integer("pax").notNull().default(1),
    status: bookingStatus("status").notNull(),
    statusReason: text("status_reason"),
    offer: offer("offer"),
    feeTier: feeTier("fee_tier"),
    /** optional for F&F — copied at creation, never recalculated */
    venuePrice: money("venue_price"),
    netPay: money("net_pay"),
    picUserId: uuid("pic_user_id"),
    requestedBy: uuid("requested_by"),
    requestedAt: timestamp("requested_at", { withTimezone: true }),
    /** KOL accepted the offer in the app (K2) */
    kolAcceptedAt: timestamp("kol_accepted_at", { withTimezone: true }),
    confirmedBy: uuid("confirmed_by"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    arrivalAt: timestamp("arrival_at", { withTimezone: true }),
    arrivalBy: uuid("arrival_by"),
    exitAt: timestamp("exit_at", { withTimezone: true }),
    exitBy: uuid("exit_by"),
    late: boolean("late").notNull().default(false),
    leftEarly: boolean("left_early").notNull().default(false),
    /** what each side recorded at the door — disagreement → disputed */
    picMark: doorMark("pic_mark"),
    picMarkAt: timestamp("pic_mark_at", { withTimezone: true }),
    picMarkBy: uuid("pic_mark_by"),
    venueMark: doorMark("venue_mark"),
    venueMarkAt: timestamp("venue_mark_at", { withTimezone: true }),
    venueMarkBy: uuid("venue_mark_by"),
    noEntryReason: noEntryReason("no_entry_reason"),
    noEntryNote: text("no_entry_note"),
    reportedForBlacklist: boolean("reported_for_blacklist").notNull().default(false),
    disputeResolvedBy: uuid("dispute_resolved_by"),
    disputeResolvedAt: timestamp("dispute_resolved_at", { withTimezone: true }),
    disputeReason: text("dispute_reason"),
    venueRating: smallint("venue_rating"),
    venueComment: text("venue_comment"),
    ratedBy: uuid("rated_by"),
    ratedAt: timestamp("rated_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("bookings_night_idx").on(t.night),
    index("bookings_venue_night_idx").on(t.venueId, t.night),
    index("bookings_person_idx").on(t.personId, t.night),
    // One person cannot be requested or confirmed at two venues on the same night.
    uniqueIndex("bookings_one_active_per_night")
      .on(t.personId, t.night)
      .where(sql`${t.status} in ('requested','confirmed','attended','disputed')`),
  ],
);

export const contentPosts = pgTable("content_posts", {
  id: id(),
  bookingId: uuid("booking_id").notNull(),
  personId: uuid("person_id").notNull(),
  url: text("url").notNull(),
  platform: text("platform"), // instagram | tiktok | other
  postedAt: timestamp("posted_at", { withTimezone: true }),
  screenshotFileId: uuid("screenshot_file_id"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
});

export const incidents = pgTable("incidents", {
  id: id(),
  personId: uuid("person_id").notNull(),
  venueId: uuid("venue_id"),
  bookingId: uuid("booking_id"),
  night: date("night"),
  kind: incidentKind("kind").notNull(),
  note: text("note").notNull(),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
});

/* ───────────────────────────── Billing ───────────────────────────── */

export const invoices = pgTable("invoices", {
  id: id(),
  /** INV-2026-0001 — assigned once at issue, never reused or recalculated */
  number: text("number").unique(),
  venueId: uuid("venue_id").notNull(),
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  issueDate: date("issue_date"),
  dueDate: date("due_date"),
  subtotal: money("subtotal").notNull().default("0"),
  vat: money("vat").notNull().default("0"),
  total: money("total").notNull().default("0"),
  wht: money("wht").notNull().default("0"),
  /** expected payment = total − WHT */
  netExpected: money("net_expected").notNull().default("0"),
  status: invoiceStatus("status").notNull().default("draft"),
  notes: text("notes"),
  issuedBy: uuid("issued_by"),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  voidReason: text("void_reason"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const invoiceLines = pgTable("invoice_lines", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull(),
  position: integer("position").notNull(),
  description: text("description").notNull(),
  qty: numeric("qty", { precision: 10, scale: 2 }).notNull(),
  unitPrice: money("unit_price").notNull(),
  amount: money("amount").notNull(),
  /** kol | ff | no_show | adjustment | other */
  kind: text("kind").notNull().default("kol"),
  bookingIds: uuid("booking_ids").array().notNull().default(sql`'{}'::uuid[]`),
});

export const receipts = pgTable("receipts", {
  id: id(),
  /** RC-2026-0001 */
  number: text("number").notNull().unique(),
  invoiceId: uuid("invoice_id").notNull(),
  date: date("date").notNull(),
  /** cash actually received */
  amount: money("amount").notNull(),
  /** venue WHT deducted against this receipt */
  whtDeducted: money("wht_deducted").notNull().default("0"),
  method: text("method").notNull(), // transfer | cash | cheque
  reference: text("reference"),
  fileId: uuid("file_id"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
});

/** The 3% certificates venues owe Full House. */
export const venueWhtCerts = pgTable("venue_wht_certs", {
  id: id(),
  venueId: uuid("venue_id").notNull(),
  invoiceId: uuid("invoice_id").notNull(),
  amount: money("amount").notNull(),
  receivedAt: date("received_at"),
  fileId: uuid("file_id"),
  uploadedBy: uuid("uploaded_by"),
  createdAt: createdAt(),
});

/**
 * Unspent prepaid budget after a week is reconciled (one row per budget
 * invoice): refunded to the venue, carried over (a negative line on its next
 * budget invoice) or kept, per `venues.unspent_policy`.
 */
export const venueCredits = pgTable(
  "venue_credits",
  {
    id: id(),
    venueId: uuid("venue_id").notNull(),
    /** the budget invoice that was reconciled */
    sourceInvoiceId: uuid("source_invoice_id").notNull(),
    weekStart: date("week_start").notNull(),
    kind: venueCreditKind("kind").notNull(),
    amount: money("amount").notNull(),
    status: venueCreditStatus("status").notNull(),
    /** the budget invoice a carry-over was deducted on */
    appliedInvoiceId: uuid("applied_invoice_id"),
    refundedAt: date("refunded_at"),
    transferRef: text("transfer_ref"),
    slipFileId: uuid("slip_file_id"),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("venue_credits_source_uq").on(t.sourceInvoiceId), index("venue_credits_venue_idx").on(t.venueId, t.status)],
);

/* ───────────────────────────── Payouts & tax ───────────────────────────── */

export const payouts = pgTable(
  "payouts",
  {
    id: id(),
    personId: uuid("person_id").notNull(),
    night: date("night").notNull(),
    kind: payoutKind("kind").notNull().default("regular"),
    adjustsPayoutId: uuid("adjusts_payout_id"),
    gross: money("gross").notNull(),
    wht: money("wht").notNull(),
    net: money("net").notNull(),
    payBy: date("pay_by").notNull(),
    status: payoutStatus("status").notNull().default("pending"),
    blockReason: text("block_reason"),
    holdReason: text("hold_reason"),
    heldBy: uuid("held_by"),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("payouts_person_night_idx").on(t.personId, t.night)],
);

export const payoutLines = pgTable("payout_lines", {
  id: id(),
  payoutId: uuid("payout_id").notNull(),
  bookingId: uuid("booking_id").notNull(),
  amount: money("amount").notNull(),
});

export const payments = pgTable("payments", {
  id: id(),
  payoutId: uuid("payout_id").notNull(),
  paidAt: date("paid_at").notNull(),
  /** gross covered by this payment (pro-rata share of the payout) */
  gross: money("gross").notNull(),
  wht: money("wht").notNull(),
  /** amount actually transferred */
  amount: money("amount").notNull(),
  transferRef: text("transfer_ref"),
  slipFileId: uuid("slip_file_id"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
});

export const whtCertificates = pgTable(
  "wht_certificates",
  {
    id: id(),
    paymentId: uuid("payment_id").notNull().unique(),
    personId: uuid("person_id").notNull(),
    /** "2569/0001" — Buddhist-era year / 4 digits, fixed at issue */
    number: text("number").notNull().unique(),
    yearBe: integer("year_be").notNull(),
    seq: integer("seq").notNull(),
    form: whtForm("form").notNull(),
    /** first day of the filing month */
    filingMonth: date("filing_month").notNull(),
    lineNo: integer("line_no").notNull(),
    incomeLine: integer("income_line").notNull().default(5),
    amountPaid: money("amount_paid").notNull(),
    tax: money("tax").notNull(),
    /** payee snapshot at issue (legal name, tax id, address) — encrypted json */
    payeeSnapshotEnc: text("payee_snapshot_enc"),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("wht_line_uq").on(t.filingMonth, t.form, t.lineNo)],
);

/** Gap-free counters: INV-2026, RC-2026, WHT-2569 */
export const numberSequences = pgTable("number_sequences", {
  key: text("key").primaryKey(),
  last: integer("last").notNull().default(0),
});

export const expenses = pgTable("expenses", {
  id: id(),
  datePaid: date("date_paid").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  vendor: text("vendor"),
  amount: money("amount").notNull(),
  vatIncluded: boolean("vat_included").notNull().default(false),
  taxInvoice: boolean("tax_invoice").notNull().default(false),
  whtWithheld: money("wht_withheld").notNull().default("0"),
  receiptFileId: uuid("receipt_file_id"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
});

/* ───────────────────────────── Settings ───────────────────────────── */

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  companyNameTh: text("company_name_th"),
  companyNameEn: text("company_name_en"),
  taxId: text("tax_id"),
  branch: text("branch").notNull().default("สำนักงานใหญ่"),
  addressTh: text("address_th"),
  addressEn: text("address_en"),
  bankForVenues: text("bank_for_venues"),
  vatRegistered: boolean("vat_registered").notNull().default(false),
  vatRate: numeric("vat_rate", { precision: 5, scale: 4 }).notNull().default("0.07"),
  vatThreshold: money("vat_threshold").notNull().default("1800000"),
  whtRate: numeric("wht_rate", { precision: 5, scale: 4 }).notNull().default("0.03"),
  whtThreshold: money("wht_threshold").notNull().default("0"),
  incomeLine: integer("income_line").notNull().default(5),
  /** payouts are due N days after the night */
  payDayOffset: integer("pay_day_offset").notNull().default(1),
  nightCutoffHour: integer("night_cutoff_hour").notNull().default(6),
  nightLockHour: integer("night_lock_hour").notNull().default(4),
  lockAfterCheckoutMinutes: integer("lock_after_checkout_minutes").notNull().default(30),
  lateMinutes: integer("late_minutes").notNull().default(15),
  defaultTermsDays: integer("default_terms_days").notNull().default(7),
  lowMarginPct: numeric("low_margin_pct", { precision: 5, scale: 2 }).notNull().default("25"),
  kolNoticeVersion: text("kol_notice_version").notNull().default("2026-10"),
  /** PIC contact shown in KOL briefs when the venue has none */
  supportPhone: text("support_phone"),
  updatedAt: updatedAt(),
});

export const holidays = pgTable("holidays", {
  date: date("date").primaryKey(),
  name: text("name").notNull(),
});

/* ───────────────────────────── Logs & notifications ───────────────────────────── */

/** Written by trigger. Entries are never edited or deleted. */
export const changeLog = pgTable(
  "change_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tableName: text("table_name").notNull(),
    recordId: text("record_id").notNull(),
    /** insert | update | delete */
    op: text("op").notNull(),
    field: text("field"),
    before: jsonb("before"),
    after: jsonb("after"),
    byUserId: uuid("by_user_id"),
    reason: text("reason"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("change_log_record_idx").on(t.tableName, t.recordId), index("change_log_at_idx").on(t.at)],
);

/** Outbox for in-app + email + LINE notifications. */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id").notNull(),
    /** shortlist_published | pick_confirmed | pick_declined | booking_reminder | payment_sent | invoice_issued | … */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    lineSentAt: timestamp("line_sent_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const EXPENSE_CATEGORIES = [
  "Staff / PIC",
  "Marketing",
  "Software",
  "Transport",
  "Entertainment",
  "Office",
  "Professional fees",
  "Photography",
  "Bank fees",
  "Travel",
  "Gifts / F&F",
  "Other",
] as const;

/** One-time codes a user sends to the Full House LINE Official Account to link it (webhook sets users.line_user_id). */
export const lineLinkCodes = pgTable("line_link_codes", {
  code: text("code").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});
