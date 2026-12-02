'use client'

import {
  practiceSessionResponseSchema,
  type PronunciationResult,
  realtimeServerEventSchema,
  sessionFeedbackResponseSchema,
  type RealtimeServerEvent,
  type ScenarioKind,
  type SessionFeedbackPayload,
  type SessionFeedbackResponse,
  type TurnFeedbackPayload,
  type TurnFeedbackResponse,
  turnFeedbackResponseSchema,
} from '@avela/contracts'
import {
  ArrowLeft,
  CheckCircle2,
  CircleStop,
  Headphones,
  LoaderCircle,
  Mic,
  PhoneOff,
  RotateCcw,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

type RoomState =
  'setup' | 'connecting' | 'ready' | 'listening' | 'thinking' | 'speaking' | 'ended' | 'error'

interface TranscriptItem {
  id: string
  speaker: 'learner' | 'tutor'
  text: string
}

interface PronunciationUiState {
  status: 'recording' | 'checking' | 'ready' | 'failed'
  attemptId: string
  attemptNumber?: number
  result?: PronunciationResult
}

class DailyPracticeLimitError extends Error {}

const scenarios: ScenarioKind[] = [
  'job_interview',
  'work_meeting',
  'daily_conversation',
  'exam_speaking',
  'custom',
]

function FeedbackCard({
  feedback,
  pronunciation,
  canPractice,
  onStart,
  onStop,
}: {
  feedback: TurnFeedbackPayload
  pronunciation?: PronunciationUiState
  canPractice: boolean
  onStart: () => void
  onStop: () => void
}) {
  const t = useTranslations('practice.feedback')
  const isPronunciationAssessment = pronunciation?.result?.assessmentMethod === 'pronunciation'
  const scores = [
    ['fluency', feedback.scores.fluency],
    ['grammar', feedback.scores.grammar],
    ['vocabulary', feedback.scores.vocabulary],
    [
      'pronunciation',
      isPronunciationAssessment
        ? (pronunciation.result?.overallScore ?? feedback.scores.pronunciation)
        : feedback.scores.pronunciation,
    ],
  ] as const

  return (
    <aside className="mt-3 rounded-2xl border border-[var(--accent-strong)]/50 bg-[var(--accent)]/10 p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {scores.map(([name, score]) => (
          <div key={name} className="rounded-xl bg-white px-3 py-2 text-center">
            <span className="block text-[0.68rem] font-bold tracking-wider text-[var(--ink-soft)] uppercase">
              {t(name)}
            </span>
            <span className="mt-1 block text-lg font-semibold">
              {score === null ? t('notMeasured') : `${score}/9`}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-white p-3">
          <span className="text-xs font-bold text-[var(--ink-soft)]">{t('youSaid')}</span>
          <p className="mt-1 text-sm leading-6">
            {feedback.originalMarkup.map((segment, index) =>
              segment.kind === 'error' ? (
                <del key={index} className="rounded bg-red-100 px-0.5 text-red-800 decoration-2">
                  {segment.text}
                </del>
              ) : (
                <span key={index}>{segment.text}</span>
              ),
            )}
          </p>
        </div>
        <div className="rounded-xl bg-white p-3">
          <span className="text-xs font-bold text-[var(--ink-soft)]">{t('better')}</span>
          <p className="mt-1 text-sm leading-6">
            {feedback.correctedMarkup.map((segment, index) =>
              segment.kind === 'change' ? (
                <mark key={index} className="rounded bg-[var(--accent)] px-0.5 text-[var(--ink)]">
                  {segment.text}
                </mark>
              ) : (
                <span key={index}>{segment.text}</span>
              ),
            )}
          </p>
        </div>
      </div>
      {feedback.explanations.length > 0 && (
        <ul className="mt-4 space-y-2">
          {feedback.explanations.map((explanation, index) => (
            <li key={`${explanation.category}-${index}`} className="text-sm leading-6">
              <span className="mr-2 rounded-full bg-white px-2 py-1 text-[0.68rem] font-bold tracking-wide uppercase">
                {t(`categories.${explanation.category}`)}
              </span>
              {explanation.explanation}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm font-medium text-[var(--focus)]">{feedback.encouragement}</p>
      <div className="mt-4 border-t border-[var(--accent-strong)]/30 pt-4">
        <p className="text-sm font-semibold">{t('sayAgainTitle')}</p>
        <p className="mt-1 text-sm leading-6 text-[var(--ink-soft)]">{t('sayAgainBody')}</p>
        {pronunciation?.status === 'ready' && pronunciation.result && (
          <div className="mt-3 rounded-xl bg-white p-3">
            {pronunciation.result.assessmentMethod === 'transcript_match' && (
              <div className="mb-3">
                <p className="text-sm font-semibold">{t('repeatAccuracy')}</p>
                <p className="mt-1 text-xs leading-5 text-[var(--ink-soft)]">
                  {t('repeatAccuracyBody')}
                </p>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="size-4 text-emerald-600" />
                {t('attemptResult', { number: pronunciation.attemptNumber ?? 1 })}
              </span>
              <span className="text-lg font-bold">{pronunciation.result.overallScore}/9</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2" aria-label={t('wordScores')}>
              {pronunciation.result.words.map((word, index) => (
                <span
                  key={`${word.word}-${index}`}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    word.status === 'correct'
                      ? 'bg-emerald-100 text-emerald-800'
                      : word.status === 'omitted'
                        ? 'bg-red-100 text-red-800'
                        : word.status === 'extra'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-orange-100 text-orange-900'
                  }`}
                  title={t(
                    word.status === 'correct'
                      ? 'heardClearly'
                      : word.status === 'omitted'
                        ? 'missingWord'
                        : word.status === 'extra'
                          ? 'extraWord'
                          : 'tryAgainWord',
                  )}
                >
                  {word.word}
                </span>
              ))}
            </div>
          </div>
        )}
        {pronunciation?.status === 'failed' && (
          <p role="alert" className="mt-3 text-sm text-red-800">
            {t('assessmentFailed')}
          </p>
        )}
        {pronunciation?.status === 'recording' ? (
          <Button
            type="button"
            onClick={onStop}
            className="mt-3 bg-[var(--coral)] text-white hover:bg-[var(--coral)]/90"
          >
            <CircleStop /> {t('finishRetry')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={onStart}
            disabled={!canPractice || pronunciation?.status === 'checking'}
            className="mt-3"
          >
            {pronunciation?.status === 'checking' ? (
              <LoaderCircle className="animate-spin" />
            ) : pronunciation?.status === 'ready' || pronunciation?.status === 'failed' ? (
              <RotateCcw />
            ) : (
              <Mic />
            )}
            {pronunciation?.status === 'checking'
              ? t('checking')
              : pronunciation?.status === 'ready' || pronunciation?.status === 'failed'
                ? t('tryAgainPronunciation')
                : t('sayAgain')}
          </Button>
        )}
      </div>
    </aside>
  )
}

function SessionSummaryCard({ feedback }: { feedback: SessionFeedbackPayload }) {
  const t = useTranslations('practice.summary')
  return (
    <aside className="mt-5 rounded-[2rem] border bg-[var(--ink)] p-6 text-white sm:p-8">
      <p className="section-label text-[var(--accent)]">{t('eyebrow')}</p>
      <h2 className="mt-3 text-2xl font-semibold">
        {t('title', { count: feedback.turnsReviewed })}
      </h2>
      <p className="mt-3 leading-7 text-white/75">{feedback.summary}</p>
      <div className="mt-5 grid grid-cols-3 gap-2">
        {(['fluency', 'grammar', 'vocabulary'] as const).map((score) => (
          <div key={score} className="rounded-xl bg-white/10 p-3 text-center">
            <span className="block text-[0.68rem] font-bold tracking-wider uppercase opacity-70">
              {t(score)}
            </span>
            <span className="mt-1 block text-xl font-semibold">{feedback.scores[score]}/9</span>
          </div>
        ))}
      </div>
      {feedback.focusAreas.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">{t('focusNext')}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {feedback.focusAreas.map((area) => (
              <span key={area.category} className="rounded-full bg-white/10 px-3 py-1 text-xs">
                {t(`categories.${area.category}`)} · {area.occurrences}
              </span>
            ))}
          </div>
        </div>
      )}
    </aside>
  )
}

class PcmPlayer {
  private context?: AudioContext
  private nextStartTime = 0
  private queue = Promise.resolve()
  private readonly sources = new Set<AudioBufferSourceNode>()

  async unlock() {
    this.context ??= new AudioContext()
    await this.context.resume()
  }

  enqueue(bytes: ArrayBuffer, sampleRate: number) {
    this.queue = this.queue.then(async () => {
      this.context ??= new AudioContext()
      await this.context.resume()
      const alignedLength = bytes.byteLength - (bytes.byteLength % 2)
      if (alignedLength === 0) return
      const samples = new Int16Array(bytes.slice(0, alignedLength))
      const audioBuffer = this.context.createBuffer(1, samples.length, sampleRate)
      const channel = audioBuffer.getChannelData(0)
      for (let index = 0; index < samples.length; index += 1) {
        channel[index] = (samples[index] ?? 0) / 0x8000
      }
      const source = this.context.createBufferSource()
      this.sources.add(source)
      source.onended = () => this.sources.delete(source)
      source.buffer = audioBuffer
      source.connect(this.context.destination)
      const startAt = Math.max(this.context.currentTime + 0.02, this.nextStartTime)
      source.start(startAt)
      this.nextStartTime = startAt + audioBuffer.duration
    })
  }

  interrupt() {
    for (const source of this.sources) {
      try {
        source.stop()
      } catch {
        // The source may already have ended between scheduling and interruption.
      }
    }
    this.sources.clear()
    this.nextStartTime = this.context?.currentTime ?? 0
  }

  close() {
    this.interrupt()
    void this.context?.close()
    this.context = undefined
  }
}

async function createMicrophoneCapture(
  context: AudioContext,
  stream: MediaStream,
  onAudio: (audio: ArrayBuffer) => void,
) {
  await context.audioWorklet.addModule('/pcm-capture-worklet.js')
  const source = context.createMediaStreamSource(stream)
  const worklet = new AudioWorkletNode(context, 'pcm-capture')
  const silentOutput = context.createGain()
  silentOutput.gain.value = 0
  worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => onAudio(event.data)
  source.connect(worklet).connect(silentOutput).connect(context.destination)
  await context.resume()
  return {
    close: async () => {
      worklet.port.onmessage = null
      source.disconnect()
      worklet.disconnect()
      await context.close()
    },
  }
}

export function PracticeRoom() {
  const t = useTranslations('practice')
  const locale = useLocale() as 'en' | 'es' | 'id'
  const [scenario, setScenario] = useState<ScenarioKind>('job_interview')
  const [customTopic, setCustomTopic] = useState('')
  const [roomState, setRoomState] = useState<RoomState>('setup')
  const [transcript, setTranscript] = useState<TranscriptItem[]>([])
  const [partialTranscript, setPartialTranscript] = useState('')
  const [tutorDraft, setTutorDraft] = useState('')
  const [notice, setNotice] = useState<string>()
  const [dailyLimitReached, setDailyLimitReached] = useState(false)
  const [turnFeedback, setTurnFeedback] = useState<Record<string, TurnFeedbackResponse>>({})
  const [pronunciation, setPronunciation] = useState<Record<string, PronunciationUiState>>({})
  const [activePronunciationTurnId, setActivePronunciationTurnId] = useState<string>()
  const [sessionFeedback, setSessionFeedback] = useState<SessionFeedbackResponse>()

  const socketRef = useRef<WebSocket | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const captureRef = useRef<{ close: () => Promise<void> } | null>(null)
  const playerRef = useRef(new PcmPlayer())
  const recordingRef = useRef(false)
  const turnIdRef = useRef<string | null>(null)
  const activePronunciationRef = useRef<{ turnId: string; attemptId: string } | null>(null)
  const lastSequenceRef = useRef(0)
  const idempotencyKeyRef = useRef<string | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const reconnectAttemptsRef = useRef(0)
  const intentionalCloseRef = useRef(false)
  const audioSampleRateRef = useRef(24_000)
  const scenarioRef = useRef(scenario)
  const customTopicRef = useRef(customTopic)
  const reconnectRef = useRef<() => void>(() => {})

  useEffect(() => {
    scenarioRef.current = scenario
    customTopicRef.current = customTopic
  }, [scenario, customTopic])

  const pollFeedback = useCallback(async (turnId: string) => {
    setTurnFeedback((current) => ({ ...current, [turnId]: { status: 'queued', turnId } }))
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        const response = await fetch(`/api/feedback/turn/${turnId}`, { cache: 'no-store' })
        if (response.ok) {
          const feedback = turnFeedbackResponseSchema.parse(await response.json())
          setTurnFeedback((current) => ({ ...current, [turnId]: feedback }))
          if (
            feedback.status === 'ready' ||
            (feedback.status === 'failed' && !feedback.retryable)
          ) {
            return
          }
        }
      } catch {
        // The durable job can finish after a transient browser or network failure.
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1_500))
    }
    setTurnFeedback((current) => ({
      ...current,
      [turnId]: { status: 'failed', turnId, retryable: true },
    }))
  }, [])

  const pollSessionFeedback = useCallback(async (sessionId: string) => {
    setSessionFeedback({ status: 'queued', sessionId })
    for (let attempt = 0; attempt < 24; attempt += 1) {
      try {
        const response = await fetch(`/api/feedback/session/${sessionId}`, { cache: 'no-store' })
        if (response.ok) {
          const feedback = sessionFeedbackResponseSchema.parse(await response.json())
          setSessionFeedback(feedback)
          if (
            feedback.status === 'ready' ||
            (feedback.status === 'failed' && !feedback.retryable)
          ) {
            return
          }
        }
      } catch {
        // The summary remains durable while the browser retries its status request.
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1_500))
    }
    setSessionFeedback({ status: 'failed', sessionId, retryable: true })
  }, [])

  const requestSession = useCallback(async () => {
    idempotencyKeyRef.current ??= crypto.randomUUID()
    const response = await fetch('/api/realtime/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKeyRef.current,
      },
      body: JSON.stringify({
        scenario: scenarioRef.current,
        ...(scenarioRef.current === 'custom' ? { customTopic: customTopicRef.current } : {}),
        locale,
      }),
    })
    if (response.status === 429) throw new DailyPracticeLimitError()
    if (!response.ok) throw new Error('Unable to create realtime session')
    return practiceSessionResponseSchema.parse(await response.json())
  }, [locale])

  const handleServerEvent = useCallback(
    (event: RealtimeServerEvent) => {
      lastSequenceRef.current = Math.max(lastSequenceRef.current, event.sequence)
      switch (event.type) {
        case 'connection.ready':
          reconnectAttemptsRef.current = 0
          setNotice(undefined)
          setRoomState('ready')
          return
        case 'transcript.partial':
          setPartialTranscript(event.text)
          return
        case 'transcript.final':
          setPartialTranscript('')
          setTranscript((items) => [
            ...items.filter((item) => item.id !== event.turnId),
            { id: event.turnId, speaker: 'learner', text: event.text },
          ])
          return
        case 'tutor.text.delta':
          setTutorDraft((text) => text + event.text)
          return
        case 'tutor.text.final':
          setTutorDraft('')
          setTranscript((items) => [
            ...items.filter((item) => item.id !== event.turnId),
            { id: event.turnId, speaker: 'tutor', text: event.text },
          ])
          return
        case 'tutor.audio.start':
          audioSampleRateRef.current = event.format.sampleRate
          setRoomState('speaking')
          return
        case 'turn.completed':
          setRoomState('ready')
          void pollFeedback(event.userTurnId)
          return
        case 'pronunciation.started':
          setPronunciation((current) => ({
            ...current,
            [event.turnId]: {
              ...(current[event.turnId] ?? {
                status: 'recording',
                attemptId: event.attemptId,
              }),
              attemptId: event.attemptId,
              attemptNumber: event.attemptNumber,
            },
          }))
          return
        case 'pronunciation.result':
          recordingRef.current = false
          activePronunciationRef.current = null
          setActivePronunciationTurnId(undefined)
          setPronunciation((current) => ({
            ...current,
            [event.turnId]: {
              status: 'ready',
              attemptId: event.attemptId,
              attemptNumber: event.attemptNumber,
              result: event.result,
            },
          }))
          return
        case 'session.ended':
          setRoomState('ended')
          if (sessionIdRef.current) void pollSessionFeedback(sessionIdRef.current)
          return
        case 'error':
          setNotice(t('temporaryIssue'))
          if (activePronunciationRef.current) {
            const active = activePronunciationRef.current
            recordingRef.current = false
            activePronunciationRef.current = null
            setActivePronunciationTurnId(undefined)
            setPronunciation((current) => ({
              ...current,
              [active.turnId]: {
                status: 'failed',
                attemptId: active.attemptId,
                attemptNumber: current[active.turnId]?.attemptNumber,
              },
            }))
            return
          }
          if (!event.recoverable) setRoomState('error')
          else if (roomState !== 'speaking') setRoomState('ready')
          return
      }
    },
    [pollFeedback, pollSessionFeedback, roomState, t],
  )

  const connect = useCallback(
    async (isReconnect = false) => {
      const session = await requestSession()
      sessionIdRef.current = session.sessionId
      await new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(session.websocketUrl)
        socket.binaryType = 'arraybuffer'
        socketRef.current = socket
        socket.onopen = () => {
          socket.send(
            JSON.stringify({
              type: 'client.hello',
              protocolVersion: 1,
              token: session.token,
              resumeAfter: lastSequenceRef.current,
            }),
          )
          resolve()
        }
        socket.onmessage = (message) => {
          if (message.data instanceof ArrayBuffer) {
            playerRef.current.enqueue(message.data, audioSampleRateRef.current)
            return
          }
          const parsed = realtimeServerEventSchema.safeParse(JSON.parse(String(message.data)))
          if (parsed.success) handleServerEvent(parsed.data)
        }
        socket.onerror = () => reject(new Error('Realtime connection failed'))
        socket.onclose = (event) => {
          if (activePronunciationRef.current) {
            const active = activePronunciationRef.current
            recordingRef.current = false
            activePronunciationRef.current = null
            setActivePronunciationTurnId(undefined)
            setPronunciation((current) => ({
              ...current,
              [active.turnId]: {
                status: 'failed',
                attemptId: active.attemptId,
                attemptNumber: current[active.turnId]?.attemptNumber,
              },
            }))
          }
          if (intentionalCloseRef.current || event.code === 1000) return
          if (reconnectAttemptsRef.current >= 4) {
            setNotice(t('reconnectFailed'))
            setRoomState('error')
            return
          }
          reconnectAttemptsRef.current += 1
          setNotice(t('reconnecting'))
          window.setTimeout(
            () => reconnectRef.current(),
            Math.min(4_000, 500 * 2 ** reconnectAttemptsRef.current),
          )
        }
      })
      if (!isReconnect) setRoomState('ready')
    },
    [handleServerEvent, requestSession, t],
  )

  useEffect(() => {
    reconnectRef.current = () => void connect(true).catch(() => setRoomState('error'))
  }, [connect])

  const stopResources = useCallback(async () => {
    recordingRef.current = false
    activePronunciationRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    await captureRef.current?.close()
    captureRef.current = null
    playerRef.current.close()
  }, [])

  useEffect(
    () => () => {
      intentionalCloseRef.current = true
      socketRef.current?.close()
      void stopResources()
    },
    [stopResources],
  )

  const startSession = async () => {
    if (scenario === 'custom' && customTopic.trim().length < 3) {
      setNotice(t('customTopicRequired'))
      return
    }
    setNotice(undefined)
    setDailyLimitReached(false)
    setRoomState('connecting')
    intentionalCloseRef.current = false
    let captureContext: AudioContext | undefined
    try {
      captureContext = new AudioContext()
      await playerRef.current.unlock()
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      })
      streamRef.current = stream
      captureRef.current = await createMicrophoneCapture(captureContext, stream, (audio) => {
        if (recordingRef.current && socketRef.current?.readyState === WebSocket.OPEN) {
          socketRef.current.send(audio)
        }
      })
      await connect()
    } catch (error) {
      await captureContext?.close()
      await stopResources()
      if (error instanceof DailyPracticeLimitError) {
        setDailyLimitReached(true)
        setNotice(t('dailyLimitReached'))
      } else {
        setNotice(t('microphoneError'))
      }
      setRoomState('error')
    }
  }

  const startTalking = () => {
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    if (roomState === 'speaking') {
      socket.send(JSON.stringify({ type: 'tutor.interrupt' }))
      playerRef.current.interrupt()
    }
    const turnId = crypto.randomUUID()
    turnIdRef.current = turnId
    setPartialTranscript('')
    socket.send(
      JSON.stringify({
        type: 'audio.start',
        turnId,
        format: { encoding: 'linear16', sampleRate: 16_000, channels: 1 },
      }),
    )
    recordingRef.current = true
    setRoomState('listening')
  }

  const stopTalking = () => {
    const turnId = turnIdRef.current
    recordingRef.current = false
    if (!turnId || socketRef.current?.readyState !== WebSocket.OPEN) return
    socketRef.current.send(JSON.stringify({ type: 'audio.stop', turnId }))
    turnIdRef.current = null
    setRoomState('thinking')
  }

  const startPronunciation = (turnId: string) => {
    const socket = socketRef.current
    if (
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      roomState !== 'ready' ||
      activePronunciationRef.current
    ) {
      return
    }
    const attemptId = crypto.randomUUID()
    activePronunciationRef.current = { turnId, attemptId }
    setActivePronunciationTurnId(turnId)
    setNotice(undefined)
    setPronunciation((current) => ({
      ...current,
      [turnId]: { status: 'recording', attemptId },
    }))
    socket.send(
      JSON.stringify({
        type: 'pronunciation.start',
        attemptId,
        turnId,
        format: { encoding: 'linear16', sampleRate: 16_000, channels: 1 },
      }),
    )
    recordingRef.current = true
  }

  const stopPronunciation = (turnId: string) => {
    const active = activePronunciationRef.current
    recordingRef.current = false
    if (!active || active.turnId !== turnId || socketRef.current?.readyState !== WebSocket.OPEN) {
      return
    }
    socketRef.current.send(
      JSON.stringify({ type: 'pronunciation.stop', attemptId: active.attemptId }),
    )
    setPronunciation((current) => ({
      ...current,
      [turnId]: {
        ...(current[turnId] ?? { attemptId: active.attemptId }),
        status: 'checking',
      },
    }))
  }

  const endSession = async () => {
    intentionalCloseRef.current = true
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'session.end' }))
    }
    await stopResources()
    setRoomState('ended')
    if (sessionIdRef.current) void pollSessionFeedback(sessionIdRef.current)
  }

  if (roomState === 'setup' || roomState === 'connecting' || roomState === 'error') {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink-soft)]"
        >
          <ArrowLeft className="size-4" /> {t('back')}
        </Link>
        <section className="mt-10 rounded-[2rem] border bg-white p-6 shadow-sm sm:p-10">
          <p className="section-label text-[var(--coral)]">{t('eyebrow')}</p>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.04em] sm:text-5xl">
            {t('title')}
          </h1>
          <p className="mt-4 max-w-2xl leading-7 text-[var(--ink-soft)]">{t('consent')}</p>
          <fieldset
            className="mt-8 grid gap-3 sm:grid-cols-2"
            disabled={roomState === 'connecting' || dailyLimitReached}
          >
            <legend className="mb-3 text-sm font-semibold">{t('chooseScenario')}</legend>
            {scenarios.map((item) => (
              <label
                key={item}
                className={`cursor-pointer rounded-2xl border p-4 transition ${scenario === item ? 'border-[var(--focus)] bg-[var(--accent)]/20' : 'hover:bg-[var(--surface)]'}`}
              >
                <input
                  type="radio"
                  name="scenario"
                  value={item}
                  checked={scenario === item}
                  onChange={() => setScenario(item)}
                  className="sr-only"
                />
                <span className="font-semibold">{t(`scenarios.${item}`)}</span>
              </label>
            ))}
          </fieldset>
          {scenario === 'custom' && (
            <label className="mt-5 block text-sm font-semibold">
              {t('customTopic')}
              <input
                value={customTopic}
                onChange={(event) => setCustomTopic(event.target.value)}
                maxLength={160}
                className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-normal outline-none focus:ring-2 focus:ring-[var(--focus)]"
                placeholder={t('customPlaceholder')}
              />
            </label>
          )}
          {notice && (
            <p role="alert" className="mt-5 text-sm font-medium text-[var(--coral)]">
              {notice}
            </p>
          )}
          <Button
            className="mt-7 min-h-12 w-full sm:w-auto"
            onClick={() => void startSession()}
            disabled={roomState === 'connecting'}
          >
            {roomState === 'connecting' ? <LoaderCircle className="animate-spin" /> : <Mic />}
            {roomState === 'connecting'
              ? t('connecting')
              : roomState === 'error'
                ? dailyLimitReached
                  ? t('dailyLimitButton')
                  : t('tryAgain')
                : t('allowMicrophone')}
          </Button>
        </section>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-5 sm:px-8 sm:py-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="section-label text-[var(--coral)]">{t('live')}</p>
          <h1 className="mt-1 text-xl font-semibold">{t(`scenarios.${scenario}`)}</h1>
        </div>
        {roomState !== 'ended' && (
          <Button variant="outline" onClick={() => void endSession()}>
            <PhoneOff /> {t('end')}
          </Button>
        )}
      </header>

      <section
        aria-live="polite"
        aria-label={t('transcript')}
        className="mt-6 min-h-[45vh] flex-1 space-y-4 overflow-y-auto rounded-[2rem] border bg-white p-5 sm:p-8"
      >
        {transcript.length === 0 && !partialTranscript && (
          <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
            <Headphones className="size-8 text-[var(--focus)]" />
            <h2 className="mt-5 text-xl font-semibold">{t('readyTitle')}</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">{t('readyBody')}</p>
          </div>
        )}
        {transcript.map((item) => {
          const feedback = turnFeedback[item.id]
          return (
            <div key={item.id}>
              <div
                className={`flex ${item.speaker === 'learner' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[70%] ${item.speaker === 'learner' ? 'bg-[var(--ink)] text-white' : 'bg-[var(--surface)]'}`}
                >
                  <span className="mb-1 block text-[0.68rem] font-bold tracking-wider uppercase opacity-60">
                    {item.speaker === 'learner' ? t('you') : 'Mira'}
                  </span>
                  {item.text}
                </div>
              </div>
              {item.speaker === 'learner' && feedback?.status === 'ready' && (
                <FeedbackCard
                  feedback={feedback.feedback}
                  pronunciation={pronunciation[item.id]}
                  canPractice={roomState === 'ready' && !activePronunciationTurnId}
                  onStart={() => startPronunciation(item.id)}
                  onStop={() => stopPronunciation(item.id)}
                />
              )}
              {item.speaker === 'learner' &&
                (feedback?.status === 'queued' || feedback?.status === 'processing') && (
                  <div className="mt-3 rounded-2xl border bg-[var(--surface)] p-4 text-sm text-[var(--ink-soft)]">
                    <LoaderCircle className="mr-2 inline size-4 animate-spin" />
                    {t('feedback.preparing')}
                  </div>
                )}
              {item.speaker === 'learner' && feedback?.status === 'failed' && (
                <div className="mt-3 rounded-2xl border border-[var(--coral)]/40 bg-red-50 p-4 text-sm text-red-800">
                  {t('feedback.delayed')}
                </div>
              )}
            </div>
          )
        })}
        {partialTranscript && (
          <div className="flex justify-end">
            <div className="max-w-[88%] rounded-2xl bg-[var(--ink)]/70 px-4 py-3 text-sm text-white sm:max-w-[70%]">
              {partialTranscript}
            </div>
          </div>
        )}
        {tutorDraft && (
          <div className="flex justify-start">
            <div className="max-w-[88%] rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm sm:max-w-[70%]">
              {tutorDraft}
              <span className="ml-1 animate-pulse">▍</span>
            </div>
          </div>
        )}
      </section>

      {sessionFeedback?.status === 'ready' && (
        <SessionSummaryCard feedback={sessionFeedback.feedback} />
      )}
      {roomState === 'ended' &&
        (sessionFeedback?.status === 'queued' || sessionFeedback?.status === 'processing') && (
          <div className="mt-5 rounded-2xl border bg-white p-5 text-center text-sm text-[var(--ink-soft)]">
            <LoaderCircle className="mr-2 inline size-4 animate-spin" />
            {t('summary.preparing')}
          </div>
        )}

      {notice && (
        <p role="status" className="mt-3 text-center text-sm text-[var(--coral)]">
          {notice}
        </p>
      )}
      <div className="sticky bottom-0 mt-4 flex flex-col items-center rounded-[2rem] border bg-[var(--background)]/95 p-4 backdrop-blur sm:flex-row sm:justify-between">
        <p className="mb-3 text-sm font-medium text-[var(--ink-soft)] sm:mb-0">
          {roomState === 'listening'
            ? t('listening')
            : activePronunciationTurnId
              ? t('feedback.retryInProgress')
              : roomState === 'thinking'
                ? t('thinking')
                : roomState === 'speaking'
                  ? t('speaking')
                  : roomState === 'ended'
                    ? t('ended')
                    : t('tapToSpeak')}
        </p>
        {roomState === 'ended' ? (
          <Button asChild>
            <Link href="/dashboard">
              <ArrowLeft /> {t('backToDashboard')}
            </Link>
          </Button>
        ) : roomState === 'listening' ? (
          <Button
            onClick={stopTalking}
            className="min-h-14 rounded-full bg-[var(--coral)] px-7 text-white hover:bg-[var(--coral)]/90"
          >
            <CircleStop /> {t('finishSpeaking')}
          </Button>
        ) : (
          <Button
            onClick={startTalking}
            disabled={roomState === 'thinking' || Boolean(activePronunciationTurnId)}
            className="min-h-14 rounded-full px-7"
          >
            <Mic /> {roomState === 'speaking' ? t('interrupt') : t('speak')}
          </Button>
        )}
      </div>
    </main>
  )
}
