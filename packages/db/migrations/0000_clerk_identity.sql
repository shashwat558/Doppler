CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "clerk_id" text NOT NULL,
  "primary_email" text,
  "display_name" text,
  "avatar_url" text,
  "locale" text DEFAULT 'en' NOT NULL,
  "country_code" text,
  "age_band" text,
  "guardian_consent_status" text DEFAULT 'not_required' NOT NULL,
  "identity_version" bigint DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_clerk_id_uidx" ON "users" ("clerk_id");
CREATE INDEX IF NOT EXISTS "users_active_created_at_idx" ON "users" ("deleted_at", "created_at");

CREATE TABLE IF NOT EXISTS "identity_webhook_events" (
  "event_id" text PRIMARY KEY NOT NULL,
  "event_type" text NOT NULL,
  "event_timestamp" bigint NOT NULL,
  "processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
