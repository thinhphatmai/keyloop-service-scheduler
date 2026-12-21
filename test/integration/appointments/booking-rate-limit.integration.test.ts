import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../../../src/app.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'
import { signAccessToken } from '../../../src/lib/utils/token.js'

// No user has these ids, so every booking is refused with 403 after the limit
// has counted it, and nothing is written.
const first_user_id = 2_147_483_646
const second_user_id = 2_147_483_645

const booking = {
  dealership_id: 1,
  service_type_id: 1,
  vehicle_license_plate: '51A-12345',
  scheduled_date: '2030-01-07',
  scheduled_start_time: '09:00',
}

describe('POST /api/appointments rate limit', () => {
  let server: Server
  let url: string

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    url = `http://127.0.0.1:${port}/api/appointments`
  })

  afterAll(async () => {
    server?.close()
    await getPrismaClient().$disconnect()
  })

  async function book(user_id: number, body: object = booking) {
    return fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await signAccessToken(user_id, ['customer'])}`,
      },
      body: JSON.stringify(body),
    })
  }

  it('allows 10 well-formed requests per customer', async () => {
    // Malformed requests are not counted.
    expect((await book(first_user_id, {})).status).toBe(400)

    for (let count = 0; count < 10; count += 1) {
      expect((await book(first_user_id)).status).toBe(403)
    }
    const refused = await book(first_user_id)
    expect(refused.status).toBe(429)
    expect(refused.headers.get('retry-after')).toMatch(/^\d+$/)

    // Another customer on the same IP address has their own count.
    expect((await book(second_user_id)).status).toBe(403)
  })
})
