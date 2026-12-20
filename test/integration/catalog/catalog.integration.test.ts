import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../../../src/app.js'
import { env } from '../../../src/config/env.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'

// Tests run in order: the rate limit counts the requests of the whole file.
describe('catalog endpoints', () => {
  const suffix = randomBytes(6).toString('hex')
  const ids = { zone: 0, dealership: 0, service_type: 0 }
  let server: Server
  let base_url: string
  let requests_sent = 0

  function get(path: 'dealerships' | 'service-types') {
    requests_sent += 1
    return fetch(`${base_url}/api/${path}`, {
      signal: AbortSignal.timeout(5_000),
    })
  }

  beforeAll(async () => {
    const url = new URL(env.database_url ?? 'postgresql://missing')
    if (
      env.node_env !== 'test' ||
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/keyloop_test'
    ) {
      throw new Error('Catalog integration tests require local keyloop_test')
    }

    const prisma = getPrismaClient()
    const zone = await prisma.zone.create({ data: { name: `Zone ${suffix}` } })
    ids.zone = zone.id
    const dealership = await prisma.dealership.create({
      data: {
        name: `Dealership ${suffix}`,
        address: '1 Test Street',
        zone_id: zone.id,
      },
    })
    ids.dealership = dealership.id
    const service_type = await prisma.serviceType.create({
      data: { name: `Service ${suffix}`, duration_minutes: 3 },
    })
    ids.service_type = service_type.id

    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base_url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    const prisma = getPrismaClient()
    try {
      server?.close()
      await prisma.dealership.deleteMany({ where: { id: ids.dealership } })
      await prisma.zone.deleteMany({ where: { id: ids.zone } })
      await prisma.serviceType.deleteMany({ where: { id: ids.service_type } })
    } finally {
      await prisma.$disconnect()
    }
  })

  it('lists dealerships with their zone without a token', async () => {
    const response = await get('dealerships')
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.data).toContainEqual({
      id: ids.dealership,
      name: `Dealership ${suffix}`,
      address: '1 Test Street',
      zone: { id: ids.zone, name: `Zone ${suffix}` },
    })
  })

  it('lists service types without a token', async () => {
    const response = await get('service-types')
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.data).toContainEqual({
      id: ids.service_type,
      name: `Service ${suffix}`,
      duration_minutes: 3,
    })
  })

  it('allows 45 requests a minute across both endpoints', async () => {
    while (requests_sent < 45) {
      const path = requests_sent % 2 ? 'service-types' : 'dealerships'
      expect((await get(path)).status).toBe(200)
    }

    for (const path of ['dealerships', 'service-types'] as const) {
      const response = await get(path)

      expect(response.status).toBe(429)
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0)
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code: 'TOO_MANY_REQUESTS' },
      })
    }
  })
})
