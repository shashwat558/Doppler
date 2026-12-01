import { describe, expect, it } from 'vitest'

import { healthResponseSchema, localeSchema, scenarioKindSchema } from './index.js'

describe('shared contracts', () => {
  it('accepts supported locales and scenario kinds', () => {
    expect(localeSchema.parse('id')).toBe('id')
    expect(scenarioKindSchema.parse('job_interview')).toBe('job_interview')
  })

  it('rejects malformed health responses', () => {
    expect(() => healthResponseSchema.parse({ status: 'healthy' })).toThrow()
  })
})
