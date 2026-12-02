import type { RealtimeServerEvent } from '@avela/contracts'
import { SignJWT } from 'jose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'

import {
  MockConversationAdapter,
  MockRecognitionAdapter,
  MockSpeechSynthesisAdapter,
} from './adapters/mock.js'
import { REALTIME_TOKEN_AUDIENCE, REALTIME_TOKEN_ISSUER } from './auth.js'
import { MockPronunciationAssessmentAdapter } from './adapters/pronunciation.js'
import { readConfig } from './config.js'
import { buildServer, type ServerDependencies } from './server.js'
import { MemorySessionEventStore } from './session-store.js'

const servers: Array<ReturnType<typeof buildServer>> = []
const sockets: WebSocket[] = []
const secret = 'test-realtime-secret-with-at-least-32-characters'

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close()
  for (const server of servers.splice(0)) await server.close()
})

async function signedToken(sessionId: string) {
  return new SignJWT({
    clerkId: 'user_clerk_test',
    sessionId,
    locale: 'en',
    scenario: 'work_meeting',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(crypto.randomUUID())
    .setIssuer(REALTIME_TOKEN_ISSUER)
    .setAudience(REALTIME_TOKEN_AUDIENCE)
    .setExpirationTime('2m')
    .sign(new TextEncoder().encode(secret))
}

async function connect(url: string) {
  const socket = new WebSocket(url)
  sockets.push(socket)
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
  })
  return socket
}

function collectEvents(socket: WebSocket) {
  const events: RealtimeServerEvent[] = []
  const waiters: Array<{
    predicate: (event: RealtimeServerEvent) => boolean
    resolve: (event: RealtimeServerEvent) => void
  }> = []
  socket.on('message', (data, isBinary) => {
    if (isBinary) return
    const event = JSON.parse(data.toString()) as RealtimeServerEvent
    events.push(event)
    for (const waiter of [...waiters]) {
      if (waiter.predicate(event)) {
        waiters.splice(waiters.indexOf(waiter), 1)
        waiter.resolve(event)
      }
    }
  })
  return {
    events,
    waitFor(predicate: (event: RealtimeServerEvent) => boolean) {
      const existing = events.find(predicate)
      if (existing) return Promise.resolve(existing)
      return new Promise<RealtimeServerEvent>((resolve) => waiters.push({ predicate, resolve }))
    },
  }
}

function dependencies(eventStore = new MemorySessionEventStore()) {
  const persistence: ServerDependencies['persistence'] = {
    markActive: vi.fn(async () => {}),
    persistTurn: vi.fn(async () => {}),
    complete: vi.fn(async () => {}),
    startPronunciation: vi.fn(async () => ({
      isNew: true,
      attemptNumber: 1,
      referenceText: 'I led a project for my team.',
    })),
    completePronunciation: vi.fn(async () => {}),
    failPronunciation: vi.fn(async () => {}),
  }
  return {
    dependencies: {
      eventStore,
      recognition: new MockRecognitionAdapter('I led a project for my team.'),
      conversation: new MockConversationAdapter(),
      speech: new MockSpeechSynthesisAdapter(),
      pronunciation: new MockPronunciationAssessmentAdapter(),
      feedback: { enqueue: vi.fn(async () => {}), enqueueSession: vi.fn(async () => {}) },
      persistence,
    } satisfies ServerDependencies,
    persistence,
  }
}

