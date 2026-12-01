import { eq, inArray } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import { applyIdentityEvent, closeDatabaseConnection, db, schema } from '../src/index.js'

const clerkId = `user_test_${crypto.randomUUID()}`
const eventIds: string[] = []

function eventId() {
  const id = `evt_test_${crypto.randomUUID()}`
  eventIds.push(id)
  return id
}

afterAll(async () => {
  await db.delete(schema.users).where(eq(schema.users.clerkId, clerkId))
  await db
    .delete(schema.identityWebhookEvents)
    .where(inArray(schema.identityWebhookEvents.eventId, eventIds))
  await closeDatabaseConnection()
})

describe('identity webhook inbox', () => {
  it('applies each delivery once and rejects stale profile state', async () => {
    const firstEventId = eventId()
    await expect(
      applyIdentityEvent({
        eventId: firstEventId,
        eventType: 'user.created',
        eventTimestamp: 200,
        user: { clerkId, primaryEmail: 'first@example.invalid' },
      }),
    ).resolves.toBe('applied')

    await expect(
      applyIdentityEvent({
        eventId: firstEventId,
        eventType: 'user.created',
        eventTimestamp: 200,
        user: { clerkId, primaryEmail: 'duplicate@example.invalid' },
      }),
    ).resolves.toBe('duplicate')

    await applyIdentityEvent({
      eventId: eventId(),
      eventType: 'user.updated',
      eventTimestamp: 300,
      user: { clerkId, primaryEmail: 'latest@example.invalid' },
    })
    await applyIdentityEvent({
      eventId: eventId(),
      eventType: 'user.updated',
      eventTimestamp: 100,
      user: { clerkId, primaryEmail: 'stale@example.invalid' },
    })

    const [user] = await db.select().from(schema.users).where(eq(schema.users.clerkId, clerkId))
    expect(user?.primaryEmail).toBe('latest@example.invalid')
    expect(user?.identityVersion).toBe(300)
  })

  it('soft-deletes the application profile', async () => {
    await applyIdentityEvent({
      eventId: eventId(),
      eventType: 'user.deleted',
      eventTimestamp: 400,
      user: { clerkId },
    })

    const [user] = await db.select().from(schema.users).where(eq(schema.users.clerkId, clerkId))
    expect(user?.deletedAt).toBeInstanceOf(Date)
    expect(user?.identityVersion).toBe(400)
  })
})
