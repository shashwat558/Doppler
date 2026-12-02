import { z } from 'zod'

const feedbackEnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FEEDBACK_PROVIDER: z.enum(['mock', 'structured']).default('mock'),
  FEEDBACK_LLM_URL: z.url().optional(),
  FEEDBACK_LLM_API_KEY: z.string().min(1).optional(),
  FEEDBACK_LLM_MODEL: z.string().min(1).optional(),
  FEEDBACK_LLM_FALLBACK_URL: z.url().optional(),
  FEEDBACK_LLM_FALLBACK_API_KEY: z.string().min(1).optional(),
  FEEDBACK_LLM_FALLBACK_MODEL: z.string().min(1).optional(),
  FEEDBACK_JOB_SECRET: z.string().min(32).default('local-feedback-job-secret-change-in-production'),
  QSTASH_CURRENT_SIGNING_KEY: z.string().min(1).optional(),
  QSTASH_NEXT_SIGNING_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_URL: z.url().default('http://localhost:3000'),
})

export type FeedbackEnvironment = z.infer<typeof feedbackEnvironmentSchema>

export function readFeedbackEnvironment(
  environment: Record<string, string | undefined> = process.env,
): FeedbackEnvironment {
  const useGeminiDefaults = environment.LLM_PROVIDER === 'gemini' && environment.LLM_API_KEY
  const config = feedbackEnvironmentSchema.parse({
    ...environment,
    FEEDBACK_PROVIDER:
      environment.FEEDBACK_PROVIDER ?? (useGeminiDefaults ? 'structured' : undefined),
    FEEDBACK_LLM_URL:
      environment.FEEDBACK_LLM_URL ??
      (useGeminiDefaults ? 'https://generativelanguage.googleapis.com/v1beta/' : undefined),
    FEEDBACK_LLM_API_KEY:
      environment.FEEDBACK_LLM_API_KEY ?? (useGeminiDefaults ? environment.LLM_API_KEY : undefined),
    FEEDBACK_LLM_MODEL:
      environment.FEEDBACK_LLM_MODEL ?? (useGeminiDefaults ? 'gemini-3.5-flash-lite' : undefined),
  })
  if (
    config.FEEDBACK_PROVIDER === 'structured' &&
    (!config.FEEDBACK_LLM_URL || !config.FEEDBACK_LLM_API_KEY || !config.FEEDBACK_LLM_MODEL)
  ) {
    throw new Error('Structured feedback requires its URL, API key, and model')
  }
  if (config.NODE_ENV === 'production' && config.FEEDBACK_PROVIDER === 'mock') {
    throw new Error('Production feedback requires a structured provider')
  }
  if (
    config.NODE_ENV === 'production' &&
    (!environment.FEEDBACK_JOB_SECRET || !environment.NEXT_PUBLIC_APP_URL)
  ) {
    throw new Error('Production feedback requires explicit job secret and public URL')
  }
  if (
    config.NODE_ENV === 'production' &&
    (!config.FEEDBACK_LLM_FALLBACK_URL ||
      !config.FEEDBACK_LLM_FALLBACK_API_KEY ||
      !config.FEEDBACK_LLM_FALLBACK_MODEL)
  ) {
    throw new Error('Production feedback requires a fallback provider')
  }
  if (
    config.NODE_ENV === 'production' &&
    (!config.QSTASH_CURRENT_SIGNING_KEY || !config.QSTASH_NEXT_SIGNING_KEY)
  ) {
    throw new Error('Production feedback jobs require queue signing keys')
  }
  return config
}
