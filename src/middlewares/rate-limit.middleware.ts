import type { Request, RequestHandler, Response } from 'express'
import { AppError } from '../lib/types/app-error.type.js'

// In-memory fixed window, per client IP unless another key is given. It resets
// on restart and is not shared between instances.
export function createRateLimiter(
  limit: number,
  window_ms: number,
  getKey: (request: Request, response: Response) => string = (request) =>
    request.ip ?? 'unknown',
): RequestHandler {
  const clients = new Map<string, { count: number; reset_at: number }>()
  let next_prune_at = 0

  return (request, response, next) => {
    const now = Date.now()

    if (now >= next_prune_at) {
      for (const [key, entry] of clients) {
        if (entry.reset_at <= now) clients.delete(key)
      }
      next_prune_at = now + window_ms
    }

    const key = getKey(request, response)
    let entry = clients.get(key)
    if (!entry || entry.reset_at <= now) {
      entry = { count: 0, reset_at: now + window_ms }
      clients.set(key, entry)
    }

    if (entry.count >= limit) {
      throw new AppError(
        'TOO_MANY_REQUESTS',
        429,
        'Too many requests. Try again later',
        undefined,
        { 'Retry-After': String(Math.ceil((entry.reset_at - now) / 1000)) },
      )
    }

    entry.count += 1
    next()
  }
}
