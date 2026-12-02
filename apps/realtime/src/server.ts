import {
  realtimeClientMessageSchema,
  type HealthResponse,
  type RealtimeClientMessage,
  type RealtimeServerEvent,
} from '@avela/contracts'
import {
  completePracticeSession,
  completePronunciationAttempt,
  failPronunciationAttempt,
  markPracticeSessionActive,
  persistFinalTurn,
  PronunciationAttemptLimitError,
  PronunciationTargetUnavailableError,
  startPronunciationAttempt,
} from '@avela/db'
import websocket from '@fastify/websocket'
import Fastify, { LogController } from 'fastify'
import { WebSocket } from 'ws'

import { AzurePronunciationAssessmentAdapter } from './adapters/azure-pronunciation.js'
import { DeepgramRepeatAssessmentAdapter } from './adapters/deepgram-repeat-assessment.js'
import {
  MockConversationAdapter,
  MockRecognitionAdapter,
  MockSpeechSynthesisAdapter,
} from './adapters/mock.js'
import { CompatibleConversationAdapter } from './adapters/compatible-conversation.js'
import {
  FailoverConversationAdapter,
  FailoverRecognitionAdapter,
  FailoverSpeechSynthesisAdapter,
} from './adapters/failover.js'
import { StreamingRecognitionAdapter } from './adapters/streaming-recognition.js'
import { StreamingSpeechAdapter } from './adapters/streaming-speech.js'
import {
  FailoverPronunciationAssessmentAdapter,
  MockPronunciationAssessmentAdapter,
  type PronunciationAssessmentAdapter,
} from './adapters/pronunciation.js'
import { GeminiConversationAdapter } from './adapters/gemini-conversation.js'
import type {
  ConversationAdapter,
  RecognitionAdapter,
  RecognitionTurn,
  SpeechSynthesisAdapter,
} from './adapters/types.js'
import { verifyRealtimeToken } from './auth.js'
import type { RealtimeConfig } from './config.js'
import { DurableFeedbackDispatcher, type FeedbackDispatcher } from './feedback-dispatcher.js'
import {
  MemorySessionEventStore,
  RedisSessionEventStore,
  type SessionEventStore,
  type UnsequencedServerEvent,
} from './session-store.js'

interface PersistenceAdapter {
  markActive(sessionId: string, sequence: number): Promise<void>
  persistTurn(input: Parameters<typeof persistFinalTurn>[0]): Promise<unknown>
  complete(sessionId: string, sequence: number): Promise<void>
  startPronunciation(input: Parameters<typeof startPronunciationAttempt>[0]): Promise<{
    isNew: boolean
    attemptNumber: number
    referenceText: string
  }>
  completePronunciation(...input: Parameters<typeof completePronunciationAttempt>): Promise<unknown>
  failPronunciation(...input: Parameters<typeof failPronunciationAttempt>): Promise<void>
}

function required(value: string | undefined, name: string) {
  if (!value) throw new Error(`${name} is required`)
  return value
}

export interface ServerDependencies {
  eventStore: SessionEventStore
  recognition: RecognitionAdapter
  conversation: ConversationAdapter
  speech: SpeechSynthesisAdapter
  pronunciation: PronunciationAssessmentAdapter
  feedback: FeedbackDispatcher
  persistence: PersistenceAdapter
}

