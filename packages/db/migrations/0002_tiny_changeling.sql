CREATE TABLE "turn_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"turn_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"fluency_score" numeric(2, 1),
	"grammar_score" numeric(2, 1),
	"vocabulary_score" numeric(2, 1),
	"pronunciation_score" numeric(2, 1),
	"original_sentence" text,
	"corrected_sentence" text,
	"original_markup" jsonb,
	"corrected_markup" jsonb,
	"explanations" jsonb,
	"encouragement" text,
	"provider_model" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "turn_feedback" ADD CONSTRAINT "turn_feedback_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "turn_feedback_turn_id_uidx" ON "turn_feedback" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "turn_feedback_status_requested_at_idx" ON "turn_feedback" USING btree ("status","requested_at");