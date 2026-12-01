import { z } from 'zod'

export const localeSchema = z.enum(['en', 'es', 'id'])
export type Locale = z.infer<typeof localeSchema>

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string().min(1),
  version: z.string().min(1),
})

export type HealthResponse = z.infer<typeof healthResponseSchema>

export const scenarioKindSchema = z.enum([
  'job_interview',
  'work_meeting',
  'daily_conversation',
  'exam_speaking',
  'custom',
])

export type ScenarioKind = z.infer<typeof scenarioKindSchema>
