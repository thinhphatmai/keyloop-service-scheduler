import { SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { env } from '../../../src/config/env.js'
import {
  startRegistrationTestServer,
  withRegistrationFixture,
} from '../register/register.fixture.js'

const unauthorized = {
  success: false,
  error: { code: 'UNAUTHORIZED', message: 'Invalid or expired access token' },
}

describe('GET /api/auth/me', () => {
  let test_server: Awaited<ReturnType<typeof startRegistrationTestServer>>

  beforeAll(async () => {
    test_server = await startRegistrationTestServer()
  })

  afterAll(async () => {
    await test_server?.close()
  })

  async function withSession(
    run: (session: { user_id: number; access_token: string }) => Promise<void>,
  ) {
    const { prisma, register, login } = test_server
    await withRegistrationFixture(prisma, async (fixture) => {
      expect((await register(fixture)).status).toBe(201)
      const { phone_number, password } = fixture
      const response = await login({ phone_number, password })
      expect(response.status).toBe(200)
      const { data } = await response.json()

      await run({
        user_id: data.user.user_id,
        access_token: data.access_token,
      })
    })
  }

  async function expectUnauthorized(authorization?: string) {
    const response = await test_server.me(authorization)

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual(unauthorized)
  }

  it('returns the identity from a token issued by login', async () => {
    await withSession(async ({ user_id, access_token }) => {
      const response = await test_server.me(`Bearer ${access_token}`)

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({
        success: true,
        data: { user_id, roles: ['customer'] },
      })
    })
  })

  it('rejects a request without a token', async () => {
    await expectUnauthorized()
  })

  it('rejects a token whose roles were edited', async () => {
    await withSession(async ({ access_token }) => {
      const [header, payload, signature] = access_token.split('.')
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
      const edited = Buffer.from(
        JSON.stringify({ ...claims, roles: ['customer', 'admin'] }),
      ).toString('base64url')

      await expectUnauthorized(`Bearer ${header}.${edited}.${signature}`)
    })
  })

  it('rejects an expired token signed with the right secret', async () => {
    const now = Math.floor(Date.now() / 1000)
    const expired_token = await new SignJWT({ roles: ['customer'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('1')
      .setIssuedAt(now - 120)
      .setExpirationTime(now - 60)
      .sign(new TextEncoder().encode(env.jwt_secret))

    await expectUnauthorized(`Bearer ${expired_token}`)
  })
})
