import { randomBytes, randomInt } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../../../src/app.js'
import { env } from '../../../src/config/env.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'
import type { UserRole } from '../../../src/lib/types/auth.type.js'
import { signAccessToken } from '../../../src/lib/utils/token.js'

// A month ahead, moved off Sunday, so that the date stays bookable over time.
function bookableDate() {
  const date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

describe('POST /api/appointments access', () => {
  let server: Server
  let url: string
  let customer_user_id = 0
  const suffix = randomBytes(6).toString('hex')
  const ids = {
    zone: 0,
    dealership: 0,
    service_type: 0,
    // A service type that nobody at the dealership performs.
    other_service_type: 0,
    bay: 0,
    technician: 0,
    technician_user: 0,
  }
  // No user has this id, so it stands for a token without a customer record.
  const missing_user_id = 2_147_483_647

  beforeAll(async () => {
    const database = new URL(env.database_url ?? 'postgresql://missing')
    if (
      env.node_env !== 'test' ||
      database.hostname !== '127.0.0.1' ||
      database.pathname !== '/keyloop_test'
    ) {
      throw new Error(
        'Appointment integration tests require local keyloop_test',
      )
    }

    const user = await getPrismaClient().user.create({
      data: {
        full_name: 'Booking test',
        phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
        // These tests sign tokens directly and never log in.
        password_hash: 'unused',
        customer: { create: {} },
      },
    })
    customer_user_id = user.id

    const zone = await getPrismaClient().zone.create({
      data: { name: `Zone ${suffix}` },
    })
    ids.zone = zone.id
    const dealership = await getPrismaClient().dealership.create({
      data: {
        name: `Dealership ${suffix}`,
        address: '1 Test Street',
        zone_id: zone.id,
      },
    })
    ids.dealership = dealership.id
    const service_type = await getPrismaClient().serviceType.create({
      data: { name: `Service ${suffix}`, duration_minutes: 3 },
    })
    ids.service_type = service_type.id
    const other_service_type = await getPrismaClient().serviceType.create({
      data: { name: `Other service ${suffix}`, duration_minutes: 3 },
    })
    ids.other_service_type = other_service_type.id
    const bay = await getPrismaClient().serviceBay.create({
      data: { code: `BAY-${suffix}`, dealership_id: dealership.id },
    })
    ids.bay = bay.id
    const technician_user = await getPrismaClient().user.create({
      data: {
        full_name: 'Booking technician',
        phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
        password_hash: 'unused',
      },
    })
    ids.technician_user = technician_user.id
    const technician = await getPrismaClient().technician.create({
      data: {
        user_id: technician_user.id,
        dealership_id: dealership.id,
        service_types: { create: { service_type_id: service_type.id } },
      },
    })
    ids.technician = technician.id

    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    url = `http://127.0.0.1:${port}/api/appointments`
  })

  afterAll(async () => {
    const prisma = getPrismaClient()
    try {
      server?.close()
      await prisma.customer.deleteMany({
        where: { user_id: customer_user_id },
      })
      await prisma.user.deleteMany({ where: { id: customer_user_id } })
      await prisma.technicianServiceType.deleteMany({
        where: { technician_id: ids.technician },
      })
      await prisma.technician.deleteMany({ where: { id: ids.technician } })
      await prisma.user.deleteMany({ where: { id: ids.technician_user } })
      await prisma.serviceBay.deleteMany({ where: { id: ids.bay } })
      await prisma.dealership.deleteMany({ where: { id: ids.dealership } })
      await prisma.zone.deleteMany({ where: { id: ids.zone } })
      await prisma.serviceType.deleteMany({
        where: { id: { in: [ids.service_type, ids.other_service_type] } },
      })
    } finally {
      await prisma.$disconnect()
    }
  })

  async function post(
    role?: UserRole,
    user_id = customer_user_id,
    overrides: Record<string, unknown> = {},
  ) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(role && {
          authorization: `Bearer ${await signAccessToken(user_id, [role])}`,
        }),
      },
      body: JSON.stringify({
        dealership_id: ids.dealership,
        service_type_id: ids.service_type,
        vehicle_license_plate: '51A-12345',
        scheduled_date: bookableDate(),
        scheduled_start_time: '09:00',
        ...overrides,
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

  it('answers 403 for a customer token without a customer record', async () => {
    await expect(post('customer', missing_user_id)).resolves.toMatchObject({
      status: 403,
      body: { success: false, error: { code: 'FORBIDDEN' } },
    })
  })

  it.each([
    ['dealership_id', 'DEALERSHIP_NOT_FOUND'],
    ['service_type_id', 'SERVICE_TYPE_NOT_FOUND'],
  ])('answers 404 for an unknown %s', async (field, code) => {
    await expect(
      post('customer', customer_user_id, { [field]: missing_user_id }),
    ).resolves.toMatchObject({ status: 404, body: { error: { code } } })
  })

  it('answers 422 when nobody at the dealership performs the service', async () => {
    await expect(
      post('customer', customer_user_id, {
        service_type_id: ids.other_service_type,
      }),
    ).resolves.toMatchObject({
      status: 422,
      body: { error: { code: 'SERVICE_NOT_OFFERED' } },
    })
  })

  it('answers 422 with the accepted start times outside opening hours', async () => {
    await expect(
      post('customer', customer_user_id, { scheduled_start_time: '06:00' }),
    ).resolves.toMatchObject({
      status: 422,
      body: {
        error: {
          code: 'OUTSIDE_WORKING_HOURS',
          details: {
            earliest_start_time: '07:30',
            latest_start_time: '16:57',
          },
        },
      },
    })
  })
})
