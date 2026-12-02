CREATE TABLE "session_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"fluency_score" numeric(2, 1),
	"grammar_score" numeric(2, 1),
	"vocabulary_score" numeric(2, 1),
	"pronunciation_score" numeric(2, 1),
	"turns_reviewed" integer,
	"strengths" jsonb,
	"focus_areas" jsonb,
	"summary" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_session_id_practice_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."practice_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "session_feedback_session_id_uidx" ON "session_feedback" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "session_feedback_status_requested_at_idx" ON "session_feedback" USING btree ("status","requested_at");