function defaultDependencies(config: RealtimeConfig): ServerDependencies {
  const primaryRecognition =
    config.ASR_PROVIDER === 'mock'
      ? new MockRecognitionAdapter(config.MOCK_ASR_TRANSCRIPT)
      : new StreamingRecognitionAdapter({
          url: required(config.ASR_STREAM_URL, 'ASR_STREAM_URL'),
          apiKey: required(config.ASR_API_KEY, 'ASR_API_KEY'),
          model: required(config.ASR_MODEL, 'ASR_MODEL'),
        })
  const recognition = config.ASR_FALLBACK_STREAM_URL
    ? new FailoverRecognitionAdapter(
        primaryRecognition,
        new StreamingRecognitionAdapter({
          url: config.ASR_FALLBACK_STREAM_URL,
          apiKey: required(config.ASR_FALLBACK_API_KEY, 'ASR_FALLBACK_API_KEY'),
          model: required(config.ASR_FALLBACK_MODEL, 'ASR_FALLBACK_MODEL'),
        }),
      )
    : primaryRecognition

  const primaryConversation = (() => {
    if (config.LLM_PROVIDER === 'mock') return new MockConversationAdapter()
    if (config.LLM_PROVIDER === 'gemini') {
      return new GeminiConversationAdapter({
        baseUrl: config.LLM_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/',
        apiKey: required(config.LLM_API_KEY, 'LLM_API_KEY'),
        model: config.LLM_MODEL ?? 'gemini-3.5-flash-lite',
      })
    }
    return new CompatibleConversationAdapter({
      baseUrl: required(config.LLM_BASE_URL, 'LLM_BASE_URL'),
      apiKey: required(config.LLM_API_KEY, 'LLM_API_KEY'),
      model: required(config.LLM_MODEL, 'LLM_MODEL'),
    })
  })()
  const conversation = config.LLM_FALLBACK_BASE_URL
    ? new FailoverConversationAdapter(
        primaryConversation,
        new CompatibleConversationAdapter({
          baseUrl: config.LLM_FALLBACK_BASE_URL,
          apiKey: required(config.LLM_FALLBACK_API_KEY, 'LLM_FALLBACK_API_KEY'),
          model: required(config.LLM_FALLBACK_MODEL, 'LLM_FALLBACK_MODEL'),
        }),
      )
    : primaryConversation

  const primarySpeech =
    config.TTS_PROVIDER === 'mock'
      ? new MockSpeechSynthesisAdapter()
      : new StreamingSpeechAdapter({
          url: required(config.TTS_URL, 'TTS_URL'),
          apiKey: required(config.TTS_API_KEY, 'TTS_API_KEY'),
          model: required(config.TTS_MODEL, 'TTS_MODEL'),
        })
  const speech = config.TTS_FALLBACK_URL
    ? new FailoverSpeechSynthesisAdapter(
        primarySpeech,
        new StreamingSpeechAdapter({
          url: config.TTS_FALLBACK_URL,
          apiKey: required(config.TTS_FALLBACK_API_KEY, 'TTS_FALLBACK_API_KEY'),
          model: required(config.TTS_FALLBACK_MODEL, 'TTS_FALLBACK_MODEL'),
        }),
      )
    : primarySpeech

  const primaryPronunciation = (() => {
    if (config.PRONUNCIATION_PROVIDER === 'mock') {
      return new MockPronunciationAssessmentAdapter()
    }
    if (config.PRONUNCIATION_PROVIDER === 'deepgram') {
      return new DeepgramRepeatAssessmentAdapter({
        url: required(config.PRONUNCIATION_URL, 'PRONUNCIATION_URL'),
        apiKey: required(config.PRONUNCIATION_API_KEY, 'PRONUNCIATION_API_KEY'),
        model: required(config.PRONUNCIATION_MODEL, 'PRONUNCIATION_MODEL'),
      })
    }
    return new AzurePronunciationAssessmentAdapter({
      apiKey: required(config.PRONUNCIATION_API_KEY, 'PRONUNCIATION_API_KEY'),
      region: required(config.PRONUNCIATION_REGION, 'PRONUNCIATION_REGION'),
    })
  })()
  const pronunciationFallback = (() => {
    if (config.PRONUNCIATION_PROVIDER === 'azure' && config.PRONUNCIATION_FALLBACK_REGION) {
      return new AzurePronunciationAssessmentAdapter({
        apiKey: required(config.PRONUNCIATION_FALLBACK_API_KEY, 'PRONUNCIATION_FALLBACK_API_KEY'),
        region: config.PRONUNCIATION_FALLBACK_REGION,
      })
    }
    if (config.PRONUNCIATION_PROVIDER === 'deepgram' && config.PRONUNCIATION_FALLBACK_URL) {
      return new DeepgramRepeatAssessmentAdapter({
        url: config.PRONUNCIATION_FALLBACK_URL,
        apiKey: required(config.PRONUNCIATION_FALLBACK_API_KEY, 'PRONUNCIATION_FALLBACK_API_KEY'),
        model: required(config.PRONUNCIATION_MODEL, 'PRONUNCIATION_MODEL'),
      })
    }
  })()
  const pronunciation = pronunciationFallback
    ? new FailoverPronunciationAssessmentAdapter(primaryPronunciation, pronunciationFallback)
    : primaryPronunciation

  return {
    eventStore:
      config.SESSION_STORE === 'redis'
        ? new RedisSessionEventStore(config.REDIS_URL)
        : new MemorySessionEventStore(),
    recognition,
    conversation,
    speech,
    pronunciation,
    feedback: new DurableFeedbackDispatcher(config),
    persistence: {
      markActive: markPracticeSessionActive,
      persistTurn: persistFinalTurn,
      complete: completePracticeSession,
      startPronunciation: startPronunciationAttempt,
      completePronunciation: completePronunciationAttempt,
      failPronunciation: failPronunciationAttempt,
    },
  }
}

