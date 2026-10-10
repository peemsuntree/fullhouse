CREATE TYPE "public"."venue_credit_kind" AS ENUM('refund', 'carry_over', 'kept');--> statement-breakpoint
CREATE TYPE "public"."venue_credit_status" AS ENUM('open', 'applied', 'refunded', 'kept');--> statement-breakpoint
CREATE TABLE "venue_credits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"source_invoice_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"kind" "venue_credit_kind" NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"status" "venue_credit_status" NOT NULL,
	"applied_invoice_id" uuid,
	"refunded_at" date,
	"transfer_ref" text,
	"slip_file_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "venue_credits_source_uq" ON "venue_credits" USING btree ("source_invoice_id");--> statement-breakpoint
CREATE INDEX "venue_credits_venue_idx" ON "venue_credits" USING btree ("venue_id","status");--> statement-breakpoint
-- Backfill: reconcile results that used to live as markers in invoices.notes.
INSERT INTO "venue_credits" ("venue_id", "source_invoice_id", "week_start", "kind", "amount", "status", "applied_invoice_id", "created_by", "created_at")
SELECT i.venue_id, i.id, i.period_start,
       (CASE r.m[1] WHEN 'refund' THEN 'refund' WHEN 'carry' THEN 'carry_over' ELSE 'kept' END)::venue_credit_kind,
       r.m[2]::numeric(12, 2),
       (CASE r.m[1] WHEN 'refund' THEN 'open' WHEN 'keep' THEN 'kept' ELSE CASE WHEN nx.id IS NULL THEN 'open' ELSE 'applied' END END)::venue_credit_status,
       CASE WHEN r.m[1] = 'carry' THEN nx.id END,
       i.issued_by, i.updated_at
FROM "invoices" i
CROSS JOIN LATERAL regexp_match(i.notes, '\[(refund|carry|keep) ([0-9.]+)\]') AS r(m)
LEFT JOIN LATERAL (
  SELECT n.id FROM "invoices" n
  JOIN "invoice_lines" l ON l.invoice_id = n.id AND l.kind = 'carry_over'
  WHERE n.venue_id = i.venue_id AND n.period_start = i.period_start + 7 AND n.status <> 'void'
  LIMIT 1
) nx ON true
WHERE r.m IS NOT NULL AND i.status <> 'void' AND r.m[2]::numeric > 0
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "invoices"
SET notes = nullif(btrim(regexp_replace(notes, '\n?\[reconciled\][^\n]*', '', 'g'), E' \n'), '')
WHERE notes LIKE '%[reconciled]%';
