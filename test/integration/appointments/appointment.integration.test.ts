import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../../../src/app.js'
import type { UserRole } from '../../../src/lib/types/auth.type.js'
import { signAccessToken } from '../../../src/lib/utils/token.js'

describe('POST /api/appointments access', () => {
  let server: Server
  let url: string

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    url = `http://127.0.0.1:${port}/api/appointments`
  })

  afterAll(() => {
    server?.close()
  })

  async function post(role?: UserRole) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(role && {
          authorization: `Bearer ${await signAccessToken(1, [role])}`,
        }),
      },
      body: JSON.stringify({
        dealership_id: 1,
        service_type_id: 1,
        vehicle_license_plate: '51A-12345',
        scheduled_date: '2030-01-07',
        scheduled_start_time: '09:00',
      }),
      signal: AbortSignal.timeout(5_000),
    })
    return { status: response.status, body: await response.json() }
  }

  it.each([
    ['without a token', undefined, 401, 'UNAUTHORIZED'],
    ['for a technician', 'technician', 403, 'FORBIDDEN'],
    ['for an admin', 'admin', 403, 'FORBIDDEN'],
    ['for a customer, for now', 'customer', 501, 'NOT_IMPLEMENTED'],
  ] as const)('answers %s', async (_case, role, status, code) => {
    await expect(post(role)).resolves.toMatchObject({
      status,
      body: { success: false, error: { code } },
    })
  })
})