function occurredNow() {
  return new Date().toISOString()
}

export function buildServer(
  config: RealtimeConfig,
  dependencies: ServerDependencies = defaultDependencies(config),
) {
  const server = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: config.LOG_LEVEL },
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: 'x-request-id',
  })

  server.register(websocket, {
    options: { maxPayload: 64 * 1024, perMessageDeflate: false },
  })

  server.get('/health', async (_request, reply) => {
    const response: HealthResponse = {
      status: 'ok',
      service: 'realtime',
      version: process.env.APP_VERSION ?? 'development',
    }
    return reply.header('Cache-Control', 'no-store').send(response)
  })

  server.get('/ready', async (_request, reply) => {
    const ready = await dependencies.eventStore.isReady()
    return reply
      .code(ready ? 200 : 503)
      .header('Cache-Control', 'no-store')
      .send({ ready })
  })

  server.register(async (routes) => {
    routes.get('/realtime', { websocket: true }, (socket) => {
      let sessionId: string | undefined
      let activeTurnId: string | undefined
      let recognitionTurn: RecognitionTurn | undefined
      let turnAbortController: AbortController | undefined
      let pronunciationAttempt:
        | {
            id: string
            turnId: string
            attemptNumber: number
            referenceText: string
            chunks: Uint8Array[]
            audioBytes: number
            controller: AbortController
          }
        | undefined
      let pronunciationAssessmentController: AbortController | undefined
      let processing = Promise.resolve()
      let history: Array<{ role: 'learner' | 'tutor'; text: string }> = []
      let conversationContext: { scenario: string; customTopic?: string } = {
        scenario: 'daily_conversation',
      }

      const authenticationTimer = setTimeout(
        () => socket.close(1008, 'Authentication timeout'),
        5_000,
      )

      const sendStoredEvent = async (
        event: UnsequencedServerEvent,
      ): Promise<RealtimeServerEvent | undefined> => {
        if (!sessionId) return
        const stored = await dependencies.eventStore.append(sessionId, event)
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(stored))
        return stored
      }

      const sendError = async (
        code: Extract<RealtimeServerEvent, { type: 'error' }>['code'],
        message: string,
        recoverable: boolean,
      ) =>
        sendStoredEvent({
          type: 'error',
          occurredAt: occurredNow(),
          code,
          message,
          recoverable,
        })

      const persistWithoutBlockingConversation = async (
        input: Parameters<PersistenceAdapter['persistTurn']>[0],
      ) => {
        try {
          await dependencies.persistence.persistTurn(input)
          return true
        } catch (error) {
          server.log.error(
            { error, sessionId: input.sessionId, turnId: input.id },
            'turn persistence failed',
          )
          return false
        }
      }

      const handleHello = async (
        message: Extract<RealtimeClientMessage, { type: 'client.hello' }>,
      ) => {
        if (sessionId) {
          await sendError('invalid_message', 'The connection is already authenticated.', false)
          return
        }

        const claims = await verifyRealtimeToken(message.token, config.REALTIME_TOKEN_SECRET)
        sessionId = claims.sessionId
        conversationContext = {
          scenario: claims.scenario,
          ...(claims.customTopic ? { customTopic: claims.customTopic } : {}),
        }
        clearTimeout(authenticationTimer)

        const allEvents = await dependencies.eventStore.replayAfter(sessionId, 0)
        history = []
        for (const event of allEvents) {
          if (event.type === 'transcript.final') {
            history.push({ role: 'learner', text: event.text })
          }
          if (event.type === 'tutor.text.final') {
            history.push({ role: 'tutor', text: event.text })
          }
        }
        for (const event of allEvents.filter((event) => event.sequence > message.resumeAfter)) {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event))
        }

        const ready = await sendStoredEvent({
          type: 'connection.ready',
          occurredAt: occurredNow(),
          sessionId,
          resumed: message.resumeAfter > 0,
        })
        if (ready) {
          void dependencies.persistence.markActive(sessionId, ready.sequence).catch((error) => {
            server.log.error({ error, sessionId }, 'session activation persistence failed')
          })
        }
      }

      const handleAudioStart = async (
        message: Extract<RealtimeClientMessage, { type: 'audio.start' }>,
      ) => {
        if (activeTurnId || pronunciationAttempt || pronunciationAssessmentController) {
          await sendError('not_ready', 'Finish the current turn before starting another.', true)
          return
        }
        activeTurnId = message.turnId
        turnAbortController = new AbortController()
        recognitionTurn = await dependencies.recognition.openTurn({
          signal: turnAbortController.signal,
          onPartial: async (text) => {
            await sendStoredEvent({
              type: 'transcript.partial',
              occurredAt: occurredNow(),
              turnId: message.turnId,
              text,
            })
          },
        })
      }

      const handlePronunciationStart = async (
        message: Extract<RealtimeClientMessage, { type: 'pronunciation.start' }>,
      ) => {
        if (
          !sessionId ||
          activeTurnId ||
          pronunciationAttempt ||
          pronunciationAssessmentController ||
          turnAbortController
        ) {
          await sendError(
            'not_ready',
            'Finish the current activity before trying the correction.',
            true,
          )
          return
        }

        let reservation
        try {
          reservation = await dependencies.persistence.startPronunciation({
            id: message.attemptId,
            turnId: message.turnId,
            sessionId,
          })
        } catch (error) {
          if (error instanceof PronunciationAttemptLimitError) {
            await sendError(
              'pronunciation_limit',
              'You have used all five attempts for this correction.',
              false,
            )
            return
          }
          if (error instanceof PronunciationTargetUnavailableError) {
            await sendError(
              'pronunciation_target_unavailable',
              'This correction is not ready for pronunciation practice.',
              true,
            )
            return
          }
          throw error
        }

        if (!reservation.isNew) {
          await sendError(
            'pronunciation_unavailable',
            'This pronunciation attempt has already been submitted.',
            true,
          )
          return
        }

        pronunciationAttempt = {
          id: message.attemptId,
          turnId: message.turnId,
          attemptNumber: reservation.attemptNumber,
          referenceText: reservation.referenceText,
          chunks: [],
          audioBytes: 0,
          controller: new AbortController(),
        }
        await sendStoredEvent({
          type: 'pronunciation.started',
          occurredAt: occurredNow(),
          attemptId: message.attemptId,
          turnId: message.turnId,
          attemptNumber: reservation.attemptNumber,
          referenceText: reservation.referenceText,
        })
      }

      const handlePronunciationStop = async (
        message: Extract<RealtimeClientMessage, { type: 'pronunciation.stop' }>,
      ) => {
        const attempt = pronunciationAttempt
        if (!attempt || attempt.id !== message.attemptId) {
          await sendError('turn_mismatch', 'The active pronunciation attempt did not match.', true)
          return
        }
        pronunciationAttempt = undefined
        pronunciationAssessmentController = attempt.controller

        const audio = new Uint8Array(attempt.audioBytes)
        let offset = 0
        for (const chunk of attempt.chunks) {
          audio.set(chunk, offset)
          offset += chunk.byteLength
        }

        try {
          const assessed = await dependencies.pronunciation.assess({
            referenceText: attempt.referenceText,
            locale: config.PRONUNCIATION_LOCALE,
            audio,
            signal: attempt.controller.signal,
          })
          await dependencies.persistence.completePronunciation(
            attempt.id,
            assessed.result,
            assessed.providerModel,
            attempt.audioBytes,
          )
          await sendStoredEvent({
            type: 'pronunciation.result',
            occurredAt: occurredNow(),
            attemptId: attempt.id,
            turnId: attempt.turnId,
            attemptNumber: attempt.attemptNumber,
            result: assessed.result,
          })
        } catch (error) {
          await dependencies.persistence.failPronunciation(
            attempt.id,
            'assessment_unavailable',
            attempt.audioBytes,
          )
          await sendError(
            'pronunciation_unavailable',
            'Pronunciation checking is temporarily unavailable. Please retry.',
            true,
          )
          server.log.warn(
            { error, sessionId, attemptId: attempt.id },
            'pronunciation assessment failed',
          )
        } finally {
          if (pronunciationAssessmentController === attempt.controller) {
            pronunciationAssessmentController = undefined
          }
        }
      }

      const handleAudioStop = async (
        message: Extract<RealtimeClientMessage, { type: 'audio.stop' }>,
      ) => {
        if (!sessionId || !recognitionTurn || activeTurnId !== message.turnId) {
          await sendError('turn_mismatch', 'The active speaking turn did not match.', true)
          return
        }

        const learnerTurnId = activeTurnId
        const currentRecognition = recognitionTurn
        recognitionTurn = undefined
        activeTurnId = undefined

        let recognitionResult
        try {
          recognitionResult = await currentRecognition.finish()
        } catch (error) {
          await currentRecognition.close()
          await sendError(
            'asr_unavailable',
            'Live transcription is temporarily unavailable. Please retry.',
            true,
          )
          server.log.warn({ error, sessionId }, 'recognition turn failed')
          return
        }

        const learnerText = recognitionResult.text.trim()
        if (!learnerText) {
          await sendError('invalid_message', 'No speech was detected. Please try again.', true)
          return
        }
        await sendStoredEvent({
          type: 'transcript.final',
          occurredAt: occurredNow(),
          turnId: learnerTurnId,
          text: learnerText,
        })
        history.push({ role: 'learner', text: learnerText })
        const learnerTurnPersisted = await persistWithoutBlockingConversation({
          id: learnerTurnId,
          sessionId,
          speaker: 'learner',
          transcript: learnerText,
          ...(recognitionResult.metadata ? { providerMetadata: recognitionResult.metadata } : {}),
          endedAt: new Date(),
        })
        if (learnerTurnPersisted) {
          void dependencies.feedback.enqueue(learnerTurnId).catch((error) => {
            server.log.error(
              { error, sessionId, turnId: learnerTurnId },
              'feedback dispatch failed',
            )
          })
        }

        const tutorTurnId = crypto.randomUUID()
        const generationController = new AbortController()
        turnAbortController = generationController
        let tutorText = ''
        try {
          for await (const delta of dependencies.conversation.reply(
            history,
            generationController.signal,
            conversationContext,
          )) {
            tutorText += delta
            await sendStoredEvent({
              type: 'tutor.text.delta',
              occurredAt: occurredNow(),
              turnId: tutorTurnId,
              text: delta,
            })
          }
        } catch (error) {
          if (!generationController.signal.aborted) {
            await sendError(
              'tutor_unavailable',
              'Mira could not reply just now. Please try again.',
              true,
            )
            server.log.warn({ error, sessionId }, 'conversation reply failed')
          }
          return
        }
        if (generationController.signal.aborted || !tutorText.trim()) return

        await sendStoredEvent({
          type: 'tutor.text.final',
          occurredAt: occurredNow(),
          turnId: tutorTurnId,
          text: tutorText,
        })
        history.push({ role: 'tutor', text: tutorText })
        await persistWithoutBlockingConversation({
          id: tutorTurnId,
          sessionId,
          speaker: 'tutor',
          transcript: tutorText,
          endedAt: new Date(),
        })

        try {
          await sendStoredEvent({
            type: 'tutor.audio.start',
            occurredAt: occurredNow(),
            turnId: tutorTurnId,
            format: {
              encoding: 'linear16',
              sampleRate: dependencies.speech.sampleRate,
              channels: 1,
            },
          })
          for await (const audio of dependencies.speech.synthesize(
            tutorText,
            generationController.signal,
          )) {
            if (audio.byteLength > 0 && socket.readyState === WebSocket.OPEN) {
              socket.send(audio, { binary: true })
            }
          }
          if (!generationController.signal.aborted) {
            await sendStoredEvent({
              type: 'tutor.audio.end',
              occurredAt: occurredNow(),
              turnId: tutorTurnId,
            })
          }
        } catch (error) {
          await sendError(
            'tts_unavailable',
            'The voice reply is unavailable; you can still read Mira’s response.',
            true,
          )
          server.log.warn({ error, sessionId }, 'speech synthesis failed')
        }

        if (!generationController.signal.aborted) {
          await sendStoredEvent({
            type: 'turn.completed',
            occurredAt: occurredNow(),
            userTurnId: learnerTurnId,
            tutorTurnId,
          })
        }
        if (turnAbortController === generationController) turnAbortController = undefined
      }

      const handleMessage = async (message: RealtimeClientMessage) => {
        if (message.type === 'client.hello') return handleHello(message)
        if (!sessionId) {
          socket.close(1008, 'Authenticate before sending session messages')
          return
        }

        switch (message.type) {
          case 'audio.start':
            return handleAudioStart(message)
          case 'audio.stop':
            void handleAudioStop(message).catch(async (error) => {
              server.log.error({ error, sessionId }, 'turn processing failed')
              await sendError('internal_error', 'The turn hit an unexpected error.', true)
            })
            return
          case 'pronunciation.start':
            return handlePronunciationStart(message)
          case 'pronunciation.stop':
            void handlePronunciationStop(message).catch(async (error) => {
              server.log.error({ error, sessionId }, 'pronunciation processing failed')
              await sendError(
                'internal_error',
                'The pronunciation check hit an unexpected error.',
                true,
              )
            })
            return
          case 'tutor.interrupt':
            turnAbortController?.abort(new Error('Tutor response interrupted'))
            return
          case 'session.end': {
            turnAbortController?.abort(new Error('Session ended'))
            pronunciationAssessmentController?.abort(new Error('Session ended'))
            if (pronunciationAttempt) {
              const attempt = pronunciationAttempt
              pronunciationAttempt = undefined
              attempt.controller.abort(new Error('Session ended'))
              await dependencies.persistence.failPronunciation(
                attempt.id,
                'session_ended',
                attempt.audioBytes,
              )
            }
            await recognitionTurn?.close()
            const ended = await sendStoredEvent({
              type: 'session.ended',
              occurredAt: occurredNow(),
            })
            if (ended) await dependencies.persistence.complete(sessionId, ended.sequence)
            void dependencies.feedback.enqueueSession(sessionId).catch((error) => {
              server.log.error({ error, sessionId }, 'session feedback dispatch failed')
            })
            socket.close(1000, 'Session ended')
            return
          }
          case 'ping':
            await sendStoredEvent({
              type: 'pong',
              occurredAt: occurredNow(),
              sentAt: message.sentAt,
            })
        }
      }

      socket.on('message', (data, isBinary) => {
        processing = processing
          .then(async () => {
            if (isBinary) {
              if (!sessionId) {
                await sendError('not_ready', 'Start a speaking turn before sending audio.', true)
                return
              }
              const audio = new Uint8Array(data as Buffer)
              if (pronunciationAttempt) {
                const maximumBytes = config.PRONUNCIATION_MAX_AUDIO_SECONDS * 16_000 * 2
                if (pronunciationAttempt.audioBytes + audio.byteLength > maximumBytes) {
                  const attempt = pronunciationAttempt
                  pronunciationAttempt = undefined
                  attempt.controller.abort(new Error('Pronunciation audio limit exceeded'))
                  await dependencies.persistence.failPronunciation(
                    attempt.id,
                    'audio_limit',
                    attempt.audioBytes,
                  )
                  await sendError(
                    'pronunciation_limit',
                    `Pronunciation recordings can be up to ${config.PRONUNCIATION_MAX_AUDIO_SECONDS} seconds.`,
                    true,
                  )
                  return
                }
                pronunciationAttempt.chunks.push(audio.slice())
                pronunciationAttempt.audioBytes += audio.byteLength
                return
              }
              if (!recognitionTurn) {
                await sendError('not_ready', 'Start a speaking turn before sending audio.', true)
                return
              }
              await recognitionTurn.write(audio)
              return
            }

            let rawMessage: unknown
            try {
              rawMessage = JSON.parse(data.toString())
            } catch {
              if (sessionId) {
                await sendError('invalid_message', 'The message was not valid JSON.', true)
              } else {
                socket.close(1008, 'Invalid authentication message')
              }
              return
            }
            const parsed = realtimeClientMessageSchema.safeParse(rawMessage)
            if (!parsed.success) {
              if (sessionId) {
                await sendError('invalid_message', 'The message did not match the protocol.', true)
              } else {
                socket.close(1008, 'Invalid authentication message')
              }
              return
            }
            await handleMessage(parsed.data)
          })
          .catch(async (error) => {
            server.log.error({ error, sessionId }, 'realtime message processing failed')
            if (sessionId) {
              await sendError('internal_error', 'The session hit an unexpected error.', true)
            } else {
              socket.close(1011, 'Unable to start session')
            }
          })
      })

      socket.once('close', () => {
        clearTimeout(authenticationTimer)
        turnAbortController?.abort(new Error('Connection closed'))
        pronunciationAssessmentController?.abort(new Error('Connection closed'))
        void recognitionTurn?.close()
        if (pronunciationAttempt) {
          const attempt = pronunciationAttempt
          pronunciationAttempt = undefined
          attempt.controller.abort(new Error('Connection closed'))
          void dependencies.persistence.failPronunciation(
            attempt.id,
            'connection_closed',
            attempt.audioBytes,
          )
        }
      })
    })
  })

  server.addHook('onClose', async () => dependencies.eventStore.close())

  return server
}
