CREATE TABLE "pronunciation_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"turn_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"status" text NOT NULL,
	"reference_text" text NOT NULL,
	"overall_score" numeric(2, 1),
	"accuracy_score" numeric(5, 2),
	"fluency_score" numeric(5, 2),
	"completeness_score" numeric(5, 2),
	"word_scores" jsonb,
	"provider_model" text,
	"audio_bytes" integer,
	"last_error_code" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pronunciation_attempts" ADD CONSTRAINT "pronunciation_attempts_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pronunciation_attempts_turn_id_attempt_number_uidx" ON "pronunciation_attempts" USING btree ("turn_id","attempt_number");--> statement-breakpoint
CREATE INDEX "pronunciation_attempts_turn_id_created_at_idx" ON "pronunciation_attempts" USING btree ("turn_id","created_at");