import { applyIdentityEvent, type IdentityEvent } from '@avela/db'
import { verifyWebhook } from '@clerk/nextjs/webhooks'
import { type NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const event = await verifyWebhook(request)
    const eventId = request.headers.get('svix-id')
    if (!eventId) throw new Error('Identity event did not include a delivery id')

    let identityEvent: IdentityEvent
    switch (event.type) {
      case 'user.created':
      case 'user.updated': {
        const primaryEmail = event.data.email_addresses.find(
          (email) => email.id === event.data.primary_email_address_id,
        )?.email_address
        const displayName = [event.data.first_name, event.data.last_name].filter(Boolean).join(' ')
        identityEvent = {
          eventId,
          eventType: event.type,
          eventTimestamp: event.timestamp,
          user: {
            clerkId: event.data.id,
            primaryEmail: primaryEmail ?? null,
            displayName: displayName || null,
            avatarUrl: event.data.image_url ?? null,
          },
        }
        break
      }
      case 'user.deleted': {
        if (!event.data.id) throw new Error('Identity deletion did not include a user id')
        identityEvent = {
          eventId,
          eventType: event.type,
          eventTimestamp: event.timestamp,
          user: { clerkId: event.data.id },
        }
        break
      }
      default:
        return NextResponse.json({ received: true })
    }

    const result = await applyIdentityEvent(identityEvent)

    return NextResponse.json({ received: true, result })
  } catch (error) {
    console.error('Clerk webhook verification or processing failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json({ error: 'Invalid webhook request' }, { status: 400 })
  }
}
