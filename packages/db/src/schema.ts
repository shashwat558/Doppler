import { bigint, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

/** Clerk owns identity, credentials, sessions, and verified contact methods. */
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    clerkId: text('clerk_id').notNull(),
    primaryEmail: text('primary_email'),
    displayName: text('display_name'),
    avatarUrl: text('avatar_url'),
    locale: text('locale').$type<'en' | 'es' | 'id'>().default('en').notNull(),
    countryCode: text('country_code'),
    ageBand: text('age_band').$type<'15-17' | '18+'>(),
    guardianConsentStatus: text('guardian_consent_status')
      .$type<'not_required' | 'pending' | 'verified' | 'revoked'>()
      .default('not_required')
      .notNull(),
    identityVersion: bigint('identity_version', { mode: 'number' }).default(0).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { mode: 'date', withTimezone: true }),
  },
  (user) => [
    uniqueIndex('users_clerk_id_uidx').on(user.clerkId),
    index('users_active_created_at_idx').on(user.deletedAt, user.createdAt),
  ],
)

/** Durable inbox for webhook idempotency and auditability. */
export const identityWebhookEvents = pgTable('identity_webhook_events', {
  eventId: text('event_id').primaryKey(),
  eventType: text('event_type').notNull(),
  eventTimestamp: bigint('event_timestamp', { mode: 'number' }).notNull(),
  processedAt: timestamp('processed_at', { mode: 'date', withTimezone: true })
    .defaultNow()
    .notNull(),
})
