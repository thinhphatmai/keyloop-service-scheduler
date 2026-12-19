import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  max_login_attempts,
  login_window_ms,
} from '../../../src/lib/utils/login-limiter.js'
import { verifyAccessToken } from '../../../src/lib/utils/token.js'
import {
  startRegistrationTestServer,
  withRegistrationFixture,
} from '../register/register.fixture.js'

// Every case uses its own generated phone number, because the attempt limiter
// lives as long as the test process and all requests come from 127.0.0.1.
describe('POST /api/auth/login', () => {
  let test_server: Awaited<ReturnType<typeof startRegistrationTestServer>>

  beforeAll(async () => {
    test_server = await startRegistrationTestServer()
  })

  afterAll(async () => {
    await test_server?.close()
  })

  async function withAccount(
    run: (account: {
      user_id: number
      full_name: string
      phone_number: string
      password: string
    }) => Promise<void>,
  ) {
    const { prisma, register } = test_server
    await withRegistrationFixture(prisma, async (fixture) => {
      const response = await register(fixture)
      expect(response.status).toBe(201)
      const { data } = await response.json()

      await run({
        user_id: data.user_id,
        full_name: fixture.full_name,
        phone_number: fixture.phone_number,
        password: fixture.password,
      })
    })
  }

  it('returns a verifiable token for a registered customer', async () => {
    await withAccount(
      async ({ user_id, full_name, phone_number, password }) => {
        const response = await test_server.login({ phone_number, password })

        expect(response.status).toBe(200)
        expect(response.headers.get('cache-control')).toBe('no-store')
        const payload = await response.json()
        expect(payload).toEqual({
          success: true,
          data: {
            access_token: expect.any(String),
            token_type: 'Bearer',
            expires_in: 3600,
            user: { user_id, full_name, phone_number, roles: ['customer'] },
          },
        })
        await expect(
          verifyAccessToken(payload.data.access_token),
        ).resolves.toEqual({ user_id, roles: ['customer'] })
      },
    )
  })

  it('answers a wrong password and an unknown phone identically', async () => {
    await withAccount(async ({ phone_number }) => {
      const wrong_password = await test_server.login({
        phone_number,
        password: 'wrong password',
      })
      // A generated fixture that is never registered gives an unused number.
      await withRegistrationFixture(test_server.prisma, async (unused) => {
        const unknown_phone = await test_server.login({
          phone_number: unused.phone_number,
          password: unused.password,
        })

        expect(wrong_password.status).toBe(401)
        expect(unknown_phone.status).toBe(401)
        const expected = {
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Wrong phone number or password',
          },
        }
        expect(await wrong_password.json()).toEqual(expected)
        expect(await unknown_phone.json()).toEqual(expected)
      })
    })
  })

  it('blocks further attempts after too many failures', async () => {
    await withAccount(async ({ phone_number, password }) => {
      for (let attempt = 0; attempt < max_login_attempts; attempt += 1) {
        const failed = await test_server.login({
          phone_number,
          password: 'wrong password',
        })
        expect(failed.status).toBe(401)
      }

      const response = await test_server.login({ phone_number, password })

      expect(response.status).toBe(429)
      const retry_after = Number(response.headers.get('retry-after'))
      expect(retry_after).toBeGreaterThan(0)
      expect(retry_after).toBeLessThanOrEqual(login_window_ms / 1000)
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code: 'TOO_MANY_ATTEMPTS' },
      })
    })
  })

  it('limits parallel attempts', async () => {
    await withAccount(async ({ phone_number }) => {
      const responses = await Promise.all(
        Array.from({ length: max_login_attempts + 3 }, () =>
          test_server.login({ phone_number, password: 'wrong password' }),
        ),
      )

      expect(responses.map(({ status }) => status).sort()).toEqual([
        ...Array(max_login_attempts).fill(401),
        ...Array(3).fill(429),
      ])
    })
  })

  it('includes every role the user has a profile for', async () => {
    await withAccount(async ({ user_id, phone_number, password }) => {
      const { prisma, login } = test_server
      await prisma.admin.create({ data: { user_id } })
      try {
        const response = await login({ phone_number, password })

        expect(response.status).toBe(200)
        const { data } = await response.json()
        expect(data.user.roles).toEqual(['customer', 'admin'])
        await expect(verifyAccessToken(data.access_token)).resolves.toEqual({
          user_id,
          roles: ['customer', 'admin'],
        })
      } finally {
        // Must go before the fixture deletes the user.
        await prisma.admin.deleteMany({ where: { user_id } })
      }
    })
  })

  it('rejects an invalid body', async () => {
    const response = await test_server.login({
      phone_number: 'not-a-phone',
      password: 'demo pass',
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_DTO_FAILED' },
    })
  })
})
