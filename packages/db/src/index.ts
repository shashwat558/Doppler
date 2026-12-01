import { lte } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema.js'

const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/avela'
const client = postgres(connectionString, {
  max: process.env.NODE_ENV === 'production' ? 10 : 1,
  prepare: false,
  idle_timeout: 20,
  connect_timeout: 10,
})

export const db = drizzle(client, { schema })

export interface IdentityEvent {
  eventId: string
  eventType: 'user.created' | 'user.updated' | 'user.deleted'
  eventTimestamp: number
  user: {
    clerkId: string
    primaryEmail?: string | null
    displayName?: string | null
    avatarUrl?: string | null
  }
}

/** Apply an identity event once, without allowing stale deliveries to overwrite newer state. */
export async function applyIdentityEvent(event: IdentityEvent): Promise<'applied' | 'duplicate'> {
  return db.transaction(async (tx) => {
    const insertedEvents = await tx
      .insert(schema.identityWebhookEvents)
      .values({
        eventId: event.eventId,
        eventType: event.eventType,
        eventTimestamp: event.eventTimestamp,
      })
      .onConflictDoNothing()
      .returning({ eventId: schema.identityWebhookEvents.eventId })

    if (insertedEvents.length === 0) return 'duplicate'

    const commonValues = {
      clerkId: event.user.clerkId,
      identityVersion: event.eventTimestamp,
      updatedAt: new Date(),
    }

    if (event.eventType === 'user.deleted') {
      const deletedAt = new Date()
      await tx
        .insert(schema.users)
        .values({ ...commonValues, deletedAt })
        .onConflictDoUpdate({
          target: schema.users.clerkId,
          set: { identityVersion: event.eventTimestamp, updatedAt: new Date(), deletedAt },
          setWhere: lte(schema.users.identityVersion, event.eventTimestamp),
        })
      return 'applied'
    }

    await tx
      .insert(schema.users)
      .values({
        ...commonValues,
        primaryEmail: event.user.primaryEmail,
        displayName: event.user.displayName,
        avatarUrl: event.user.avatarUrl,
        deletedAt: null,
      })
      .onConflictDoUpdate({
        target: schema.users.clerkId,
        set: {
          primaryEmail: event.user.primaryEmail,
          displayName: event.user.displayName,
          avatarUrl: event.user.avatarUrl,
          identityVersion: event.eventTimestamp,
          updatedAt: new Date(),
          deletedAt: null,
        },
        setWhere: lte(schema.users.identityVersion, event.eventTimestamp),
      })

    return 'applied'
  })
}

export async function closeDatabaseConnection() {
  await client.end()
}

export { schema }
