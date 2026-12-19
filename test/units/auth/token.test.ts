import { SignJWT, UnsecuredJWT } from 'jose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { env } from '../../../src/config/env.js'
import {
  access_token_ttl_seconds,
  signAccessToken,
  verifyAccessToken,
} from '../../../src/lib/utils/token.js'

const { secret } = vi.hoisted(() => {
  const secret = 'unit-test-secret-with-at-least-32-characters'
  process.env.JWT_SECRET = secret
  return { secret }
})

const unauthorized = { status_code: 401, error_code: 'UNAUTHORIZED' }

function sign(claims: Record<string, unknown>, key = secret) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(key))
}

describe('access token', () => {
  afterEach(() => {
    vi.useRealTimers()
    env.jwt_secret = secret
  })

  it('round-trips the user id and roles', async () => {
    const token = await signAccessToken(7, ['customer', 'admin'])

    await expect(verifyAccessToken(token)).resolves.toEqual({
      user_id: 7,
      roles: ['customer', 'admin'],
    })
  })

  it('rejects an expired token', async () => {
    vi.useFakeTimers()
    const token = await signAccessToken(7, ['customer'])
    vi.advanceTimersByTime((access_token_ttl_seconds + 1) * 1000)

    await expect(verifyAccessToken(token)).rejects.toMatchObject(unauthorized)
  })

  it.each([
    ['another key', () => sign({ sub: '7', roles: [] }, 'x'.repeat(32))],
    ['an unknown role', () => sign({ sub: '7', roles: ['root'] })],
    ['no subject', () => sign({ roles: [] })],
    [
      'no signature',
      async () => new UnsecuredJWT({ sub: '7', roles: [] }).encode(),
    ],
    ['garbage', async () => 'not-a-token'],
  ])('rejects a token with %s', async (_case, create) => {
    await expect(verifyAccessToken(await create())).rejects.toMatchObject(
      unauthorized,
    )
  })

  it.each([undefined, 'too short'])(
    'reports 503 when the secret is %j',
    async (jwt_secret) => {
      env.jwt_secret = jwt_secret

      await expect(signAccessToken(7, [])).rejects.toMatchObject({
        status_code: 503,
        error_code: 'AUTH_UNAVAILABLE',
      })
    },
  )
})
