// In-memory fixed window. It resets on restart and is not shared between instances.
export const max_login_attempts = 5
export const login_window_ms = 15 * 60 * 1000

const attempts = new Map<string, { count: number; reset_at: number }>()
let next_prune_at = 0

function pruneExpired(now: number) {
  if (now < next_prune_at) return

  for (const [key, entry] of attempts) {
    if (entry.reset_at <= now) attempts.delete(key)
  }
  next_prune_at = now + 60 * 1000
}

// Counts the attempt before the password is checked, so parallel requests cannot
// all pass. Returns the seconds to wait when the limit is already reached.
export function reserveLoginAttempt(key: string): number | null {
  const now = Date.now()
  pruneExpired(now)

  const entry = attempts.get(key)
  if (!entry || entry.reset_at <= now) {
    attempts.set(key, { count: 1, reset_at: now + login_window_ms })
    return null
  }

  if (entry.count >= max_login_attempts) {
    return Math.ceil((entry.reset_at - now) / 1000)
  }

  entry.count += 1
  return null
}

// Gives the attempt back when the failure was not caused by the credentials.
export function releaseLoginAttempt(key: string) {
  const entry = attempts.get(key)
  if (entry && entry.count > 0) entry.count -= 1
}

export function clearLoginAttempts(key: string) {
  attempts.delete(key)
}
