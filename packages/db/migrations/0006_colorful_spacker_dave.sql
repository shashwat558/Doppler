CREATE TABLE "daily_practice_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"usage_date" date NOT NULL,
	"sessions_started" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exercise_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source_turn_id" uuid NOT NULL,
	"category" text NOT NULL,
	"exercise_type" text NOT NULL,
	"source_text" text NOT NULL,
	"target_text" text NOT NULL,
	"status" text NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feedback_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"turn_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"category" text NOT NULL,
	"before" text NOT NULL,
	"after" text NOT NULL,
	"explanation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "daily_practice_usage" ADD CONSTRAINT "daily_practice_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_assignments" ADD CONSTRAINT "exercise_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_assignments" ADD CONSTRAINT "exercise_assignments_source_turn_id_turns_id_fk" FOREIGN KEY ("source_turn_id") REFERENCES "public"."turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_errors" ADD CONSTRAINT "feedback_errors_feedback_id_turn_feedback_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."turn_feedback"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_errors" ADD CONSTRAINT "feedback_errors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_errors" ADD CONSTRAINT "feedback_errors_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "feedback_errors" (
	"id",
	"feedback_id",
	"user_id",
	"turn_id",
	"ordinal",
	"category",
	"before",
	"after",
	"explanation",
	"created_at"
)
SELECT
	gen_random_uuid(),
	feedback."id",
	session."user_id",
	turn_row."id",
	(explanation.ordinality - 1)::integer,
	explanation.value->>'category',
	explanation.value->>'before',
	explanation.value->>'after',
	explanation.value->>'explanation',
	coalesce(feedback."completed_at", feedback."updated_at")
FROM "turn_feedback" AS feedback
INNER JOIN "turns" AS turn_row ON turn_row."id" = feedback."turn_id"
INNER JOIN "practice_sessions" AS session ON session."id" = turn_row."session_id"
CROSS JOIN LATERAL jsonb_array_elements(coalesce(feedback."explanations", '[]'::jsonb)) WITH ORDINALITY AS explanation(value, ordinality)
WHERE feedback."status" = 'ready';--> statement-breakpoint
CREATE UNIQUE INDEX "daily_practice_usage_user_id_usage_date_uidx" ON "daily_practice_usage" USING btree ("user_id","usage_date");--> statement-breakpoint
CREATE UNIQUE INDEX "exercise_assignments_user_id_category_source_turn_id_uidx" ON "exercise_assignments" USING btree ("user_id","category","source_turn_id");--> statement-breakpoint
CREATE INDEX "exercise_assignments_user_id_status_created_at_idx" ON "exercise_assignments" USING btree ("user_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_errors_feedback_id_ordinal_uidx" ON "feedback_errors" USING btree ("feedback_id","ordinal");--> statement-breakpoint
CREATE INDEX "feedback_errors_user_id_category_created_at_idx" ON "feedback_errors" USING btree ("user_id","category","created_at");
