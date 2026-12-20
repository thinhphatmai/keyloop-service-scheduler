import { describe, expect, it } from 'vitest'
import { pickRandom } from '../../../src/lib/utils/random.js'

describe('pickRandom', () => {
  it('returns the only item', () => {
    expect(pickRandom(['a'])).toBe('a')
  })

  it('eventually picks every item and nothing else', () => {
    const picked = new Set(
      Array.from({ length: 200 }, () => pickRandom(['a', 'b', 'c'])),
    )

    expect([...picked].sort()).toEqual(['a', 'b', 'c'])
  })
})
