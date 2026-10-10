CREATE TYPE "public"."billing_mode" AS ENUM('prepaid_weekly', 'after_week', 'per_night');--> statement-breakpoint
CREATE TYPE "public"."booking_source" AS ENUM('shortlist', 'staff_added', 'application');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('requested', 'confirmed', 'declined', 'cancelled', 'attended', 'no_show', 'no_entry', 'disputed');--> statement-breakpoint
CREATE TYPE "public"."consent_kind" AS ENUM('pdpa', 'photo_sharing', 'kol_notice');--> statement-breakpoint
CREATE TYPE "public"."door_mark" AS ENUM('attended', 'no_show', 'no_entry');--> statement-breakpoint
CREATE TYPE "public"."fee_tier" AS ENUM('none', 'standard', 'upper', 'content');--> statement-breakpoint
CREATE TYPE "public"."incident_kind" AS ENUM('lateness', 'conduct', 'safety');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('draft', 'issued', 'part_paid', 'paid', 'void');--> statement-breakpoint
CREATE TYPE "public"."item_decision" AS ENUM('picked', 'passed', 'sent');--> statement-breakpoint
CREATE TYPE "public"."item_source" AS ENUM('builder', 'application');--> statement-breakpoint
CREATE TYPE "public"."join_status" AS ENUM('pending', 'held', 'approved', 'waitlisted', 'declined');--> statement-breakpoint
CREATE TYPE "public"."night_app_status" AS ENUM('pending', 'approved', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."no_entry_reason" AS ENUM('face', 'dress', 'drunk', 'id', 'other');--> statement-breakpoint
CREATE TYPE "public"."offer" AS ENUM('standard_bottle', 'premium_bottle', 'bottle_service');--> statement-breakpoint
CREATE TYPE "public"."onboarding_status" AS ENUM('not_started', 'in_progress', 'submitted', 'complete');--> statement-breakpoint
CREATE TYPE "public"."pass_reason" AS ENUM('not_a_fit', 'not_tonight', 'too_expensive', 'other');--> statement-breakpoint
CREATE TYPE "public"."payee_type" AS ENUM('individual', 'company');--> statement-breakpoint
CREATE TYPE "public"."payout_kind" AS ENUM('regular', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."payout_status" AS ENUM('pending', 'due', 'blocked', 'on_hold', 'part_paid', 'paid');--> statement-breakpoint
CREATE TYPE "public"."person_list" AS ENUM('main', 'kol', 'ff', 'reserve');--> statement-breakpoint
CREATE TYPE "public"."person_status" AS ENUM('new', 'contacted', 'confirmed', 'active', 'inactive', 'blacklisted');--> statement-breakpoint
CREATE TYPE "public"."shortlist_status" AS ENUM('draft', 'published', 'confirmed');--> statement-breakpoint
CREATE TYPE "public"."unspent_policy" AS ENUM('refund', 'carry_over', 'keep');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('founder', 'pic', 'venue', 'kol', 'accountant');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('invited', 'pending', 'active', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."venue_role" AS ENUM('owner', 'manager', 'front_of_house');--> statement-breakpoint
CREATE TYPE "public"."venue_stage" AS ENUM('lead', 'contacted', 'meeting', 'proposal', 'negotiation', 'trial', 'active', 'paused', 'lost');--> statement-breakpoint
CREATE TYPE "public"."wht_form" AS ENUM('pnd3', 'pnd53');--> statement-breakpoint
CREATE TABLE "access_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"person_id" uuid,
	"detail" text,
	"ip" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"night" date NOT NULL,
	"venue_id" uuid NOT NULL,
	"venue_night_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"shortlist_item_id" uuid,
	"source" "booking_source" NOT NULL,
	"pax" integer DEFAULT 1 NOT NULL,
	"status" "booking_status" NOT NULL,
	"status_reason" text,
	"offer" "offer",
	"fee_tier" "fee_tier",
	"venue_price" numeric(12, 2),
	"net_pay" numeric(12, 2),
	"pic_user_id" uuid,
	"requested_by" uuid,
	"requested_at" timestamp with time zone,
	"kol_accepted_at" timestamp with time zone,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"arrival_at" timestamp with time zone,
	"arrival_by" uuid,
	"exit_at" timestamp with time zone,
	"exit_by" uuid,
	"late" boolean DEFAULT false NOT NULL,
	"left_early" boolean DEFAULT false NOT NULL,
	"pic_mark" "door_mark",
	"pic_mark_at" timestamp with time zone,
	"pic_mark_by" uuid,
	"venue_mark" "door_mark",
	"venue_mark_at" timestamp with time zone,
	"venue_mark_by" uuid,
	"no_entry_reason" "no_entry_reason",
	"no_entry_note" text,
	"reported_for_blacklist" boolean DEFAULT false NOT NULL,
	"dispute_resolved_by" uuid,
	"dispute_resolved_at" timestamp with time zone,
	"dispute_reason" text,
	"venue_rating" smallint,
	"venue_comment" text,
	"rated_by" uuid,
	"rated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "change_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"table_name" text NOT NULL,
	"record_id" text NOT NULL,
	"op" text NOT NULL,
	"field" text,
	"before" jsonb,
	"after" jsonb,
	"by_user_id" uuid,
	"reason" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"kind" "consent_kind" NOT NULL,
	"version" text,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "content_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"url" text NOT NULL,
	"platform" text,
	"posted_at" timestamp with time zone,
	"screenshot_file_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date_paid" date NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"vendor" text,
	"amount" numeric(12, 2) NOT NULL,
	"vat_included" boolean DEFAULT false NOT NULL,
	"tax_invoice" boolean DEFAULT false NOT NULL,
	"wht_withheld" numeric(12, 2) DEFAULT '0' NOT NULL,
	"receipt_file_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"storage_key" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"original_name" text,
	"kind" text NOT NULL,
	"person_id" uuid,
	"venue_id" uuid,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "files_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "group_guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"night_application_id" uuid,
	"booking_id" uuid,
	"nickname" text,
	"ig_handle" text,
	"photo_file_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"date" date PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"venue_id" uuid,
	"booking_id" uuid,
	"night" date,
	"kind" "incident_kind" NOT NULL,
	"note" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"role" "user_role" NOT NULL,
	"also_pic" boolean DEFAULT false NOT NULL,
	"venue_id" uuid,
	"venue_role" "venue_role",
	"person_id" uuid,
	"invited_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"qty" numeric(10, 2) NOT NULL,
	"unit_price" numeric(12, 2) NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"kind" text DEFAULT 'kol' NOT NULL,
	"booking_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text,
	"venue_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"issue_date" date,
	"due_date" date,
	"subtotal" numeric(12, 2) DEFAULT '0' NOT NULL,
	"vat" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total" numeric(12, 2) DEFAULT '0' NOT NULL,
	"wht" numeric(12, 2) DEFAULT '0' NOT NULL,
	"net_expected" numeric(12, 2) DEFAULT '0' NOT NULL,
	"status" "invoice_status" DEFAULT 'draft' NOT NULL,
	"notes" text,
	"issued_by" uuid,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "join_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"ig_handle" text NOT NULL,
	"nickname" text NOT NULL,
	"type" text,
	"subtype" text,
	"followers" integer,
	"age" smallint,
	"area" text,
	"nights_preferred" text,
	"tiktok" text,
	"past_work" text,
	"referral" text,
	"phone" text,
	"id_number_hash" text,
	"ig_screenshot_file_id" uuid,
	"photo_file_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"declared_20" boolean DEFAULT false NOT NULL,
	"pdpa_accepted_at" timestamp with time zone,
	"status" "join_status" DEFAULT 'pending' NOT NULL,
	"match_flags" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"internal_note" text,
	"pic_user_id" uuid,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"person_id" uuid,
	"reapply_after" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "night_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"venue_night_id" uuid NOT NULL,
	"pax" integer DEFAULT 1 NOT NULL,
	"status" "night_app_status" DEFAULT 'pending' NOT NULL,
	"venue_price" numeric(12, 2),
	"net_pay" numeric(12, 2),
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"link" text,
	"email_sent_at" timestamp with time zone,
	"line_sent_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "number_sequences" (
	"key" text PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_resets" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payees" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"payee_type" "payee_type" DEFAULT 'individual' NOT NULL,
	"legal_name_enc" text,
	"tax_id_enc" text,
	"address_enc" text,
	"bank" text,
	"account_name_enc" text,
	"account_no_enc" text,
	"account_last4" text,
	"prompt_pay_enc" text,
	"prompt_pay_last4" text,
	"phone_enc" text,
	"email" text,
	"id_copy_file_id" uuid,
	"bank_book_file_id" uuid,
	"needs_review" boolean DEFAULT false NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payout_id" uuid NOT NULL,
	"paid_at" date NOT NULL,
	"gross" numeric(12, 2) NOT NULL,
	"wht" numeric(12, 2) NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"transfer_ref" text,
	"slip_file_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payout_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payout_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"night" date NOT NULL,
	"kind" "payout_kind" DEFAULT 'regular' NOT NULL,
	"adjusts_payout_id" uuid,
	"gross" numeric(12, 2) NOT NULL,
	"wht" numeric(12, 2) NOT NULL,
	"net" numeric(12, 2) NOT NULL,
	"pay_by" date NOT NULL,
	"status" "payout_status" DEFAULT 'pending' NOT NULL,
	"block_reason" text,
	"hold_reason" text,
	"held_by" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ig_handle" text NOT NULL,
	"nickname" text NOT NULL,
	"lists" "person_list"[] DEFAULT '{}'::person_list[] NOT NULL,
	"type" text,
	"subtype" text,
	"gender" text,
	"followers" integer,
	"followers_checked_at" date,
	"tiktok" text,
	"area" text,
	"phone" text,
	"email" text,
	"birth_year" smallint,
	"default_offer" "offer" DEFAULT 'standard_bottle' NOT NULL,
	"default_fee_tier" "fee_tier" DEFAULT 'standard' NOT NULL,
	"status" "person_status" DEFAULT 'new' NOT NULL,
	"blacklist_reason" text,
	"blacklisted_by" uuid,
	"blacklisted_at" timestamp with time zone,
	"pic_user_id" uuid,
	"verified_20" boolean DEFAULT false NOT NULL,
	"onboarding_status" "onboarding_status" DEFAULT 'not_started' NOT NULL,
	"onboarding_step" smallint DEFAULT 1 NOT NULL,
	"remarks" text,
	"merged_into_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "person_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"venue_id" uuid NOT NULL,
	"venue_price" numeric(12, 2) NOT NULL,
	"net_pay" numeric(12, 2) NOT NULL,
	"effective_from" date NOT NULL,
	"set_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"invoice_id" uuid NOT NULL,
	"date" date NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"wht_deducted" numeric(12, 2) DEFAULT '0' NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"file_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	CONSTRAINT "receipts_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"acting_as" "user_role",
	"expires_at" timestamp with time zone NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"company_name_th" text,
	"company_name_en" text,
	"tax_id" text,
	"branch" text DEFAULT 'สำนักงานใหญ่' NOT NULL,
	"address_th" text,
	"address_en" text,
	"bank_for_venues" text,
	"vat_registered" boolean DEFAULT false NOT NULL,
	"vat_rate" numeric(5, 4) DEFAULT '0.07' NOT NULL,
	"vat_threshold" numeric(12, 2) DEFAULT '1800000' NOT NULL,
	"wht_rate" numeric(5, 4) DEFAULT '0.03' NOT NULL,
	"wht_threshold" numeric(12, 2) DEFAULT '0' NOT NULL,
	"income_line" integer DEFAULT 5 NOT NULL,
	"pay_day_offset" integer DEFAULT 1 NOT NULL,
	"night_cutoff_hour" integer DEFAULT 6 NOT NULL,
	"night_lock_hour" integer DEFAULT 4 NOT NULL,
	"lock_after_checkout_minutes" integer DEFAULT 30 NOT NULL,
	"late_minutes" integer DEFAULT 15 NOT NULL,
	"default_terms_days" integer DEFAULT 7 NOT NULL,
	"low_margin_pct" numeric(5, 2) DEFAULT '25' NOT NULL,
	"kol_notice_version" text DEFAULT '2026-10' NOT NULL,
	"support_phone" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shortlist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shortlist_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"venue_price" numeric(12, 2),
	"net_pay" numeric(12, 2),
	"price_source" text,
	"sort_position" integer DEFAULT 0 NOT NULL,
	"note" text,
	"pax" integer DEFAULT 1 NOT NULL,
	"source" "item_source" DEFAULT 'builder' NOT NULL,
	"night_application_id" uuid,
	"decision" "item_decision",
	"pass_reason" "pass_reason",
	"pass_note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"removed_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shortlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_night_id" uuid NOT NULL,
	"status" "shortlist_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"venue_confirmed_at" timestamp with time zone,
	"venue_confirmed_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shortlists_venue_night_id_unique" UNIQUE("venue_night_id")
);
--> statement-breakpoint
CREATE TABLE "tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer" "offer" NOT NULL,
	"fee_tier" "fee_tier" NOT NULL,
	"venue_price" numeric(12, 2) NOT NULL,
	"net_pay" numeric(12, 2) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text,
	"google_sub" text,
	"line_sub" text,
	"role" "user_role" NOT NULL,
	"also_pic" boolean DEFAULT false NOT NULL,
	"status" "user_status" DEFAULT 'invited' NOT NULL,
	"venue_id" uuid,
	"venue_role" "venue_role",
	"person_id" uuid,
	"phone" text,
	"line_user_id" text,
	"locale" text,
	"invited_by" uuid,
	"last_sign_in_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_google_sub_unique" UNIQUE("google_sub"),
	CONSTRAINT "users_line_sub_unique" UNIQUE("line_sub")
);
--> statement-breakpoint
CREATE TABLE "venue_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"source" text NOT NULL,
	"note" text,
	"shortlist_item_id" uuid,
	"booking_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lifted_by" uuid,
	"lifted_at" timestamp with time zone,
	"lift_reason" text
);
--> statement-breakpoint
CREATE TABLE "venue_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"name" text NOT NULL,
	"nickname" text,
	"role" text,
	"is_main" boolean DEFAULT false NOT NULL,
	"is_decision_maker" boolean DEFAULT false NOT NULL,
	"phone" text,
	"line_id" text,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "venue_nights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"night" date NOT NULL,
	"open_slots" integer,
	"closed" boolean DEFAULT false NOT NULL,
	"manual" boolean DEFAULT false NOT NULL,
	"set_by" uuid,
	"set_at" timestamp with time zone,
	"check_in" time,
	"check_out" time,
	"dress_code" text,
	"notes" text,
	"tag_handles" text,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venue_slot_patterns" (
	"venue_id" uuid NOT NULL,
	"dow" smallint NOT NULL,
	"slots" integer DEFAULT 0 NOT NULL,
	"check_in" time,
	"check_out" time,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_slot_patterns_venue_id_dow_pk" PRIMARY KEY("venue_id","dow")
);
--> statement-breakpoint
CREATE TABLE "venue_wht_certs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"received_at" date,
	"file_id" uuid,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"legal_name" text,
	"legal_name_th" text,
	"address" text,
	"tax_id" text,
	"branch" text,
	"stage" "venue_stage" DEFAULT 'lead' NOT NULL,
	"area" text,
	"type" text,
	"group_name" text,
	"capacity" integer,
	"open_nights" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
	"default_check_in" time DEFAULT '22:30' NOT NULL,
	"default_check_out" time DEFAULT '03:30' NOT NULL,
	"pic_user_id" uuid,
	"line_group" text,
	"maps_url" text,
	"ig_handle" text,
	"weekly_budget" numeric(12, 2),
	"unspent_policy" "unspent_policy" DEFAULT 'refund' NOT NULL,
	"billing_mode" "billing_mode" DEFAULT 'after_week' NOT NULL,
	"terms_days" integer DEFAULT 7 NOT NULL,
	"withholds_wht" boolean DEFAULT true NOT NULL,
	"contract_start" date,
	"contract_end" date,
	"next_action" text,
	"next_action_date" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "wht_certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"number" text NOT NULL,
	"year_be" integer NOT NULL,
	"seq" integer NOT NULL,
	"form" "wht_form" NOT NULL,
	"filing_month" date NOT NULL,
	"line_no" integer NOT NULL,
	"income_line" integer DEFAULT 5 NOT NULL,
	"amount_paid" numeric(12, 2) NOT NULL,
	"tax" numeric(12, 2) NOT NULL,
	"payee_snapshot_enc" text,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "wht_certificates_payment_id_unique" UNIQUE("payment_id"),
	CONSTRAINT "wht_certificates_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE INDEX "access_log_at_idx" ON "access_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "bookings_night_idx" ON "bookings" USING btree ("night");--> statement-breakpoint
