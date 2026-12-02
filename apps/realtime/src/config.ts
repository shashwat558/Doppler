import { z } from 'zod'

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REALTIME_HOST: z.string().default('0.0.0.0'),
  REALTIME_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  REALTIME_TOKEN_SECRET: z
    .string()
    .min(32)
    .default('local-realtime-secret-change-before-production'),
  REDIS_URL: z.url().default('redis://localhost:6379'),
  SESSION_STORE: z.enum(['memory', 'redis']).optional(),
  ASR_PROVIDER: z.enum(['mock', 'streaming']).default('mock'),
  LLM_PROVIDER: z.enum(['mock', 'compatible', 'gemini']).default('mock'),
  TTS_PROVIDER: z.enum(['mock', 'streaming']).default('mock'),
  PRONUNCIATION_PROVIDER: z.enum(['mock', 'azure', 'deepgram']).default('mock'),
  PRONUNCIATION_LOCALE: z
    .string()
    .regex(/^[a-z]{2}-[A-Z]{2}$/u)
    .default('en-IN'),
  PRONUNCIATION_MAX_AUDIO_SECONDS: z.coerce.number().int().min(3).max(30).default(15),
  PRONUNCIATION_API_KEY: z.string().min(1).optional(),
  PRONUNCIATION_REGION: z
    .string()
    .regex(/^[a-z0-9-]+$/u)
    .optional(),
  PRONUNCIATION_URL: z.url().optional(),
  PRONUNCIATION_MODEL: z.string().min(1).optional(),
  PRONUNCIATION_FALLBACK_API_KEY: z.string().min(1).optional(),
  PRONUNCIATION_FALLBACK_REGION: z
    .string()
    .regex(/^[a-z0-9-]+$/u)
    .optional(),
  PRONUNCIATION_FALLBACK_URL: z.url().optional(),
  MOCK_ASR_TRANSCRIPT: z.string().min(1).default('I would like to practise speaking English.'),
  ASR_STREAM_URL: z.url().optional(),
  ASR_API_KEY: z.string().min(1).optional(),
  ASR_MODEL: z.string().min(1).optional(),
  ASR_FALLBACK_STREAM_URL: z.url().optional(),
  ASR_FALLBACK_API_KEY: z.string().min(1).optional(),
  ASR_FALLBACK_MODEL: z.string().min(1).optional(),
  LLM_BASE_URL: z.url().optional(),
  LLM_API_KEY: z.string().min(1).optional(),
  LLM_MODEL: z.string().min(1).optional(),
  LLM_FALLBACK_BASE_URL: z.url().optional(),
  LLM_FALLBACK_API_KEY: z.string().min(1).optional(),
  LLM_FALLBACK_MODEL: z.string().min(1).optional(),
  TTS_URL: z.url().optional(),
  TTS_API_KEY: z.string().min(1).optional(),
  TTS_MODEL: z.string().min(1).optional(),
  TTS_FALLBACK_URL: z.url().optional(),
  TTS_FALLBACK_API_KEY: z.string().min(1).optional(),
  TTS_FALLBACK_MODEL: z.string().min(1).optional(),
  APP_INTERNAL_URL: z.url().default('http://localhost:3000'),
  QSTASH_TOKEN: z.string().min(1).optional(),
  FEEDBACK_JOB_SECRET: z.string().min(32).default('local-feedback-job-secret-change-in-production'),
})

export type RealtimeConfig = z.infer<typeof configSchema> & { SESSION_STORE: 'memory' | 'redis' }

