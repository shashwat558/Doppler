import { describe, expect, it } from 'vitest'

import en from '../../messages/en.json'
import es from '../../messages/es.json'
import id from '../../messages/id.json'

type MessageTree = { [key: string]: string | MessageTree }

function flattenKeys(messages: MessageTree, prefix = ''): string[] {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return typeof value === 'string' ? [path] : flattenKeys(value, path)
  })
}

describe('translations', () => {
  it.each([
    ['Spanish', es],
    ['Indonesian', id],
  ])('%s has exactly the English message keys', (_name, messages) => {
    expect(flattenKeys(messages).sort()).toEqual(flattenKeys(en).sort())
  })
})