CREATE INDEX "bookings_venue_night_idx" ON "bookings" USING btree ("venue_id","night");--> statement-breakpoint
CREATE INDEX "bookings_person_idx" ON "bookings" USING btree ("person_id","night");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_one_active_per_night" ON "bookings" USING btree ("person_id","night") WHERE "bookings"."status" in ('requested','confirmed','attended','disputed');--> statement-breakpoint
CREATE INDEX "change_log_record_idx" ON "change_log" USING btree ("table_name","record_id");--> statement-breakpoint
CREATE INDEX "change_log_at_idx" ON "change_log" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "night_app_uq" ON "night_applications" USING btree ("person_id","venue_night_id");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "payouts_person_night_idx" ON "payouts" USING btree ("person_id","night");--> statement-breakpoint
CREATE UNIQUE INDEX "people_ig_handle_uq" ON "people" USING btree ("ig_handle") WHERE "people"."deleted_at" is null and "people"."merged_into_id" is null;--> statement-breakpoint
CREATE INDEX "people_status_idx" ON "people" USING btree ("status");--> statement-breakpoint
CREATE INDEX "person_photos_person_idx" ON "person_photos" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "rates_person_venue_idx" ON "rates" USING btree ("person_id","venue_id","effective_from");--> statement-breakpoint
CREATE INDEX "shortlist_items_list_idx" ON "shortlist_items" USING btree ("shortlist_id");--> statement-breakpoint
CREATE INDEX "shortlist_items_person_idx" ON "shortlist_items" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tiers_offer_fee_uq" ON "tiers" USING btree ("offer","fee_tier");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "venue_nights_uq" ON "venue_nights" USING btree ("venue_id","night");--> statement-breakpoint
CREATE UNIQUE INDEX "wht_line_uq" ON "wht_certificates" USING btree ("filing_month","form","line_no");