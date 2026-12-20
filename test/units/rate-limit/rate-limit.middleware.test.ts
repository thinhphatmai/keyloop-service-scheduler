import type { Request, Response } from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRateLimiter } from '../../../src/middlewares/rate-limit.middleware.js'

describe('createRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function setup() {
    const limiter = createRateLimiter(2, 60_000)
    const next = vi.fn()
    const call = (ip: string) =>
      limiter({ ip } as Request, {} as Response, next)
    return { call, next }
  }

  it('rejects requests over the limit with the seconds left to wait', () => {
    const { call, next } = setup()
    call('1.1.1.1')
    call('1.1.1.1')
    vi.advanceTimersByTime(15_000)

    expect(() => call('1.1.1.1')).toThrow(
      expect.objectContaining({
        status_code: 429,
        error_code: 'TOO_MANY_REQUESTS',
        headers: { 'Retry-After': '45' },
      }),
    )
    expect(next).toHaveBeenCalledTimes(2)
  })

  it('counts each client IP separately', () => {
    const { call, next } = setup()
    call('1.1.1.1')
    call('1.1.1.1')
    call('2.2.2.2')

    expect(next).toHaveBeenCalledTimes(3)
  })

  it('allows requests again when the window ends', () => {
    const { call, next } = setup()
    call('1.1.1.1')
    call('1.1.1.1')
    vi.advanceTimersByTime(60_000)
    call('1.1.1.1')

    expect(next).toHaveBeenCalledTimes(3)
  })
})
