import { randomInt } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../../../src/app.js'
import { env } from '../../../src/config/env.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'

describe('registration rate limit', () => {
  const phone_number = `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`
  const account = {
    full_name: 'Rate limit test',
    phone_number,
    password: 'demo passphrase',
    confirm_password: 'demo passphrase',
  }
  let server: Server
  let url: string

  function register(body: object, headers: Record<string, string> = {}) {
    return fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    })
  }

  beforeAll(async () => {
    const database = new URL(env.database_url ?? 'postgresql://missing')
    if (
      env.node_env !== 'test' ||
      database.hostname !== '127.0.0.1' ||
      database.pathname !== '/keyloop_test'
    ) {
      throw new Error('Rate limit integration tests require local keyloop_test')
    }

    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    url = `http://127.0.0.1:${port}/api/auth/register`
  })

  afterAll(async () => {
    const prisma = getPrismaClient()
    try {
      server?.close()
      await prisma.customer.deleteMany({ where: { user: { phone_number } } })
      await prisma.user.deleteMany({ where: { phone_number } })
    } finally {
      await prisma.$disconnect()
    }
  })

  it('allows 10 well-formed requests, and ignores a forged client IP', async () => {
    // Rejected by validation, so it doesn't use up the limit.
    expect((await register({})).status).toBe(400)

    expect((await register(account)).status).toBe(201)
    for (let attempt = 2; attempt <= 10; attempt += 1) {
      expect((await register(account)).status).toBe(409)
    }

    const response = await register(account, {
      'x-forwarded-for': '203.0.113.9',
    })

    expect(response.status).toBe(429)
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(await response.json()).toMatchObject({
      error: { code: 'TOO_MANY_REQUESTS' },
    })
  })
})