export function readConfig(environment: NodeJS.ProcessEnv = process.env): RealtimeConfig {
  const pronunciationProvider =
    environment.PRONUNCIATION_PROVIDER ??
    (environment.ASR_PROVIDER === 'streaming' && environment.ASR_API_KEY ? 'deepgram' : undefined)
  const config = configSchema.parse({
    ...environment,
    PRONUNCIATION_PROVIDER: pronunciationProvider,
    PRONUNCIATION_API_KEY:
      environment.PRONUNCIATION_API_KEY ??
      environment.AZURE_SPEECH_KEY ??
      (pronunciationProvider === 'deepgram' ? environment.ASR_API_KEY : undefined),
    PRONUNCIATION_REGION: environment.PRONUNCIATION_REGION ?? environment.AZURE_SPEECH_REGION,
    PRONUNCIATION_URL:
      environment.PRONUNCIATION_URL ??
      (pronunciationProvider === 'deepgram'
        ? (environment.ASR_STREAM_URL ?? 'https://api.in.deepgram.com/v1/listen')
        : undefined),
    PRONUNCIATION_MODEL:
      environment.PRONUNCIATION_MODEL ??
      (pronunciationProvider === 'deepgram' ? (environment.ASR_MODEL ?? 'nova-3') : undefined),
    PRONUNCIATION_FALLBACK_API_KEY:
      environment.PRONUNCIATION_FALLBACK_API_KEY ??
      (pronunciationProvider === 'deepgram' ? environment.ASR_FALLBACK_API_KEY : undefined),
    PRONUNCIATION_FALLBACK_URL:
      environment.PRONUNCIATION_FALLBACK_URL ??
      (pronunciationProvider === 'deepgram' ? environment.ASR_FALLBACK_STREAM_URL : undefined),
  })
  const sessionStore = config.SESSION_STORE ?? (config.NODE_ENV === 'test' ? 'memory' : 'redis')

  if (config.NODE_ENV === 'production') {
    if (sessionStore !== 'redis') throw new Error('Production requires the durable session store')
    if (
      config.ASR_PROVIDER === 'mock' ||
      config.LLM_PROVIDER === 'mock' ||
      config.TTS_PROVIDER === 'mock' ||
      config.PRONUNCIATION_PROVIDER === 'mock'
    ) {
      throw new Error('Production requires configured speech and assessment providers')
    }
    if (
      !config.ASR_FALLBACK_STREAM_URL ||
      !config.ASR_FALLBACK_API_KEY ||
      !config.ASR_FALLBACK_MODEL ||
      !config.LLM_FALLBACK_BASE_URL ||
      !config.LLM_FALLBACK_API_KEY ||
      !config.LLM_FALLBACK_MODEL ||
      !config.TTS_FALLBACK_URL ||
      !config.TTS_FALLBACK_API_KEY ||
      !config.TTS_FALLBACK_MODEL
    ) {
      throw new Error('Production requires configured fallback providers')
    }
    if (!config.QSTASH_TOKEN) throw new Error('Production requires the durable feedback queue')
    if (
      !config.PRONUNCIATION_FALLBACK_API_KEY ||
      (config.PRONUNCIATION_PROVIDER === 'azure'
        ? !config.PRONUNCIATION_FALLBACK_REGION
        : !config.PRONUNCIATION_FALLBACK_URL)
    ) {
      throw new Error('Production repeat assessment requires a configured fallback')
    }
  }
  if (
    config.ASR_PROVIDER === 'streaming' &&
    (!config.ASR_STREAM_URL || !config.ASR_API_KEY || !config.ASR_MODEL)
  ) {
    throw new Error('Streaming speech recognition requires its URL and API key')
  }
  if (
    config.LLM_PROVIDER === 'compatible' &&
    (!config.LLM_BASE_URL || !config.LLM_API_KEY || !config.LLM_MODEL)
  ) {
    throw new Error('Compatible language model requires its URL, API key, and model')
  }
  if (config.LLM_PROVIDER === 'gemini' && !config.LLM_API_KEY) {
    throw new Error('Gemini language model requires its API key')
  }
  if (
    config.PRONUNCIATION_PROVIDER === 'azure' &&
    (!config.PRONUNCIATION_API_KEY || !config.PRONUNCIATION_REGION)
  ) {
    throw new Error('Pronunciation assessment requires its API key and region')
  }
  if (
    config.PRONUNCIATION_PROVIDER === 'deepgram' &&
    (!config.PRONUNCIATION_API_KEY || !config.PRONUNCIATION_URL || !config.PRONUNCIATION_MODEL)
  ) {
    throw new Error('Repeat accuracy assessment requires its API key, URL, and model')
  }
  if (
    config.TTS_PROVIDER === 'streaming' &&
    (!config.TTS_URL || !config.TTS_API_KEY || !config.TTS_MODEL)
  ) {
    throw new Error('Streaming speech synthesis requires its URL and API key')
  }

  return { ...config, SESSION_STORE: sessionStore }
}
