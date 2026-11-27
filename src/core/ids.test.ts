import { describe, expect, it } from 'vitest'
import { createId, isValidUuidV7 } from './ids.ts'

describe('createId (UUIDv7)', () => {
  it('generates valid RFC 9562 UUIDv7 strings', () => {
    const id = createId()
    expect(isValidUuidV7(id)).toBe(true)
  })

  it('generates strictly monotonic unique IDs within the same burst', () => {
    const ids = Array.from({ length: 200 }, () => createId())
    const unique = new Set(ids)
    expect(unique.size).toBe(200)

    for (let i = 1; i < ids.length; i++) {
      const prev = ids[i - 1]!
      const curr = ids[i]!
      expect(curr > prev).toBe(true)
    }
  })

  it('rejects non-v7 UUIDs in validation', () => {
    expect(isValidUuidV7('550e8400-e29b-41d4-a716-446655440000')).toBe(false)
    expect(isValidUuidV7('not-a-uuid')).toBe(false)
  })
})