describe('realtime service', () => {
  it('returns a versioned health contract', async () => {
    const server = buildServer(readConfig({ NODE_ENV: 'test' }))
    servers.push(server)
    const response = await server.inject({ method: 'GET', url: '/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'ok', service: 'realtime' })
  })

  it('rejects invalid and unsafe production configuration', () => {
    expect(() => readConfig({ REALTIME_PORT: '70000' })).toThrow()
    expect(() =>
      readConfig({
        NODE_ENV: 'production',
        REALTIME_TOKEN_SECRET: secret,
        SESSION_STORE: 'memory',
      }),
    ).toThrow('durable session store')
    expect(() =>
      readConfig({
        NODE_ENV: 'production',
        REALTIME_TOKEN_SECRET: secret,
        SESSION_STORE: 'redis',
        ASR_PROVIDER: 'streaming',
        LLM_PROVIDER: 'compatible',
        TTS_PROVIDER: 'streaming',
      }),
    ).toThrow('assessment providers')
  })

  it('accepts native Gemini configuration without redundant endpoint settings', () => {
    expect(
      readConfig({
        NODE_ENV: 'test',
        LLM_PROVIDER: 'gemini',
        LLM_API_KEY: 'test-key',
      }),
    ).toMatchObject({ LLM_PROVIDER: 'gemini', LLM_API_KEY: 'test-key' })
    expect(() => readConfig({ NODE_ENV: 'test', LLM_PROVIDER: 'gemini' })).toThrow(
      'requires its API key',
    )
  })

  it('normalizes pronunciation credentials and requires both key and region', () => {
    expect(
      readConfig({
        NODE_ENV: 'test',
        PRONUNCIATION_PROVIDER: 'azure',
        AZURE_SPEECH_KEY: 'test-key',
        AZURE_SPEECH_REGION: 'centralindia',
      }),
    ).toMatchObject({
      PRONUNCIATION_PROVIDER: 'azure',
      PRONUNCIATION_API_KEY: 'test-key',
      PRONUNCIATION_REGION: 'centralindia',
    })
    expect(() => readConfig({ NODE_ENV: 'test', PRONUNCIATION_PROVIDER: 'azure' })).toThrow(
      'requires its API key and region',
    )
  })

  it('reuses streaming recognition configuration for repeat accuracy', () => {
    expect(
      readConfig({
        NODE_ENV: 'test',
        ASR_PROVIDER: 'streaming',
        ASR_API_KEY: 'test-key',
        ASR_STREAM_URL: 'wss://api.in.deepgram.com/v1/listen',
        ASR_MODEL: 'nova-3',
      }),
    ).toMatchObject({
      PRONUNCIATION_PROVIDER: 'deepgram',
      PRONUNCIATION_API_KEY: 'test-key',
      PRONUNCIATION_URL: 'wss://api.in.deepgram.com/v1/listen',
      PRONUNCIATION_MODEL: 'nova-3',
    })
  })

  it('streams an authenticated turn and resumes ordered events', async () => {
    const eventStore = new MemorySessionEventStore()
    const testDependencies = dependencies(eventStore)
    const server = buildServer(
      readConfig({ NODE_ENV: 'test', REALTIME_TOKEN_SECRET: secret }),
      testDependencies.dependencies,
    )
    servers.push(server)
    const address = await server.listen({ host: '127.0.0.1', port: 0 })
    const websocketUrl = address.replace('http', 'ws') + '/realtime'
    const sessionId = crypto.randomUUID()
    const token = await signedToken(sessionId)

    const firstSocket = await connect(websocketUrl)
    const first = collectEvents(firstSocket)
    firstSocket.send(
      JSON.stringify({
        type: 'client.hello',
        protocolVersion: 1,
        token,
        resumeAfter: 0,
      }),
    )
    await first.waitFor((event) => event.type === 'connection.ready')

    const learnerTurnId = crypto.randomUUID()
    firstSocket.send(
      JSON.stringify({
        type: 'audio.start',
        turnId: learnerTurnId,
        format: { encoding: 'linear16', sampleRate: 16_000, channels: 1 },
      }),
    )
    firstSocket.send(Buffer.from([0, 1, 2, 3]))
    firstSocket.send(JSON.stringify({ type: 'audio.stop', turnId: learnerTurnId }))
    await first.waitFor((event) => event.type === 'turn.completed')

    expect(first.events.map((event) => event.type)).toEqual(
      expect.arrayContaining([
        'transcript.partial',
        'transcript.final',
        'tutor.text.delta',
        'tutor.text.final',
        'turn.completed',
      ]),
    )
    expect(first.events.map((event) => event.sequence)).toEqual(
      [...first.events.map((event) => event.sequence)].sort((a, b) => a - b),
    )
    expect(testDependencies.persistence.persistTurn).toHaveBeenCalledTimes(2)
    expect(testDependencies.dependencies.feedback.enqueue).toHaveBeenCalledWith(learnerTurnId)

    firstSocket.close()
    const secondSocket = await connect(websocketUrl)
    const second = collectEvents(secondSocket)
    secondSocket.send(
      JSON.stringify({
        type: 'client.hello',
        protocolVersion: 1,
        token,
        resumeAfter: 1,
      }),
    )
    const resumed = await second.waitFor(
      (event) => event.type === 'connection.ready' && event.resumed,
    )

    expect(resumed.type).toBe('connection.ready')
    expect(second.events.some((event) => event.type === 'transcript.final')).toBe(true)
    expect(second.events.at(-1)?.sequence).toBeGreaterThan(first.events.at(-1)?.sequence ?? 0)
  })

  it('assesses a corrected sentence and persists the bounded attempt', async () => {
    const testDependencies = dependencies()
    const server = buildServer(
      readConfig({ NODE_ENV: 'test', REALTIME_TOKEN_SECRET: secret }),
      testDependencies.dependencies,
    )
    servers.push(server)
    const address = await server.listen({ host: '127.0.0.1', port: 0 })
    const socket = await connect(address.replace('http', 'ws') + '/realtime')
    const events = collectEvents(socket)
    const sessionId = crypto.randomUUID()
    socket.send(
      JSON.stringify({
        type: 'client.hello',
        protocolVersion: 1,
        token: await signedToken(sessionId),
      }),
    )
    await events.waitFor((event) => event.type === 'connection.ready')

    const attemptId = crypto.randomUUID()
    const turnId = crypto.randomUUID()
    socket.send(
      JSON.stringify({
        type: 'pronunciation.start',
        attemptId,
        turnId,
        format: { encoding: 'linear16', sampleRate: 16_000, channels: 1 },
      }),
    )
    await events.waitFor((event) => event.type === 'pronunciation.started')
    socket.send(Buffer.from([0, 1, 2, 3]))
    socket.send(JSON.stringify({ type: 'pronunciation.stop', attemptId }))

    const result = await events.waitFor((event) => event.type === 'pronunciation.result')
    expect(result).toMatchObject({
      type: 'pronunciation.result',
      attemptId,
      turnId,
      attemptNumber: 1,
      result: { overallScore: 8 },
    })
    expect(testDependencies.persistence.completePronunciation).toHaveBeenCalledWith(
      attemptId,
      expect.objectContaining({ overallScore: 8 }),
      'deterministic-local-assessment',
      4,
    )
  })
})
