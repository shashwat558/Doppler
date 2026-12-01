import type { RealtimeServerEvent } from '@avela/contracts'
import { Redis } from 'ioredis'

export type UnsequencedServerEvent = RealtimeServerEvent extends infer Event
  ? Event extends RealtimeServerEvent
    ? Omit<Event, 'sequence'>
    : never
  : never

export interface SessionEventStore {
  append(sessionId: string, event: UnsequencedServerEvent): Promise<RealtimeServerEvent>
  replayAfter(sessionId: string, sequence: number): Promise<RealtimeServerEvent[]>
  isReady(): Promise<boolean>
  close(): Promise<void>
}

export class MemorySessionEventStore implements SessionEventStore {
  private readonly sessions = new Map<string, RealtimeServerEvent[]>()

  async append(sessionId: string, event: UnsequencedServerEvent) {
    const events = this.sessions.get(sessionId) ?? []
    const sequenced = {
      ...event,
      sequence: (events.at(-1)?.sequence ?? 0) + 1,
    } as RealtimeServerEvent
    events.push(sequenced)
    this.sessions.set(sessionId, events.slice(-500))
    return sequenced
  }

  async replayAfter(sessionId: string, sequence: number) {
    return (this.sessions.get(sessionId) ?? []).filter((event) => event.sequence > sequence)
  }

  async isReady() {
    return true
  }

  async close() {}
}

const appendScript = `
local sequence = redis.call('INCR', KEYS[1])
local event = cjson.decode(ARGV[1])
event.sequence = sequence
local encoded = cjson.encode(event)
redis.call('RPUSH', KEYS[2], encoded)
redis.call('LTRIM', KEYS[2], -500, -1)
redis.call('EXPIRE', KEYS[1], 86400)
redis.call('EXPIRE', KEYS[2], 86400)
return encoded
`

export class RedisSessionEventStore implements SessionEventStore {
  private readonly redis: Redis

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    })
  }

  private keys(sessionId: string) {
    return [`avela:session:${sessionId}:sequence`, `avela:session:${sessionId}:events`] as const
  }

  async append(sessionId: string, event: UnsequencedServerEvent) {
    if (this.redis.status === 'wait') await this.redis.connect()
    const [sequenceKey, eventsKey] = this.keys(sessionId)
    const encoded = await this.redis.eval(
      appendScript,
      2,
      sequenceKey,
      eventsKey,
      JSON.stringify(event),
    )
    return JSON.parse(String(encoded)) as RealtimeServerEvent
  }

  async replayAfter(sessionId: string, sequence: number) {
    if (this.redis.status === 'wait') await this.redis.connect()
    const [, eventsKey] = this.keys(sessionId)
    const encoded: string[] = await this.redis.lrange(eventsKey, 0, -1)
    return encoded
      .map((event) => JSON.parse(event) as RealtimeServerEvent)
      .filter((event) => event.sequence > sequence)
  }

  async isReady() {
    try {
      if (this.redis.status === 'wait') await this.redis.connect()
      return (await this.redis.ping()) === 'PONG'
    } catch {
      return false
    }
  }

  async close() {
    if (this.redis.status !== 'end') await this.redis.quit()
  }
}
