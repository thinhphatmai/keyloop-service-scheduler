import { randomBytes, randomInt } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { app } from '../../../src/app.js'
import { env } from '../../../src/config/env.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'
import { signAccessToken } from '../../../src/lib/utils/token.js'

// These tests book far more than the limit with one customer. The limit has its
// own test in booking-rate-limit.integration.test.ts.
vi.mock('../../../src/middlewares/rate-limit.middleware.js', () => ({
  createRateLimiter:
    () => (_request: unknown, _response: unknown, next: () => void) =>
      next(),
}))

// Each test creates its own dealership, sends requests at the same time and
// checks both the answers and what was saved.
describe('concurrent bookings', () => {
  const suffix = randomBytes(6).toString('hex')
  const ids = { zone: 0, service_type: 0, customer: 0 }
  const created = { dealerships: [] as number[], users: [] as number[] }
  let server: Server
  let url: string
  let token: string

  // A month ahead and never a Sunday.
  const date = (() => {
    const day = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1)
    return day.toISOString().slice(0, 10)
  })()

  const plate = () => `51A${randomInt(10_000, 100_000)}`

  async function createUser() {
    const user = await getPrismaClient().user.create({
      data: {
        full_name: 'Concurrency test',
        phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
        password_hash: 'unused',
      },
    })
    created.users.push(user.id)
    return user.id
  }

  // A dealership whose technicians can all perform the service.
  async function createDealership(bays: number, technicians: number) {
    const prisma = getPrismaClient()
    const { id } = await prisma.dealership.create({
      data: {
        name: `C${created.dealerships.length} ${suffix}`,
        address: '1 Test Street',
        zone_id: ids.zone,
      },
    })
    created.dealerships.push(id)
    for (let index = 0; index < bays; index += 1) {
      await prisma.serviceBay.create({
        data: { code: `BAY-${index}`, dealership_id: id },
      })
    }
    for (let index = 0; index < technicians; index += 1) {
      await prisma.technician.create({
        data: {
          user_id: await createUser(),
          dealership_id: id,
          service_types: { create: { service_type_id: ids.service_type } },
        },
      })
    }
    return id
  }

  // Returns '201' or the error code.
  async function book(dealership_id: number, vehicle_license_plate: string) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        dealership_id,
        service_type_id: ids.service_type,
        vehicle_license_plate,
        scheduled_date: date,
        scheduled_start_time: '09:00',
      }),
      signal: AbortSignal.timeout(10_000),
    })
    const body = await response.json()
    return response.status === 201 ? '201' : String(body.error.code)
  }

  // Sends every request at once and counts the answers.
  async function race(requests: Array<Promise<string>>) {
    const counts: Record<string, number> = {}
    for (const answer of await Promise.all(requests)) {
      counts[answer] = (counts[answer] ?? 0) + 1
    }
    return counts
  }

  // Pairs of saved appointments that share time and a bay, technician or plate.
  async function overlappingPairs() {
    const saved = await getPrismaClient().appointment.findMany({
      where: { customer_id: ids.customer },
    })
    return saved.flatMap((a, index) =>
      saved
        .slice(index + 1)
        .filter(
          (b) =>
            a.scheduled_start_at < b.scheduled_end_at &&
            b.scheduled_start_at < a.scheduled_end_at &&
            (a.service_bay_id === b.service_bay_id ||
              a.technician_id === b.technician_id ||
              a.vehicle_license_plate === b.vehicle_license_plate),
        ),
    ).length
  }

  function deleteAppointments() {
    return getPrismaClient().appointment.deleteMany({
      where: { customer_id: ids.customer },
    })
  }

  beforeAll(async () => {
    const database = new URL(env.database_url ?? 'postgresql://missing')
    if (
      env.node_env !== 'test' ||
      database.hostname !== '127.0.0.1' ||
      database.pathname !== '/keyloop_test'
    ) {
      throw new Error('Concurrency tests require local keyloop_test')
    }

    const prisma = getPrismaClient()
    const zone = await prisma.zone.create({ data: { name: `CZone ${suffix}` } })
    ids.zone = zone.id
    const service_type = await prisma.serviceType.create({
      data: { name: `CService ${suffix}`, duration_minutes: 45 },
    })
    ids.service_type = service_type.id
    const user_id = await createUser()
    const customer = await prisma.customer.create({ data: { user_id } })
    ids.customer = customer.id
    token = await signAccessToken(user_id, ['customer'])

    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    url = `http://127.0.0.1:${port}/api/appointments`
  })

  afterEach(async () => {
    await deleteAppointments()
  })

  afterAll(async () => {
    const prisma = getPrismaClient()
    const at_dealerships = { dealership_id: { in: created.dealerships } }
    try {
      server?.close()
      await prisma.technicianServiceType.deleteMany({
        where: { technician: at_dealerships },
      })
      await prisma.technician.deleteMany({ where: at_dealerships })
      await prisma.serviceBay.deleteMany({ where: at_dealerships })
      await prisma.dealership.deleteMany({
        where: { id: { in: created.dealerships } },
      })
      await prisma.customer.deleteMany({ where: { id: ids.customer } })
      await prisma.user.deleteMany({ where: { id: { in: created.users } } })
      await prisma.serviceType.deleteMany({ where: { id: ids.service_type } })
      await prisma.zone.deleteMany({ where: { id: ids.zone } })
    } finally {
      await prisma.$disconnect()
    }
  })

  it('books only as many vehicles as there are service bays', async () => {
    const dealership = await createDealership(2, 5)

    await expect(
      race(Array.from({ length: 5 }, () => book(dealership, plate()))),
    ).resolves.toEqual({ '201': 2, SLOT_UNAVAILABLE: 3 })
    await expect(overlappingPairs()).resolves.toBe(0)
  })

  it('books only as many vehicles as there are technicians', async () => {
    const dealership = await createDealership(5, 1)

    await expect(
      race(Array.from({ length: 5 }, () => book(dealership, plate()))),
    ).resolves.toEqual({ '201': 1, SLOT_UNAVAILABLE: 4 })
    await expect(overlappingPairs()).resolves.toBe(0)
  })

  it('books one vehicle once when the same request is repeated', async () => {
    const dealership = await createDealership(5, 5)
    const vehicle = plate()

    await expect(
      race(Array.from({ length: 5 }, () => book(dealership, vehicle))),
    ).resolves.toEqual({ '201': 1, VEHICLE_ALREADY_BOOKED: 4 })
    await expect(overlappingPairs()).resolves.toBe(0)
  })

  // The locks are per dealership, so only the database constraint protects here.
  it('books one vehicle once across two dealerships', async () => {
    const first = await createDealership(1, 1)
    const second = await createDealership(1, 1)

    for (let round = 0; round < 20; round += 1) {
      const vehicle = plate()

      await expect(
        race([book(first, vehicle), book(second, vehicle)]),
      ).resolves.toEqual({ '201': 1, VEHICLE_ALREADY_BOOKED: 1 })
      await expect(overlappingPairs()).resolves.toBe(0)
      await deleteAppointments()
    }
  }, 30_000)
})
