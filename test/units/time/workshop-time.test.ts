import { beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '../../../src/config/env.js'
import {
  isWithinWorkingHours,
  toWorkshopIso,
} from '../../../src/lib/utils/workshop-time.js'

vi.mock('../../../src/config/env.js', () => ({
  env: { workshop_time_zone: '' },
}))

describe('toWorkshopIso', () => {
  beforeEach(() => {
    env.workshop_time_zone = 'Asia/Ho_Chi_Minh'
  })

  it.each([
    ['2026-12-21T02:00:00Z', '2026-12-21T09:00:00+07:00'],
    ['2026-12-21T09:00:00+07:00', '2026-12-21T09:00:00+07:00'],
    // The date in Vietnam is already the next day.
    ['2026-12-31T17:00:00Z', '2027-01-01T00:00:00+07:00'],
    ['2026-12-21T02:00:00.999Z', '2026-12-21T09:00:00+07:00'],
  ])('formats %s as %s', (input, expected) => {
    expect(toWorkshopIso(new Date(input))).toBe(expected)
  })

  it.each([
    ['Asia/Tokyo', '2026-12-21T11:00:00+09:00'],
    ['UTC', '2026-12-21T02:00:00+00:00'],
  ])('follows the configured zone %s', (time_zone, expected) => {
    env.workshop_time_zone = time_zone

    expect(toWorkshopIso(new Date('2026-12-21T02:00:00Z'))).toBe(expected)
  })
})

describe('isWithinWorkingHours', () => {
  beforeEach(() => {
    env.workshop_time_zone = 'Asia/Ho_Chi_Minh'
  })

  // 2026-12-21 is a Monday, 2026-12-26 a Saturday, 2026-12-27 a Sunday.
  it.each([
    ['opens', '2026-12-21T07:30:00', '2026-12-21T07:33:00', true],
    ['before opening', '2026-12-21T07:29:59', '2026-12-21T07:32:59', false],
    ['ends at closing', '2026-12-21T16:57:00', '2026-12-21T17:00:00', true],
    ['ends after closing', '2026-12-21T16:58:00', '2026-12-21T17:01:00', false],
    [
      'just past closing',
      '2026-12-21T16:57:00',
      '2026-12-21T17:00:00.001',
      false,
    ],
    ['Saturday', '2026-12-26T09:00:00', '2026-12-26T09:03:00', true],
    ['Sunday', '2026-12-27T09:00:00', '2026-12-27T09:03:00', false],
    ['spans two days', '2026-12-21T16:00:00', '2026-12-22T08:00:00', false],
    ['ends before start', '2026-12-21T09:03:00', '2026-12-21T09:00:00', false],
  ])('%s', (_case, start, end, expected) => {
    expect(
      isWithinWorkingHours(
        new Date(`${start}+07:00`),
        new Date(`${end}+07:00`),
      ),
    ).toBe(expected)
  })
})
