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
import type { Prisma } from '../../../src/infra/prisma-client/client.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'
import type { UserRole } from '../../../src/lib/types/auth.type.js'
import { signAccessToken } from '../../../src/lib/utils/token.js'
import { lockDealership } from '../../../src/models/appointment.model.js'

// These tests book far more than the limit with one customer. The limit has its
// own test in booking-rate-limit.integration.test.ts.
vi.mock('../../../src/middlewares/rate-limit.middleware.js', () => ({
  createRateLimiter:
    () => (_request: unknown, _response: unknown, next: () => void) =>
      next(),
}))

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

  afterEach(async () => {
    await getPrismaClient().appointment.deleteMany({
      where: { dealership_id: ids.dealership },
    })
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
      signal: AbortSignal.timeout(10_000),
    })
    return { status: response.status, body: await response.json() }
  }

  it.each([
    ['without a token', undefined, 401, 'UNAUTHORIZED'],
    ['for a technician', 'technician', 403, 'FORBIDDEN'],
    ['for an admin', 'admin', 403, 'FORBIDDEN'],
  ] as const)('answers %s', async (_case, role, status, code) => {
    await expect(post(role)).resolves.toMatchObject({
      status,
      body: { success: false, error: { code } },
    })
  })

  it('books the appointment and saves it', async () => {
    const date = bookableDate()

    const response = await post('customer', customer_user_id, {
      vehicle_license_plate: ' 51a-123.45 ',
    })

    expect(response).toEqual({
      status: 201,
      body: {
        success: true,
        data: {
          id: expect.any(Number),
          dealership: { id: ids.dealership, name: `Dealership ${suffix}` },
          service_type: {
            id: ids.service_type,
            name: `Service ${suffix}`,
            duration_minutes: 3,
          },
          vehicle_license_plate: '51A-123.45',
          service_bay: { id: ids.bay, code: `BAY-${suffix}` },
          technician: { id: ids.technician, full_name: 'Booking technician' },
          scheduled_start_at: `${date}T09:00:00+07:00`,
          scheduled_end_at: `${date}T09:03:00+07:00`,
        },
      },
    })
    await expect(
      getPrismaClient().appointment.findUnique({
        where: { id: response.body.data.id },
      }),
    ).resolves.toMatchObject({
      vehicle_license_plate: '51A12345',
      service_bay_id: ids.bay,
      technician_id: ids.technician,
      scheduled_start_at: new Date(`${date}T09:00:00+07:00`),
    })
  })

  describe('PATCH /api/appointments/:appointment_id/start', () => {
    async function book(time = '09:00', plate = '51A-12345') {
      const response = await post('customer', customer_user_id, {
        scheduled_start_time: time,
        vehicle_license_plate: plate,
      })
      expect(response.status).toBe(201)
      return response.body.data as { id: number; scheduled_start_at: string }
    }

    async function change(
      action: 'start' | 'complete',
      appointment_id: number | string,
      role: UserRole | null = 'technician',
      user_id = ids.technician_user,
    ) {
      const response = await fetch(`${url}/${appointment_id}/${action}`, {
        method: 'PATCH',
        headers: role
          ? {
              authorization: `Bearer ${await signAccessToken(user_id, [role])}`,
            }
          : {},
        signal: AbortSignal.timeout(10_000),
      })
      return { status: response.status, body: await response.json() }
    }

    const start = (
      appointment_id: number | string,
      role?: UserRole | null,
      user_id?: number,
    ) => change('start', appointment_id, role, user_id)
    const complete = (
      appointment_id: number | string,
      role?: UserRole | null,
      user_id?: number,
    ) => change('complete', appointment_id, role, user_id)

    afterEach(() => vi.useRealTimers())

    async function cancel(
      appointment_id: number | string,
      role: UserRole | null = 'customer',
      user_id = customer_user_id,
    ) {
      const response = await fetch(`${url}/${appointment_id}/cancel`, {
        method: 'PATCH',
        headers: role
          ? {
              authorization: `Bearer ${await signAccessToken(user_id, [role])}`,
            }
          : {},
        signal: AbortSignal.timeout(10_000),
      })
      return { status: response.status, body: await response.json() }
    }
    const not_cancelable = {
      status: 409,
      body: { error: { code: 'APPOINTMENT_NOT_CANCELABLE' } },
    }

    it('cancels once and frees the slot for another booking', async () => {
      const appointment = await book()
      const canceled = await cancel(appointment.id)
      expect(canceled).toMatchObject({
        status: 200,
        body: { data: { id: appointment.id, canceled_at: expect.any(String) } },
      })
      // The same bay, technician and vehicle can be booked again.
      await book()
      // Repeating it returns the first time, even after the slot has passed.
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(
        new Date(appointment.scheduled_start_at).getTime() + 3_600_000,
      )
      await expect(cancel(appointment.id)).resolves.toEqual(canceled)
    })

    it('cancels a missed appointment only before its scheduled end', async () => {
      const appointment = await book()
      const end =
        new Date(appointment.scheduled_start_at).getTime() + 3 * 60_000
      vi.useFakeTimers({ toFake: ['Date'] })

      vi.setSystemTime(end)
      await expect(cancel(appointment.id)).resolves.toMatchObject(
        not_cancelable,
      )
      vi.setSystemTime(end - 1000)
      await expect(cancel(appointment.id)).resolves.toMatchObject({
        status: 200,
      })
    })

    it('rejects canceling a started or completed appointment', async () => {
      const appointment = await book()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(appointment.scheduled_start_at))

      await expect(start(appointment.id)).resolves.toMatchObject({
        status: 200,
      })
      await expect(cancel(appointment.id)).resolves.toMatchObject(
        not_cancelable,
      )
      await expect(complete(appointment.id)).resolves.toMatchObject({
        status: 200,
      })
      await expect(cancel(appointment.id)).resolves.toMatchObject(
        not_cancelable,
      )
    })

    it('lets only the owner cancel', async () => {
      const appointment = await book()
      const prisma = getPrismaClient()
      const other = await prisma.user.create({
        data: {
          full_name: 'Another customer',
          phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
          password_hash: 'unused',
          customer: { create: {} },
        },
      })
      try {
        await expect(cancel(appointment.id, null)).resolves.toMatchObject({
          status: 401,
        })
        await expect(
          cancel(appointment.id, 'technician', ids.technician_user),
        ).resolves.toMatchObject({ status: 403 })
        await expect(
          cancel(appointment.id, 'customer', missing_user_id),
        ).resolves.toMatchObject({ status: 403 })
        await expect(
          cancel(appointment.id, 'customer', other.id),
        ).resolves.toMatchObject({ status: 404 })
        await expect(cancel(missing_user_id)).resolves.toMatchObject({
          status: 404,
        })
        await expect(cancel('abc')).resolves.toMatchObject({ status: 400 })
        await expect(
          prisma.appointment.findUnique({ where: { id: appointment.id } }),
        ).resolves.toMatchObject({ canceled_at: null })
      } finally {
        await prisma.customer.delete({ where: { user_id: other.id } })
        await prisma.user.delete({ where: { id: other.id } })
      }
    })

    it('lets only one of a concurrent start and cancel succeed', async () => {
      const appointment = await book()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(appointment.scheduled_start_at))

      const results = await Promise.all([
        start(appointment.id),
        cancel(appointment.id),
      ])

      expect(results.map(({ status }) => status).sort()).toEqual([200, 409])
      const saved = await getPrismaClient().appointment.findUnique({
        where: { id: appointment.id },
      })
      expect(
        [saved?.started_at, saved?.canceled_at].filter(Boolean),
      ).toHaveLength(1)
    })

    it('completes a started appointment once and releases its resources', async () => {
      const first = await book()
      const next = await book('09:03', '51A-54321')
      const first_start = new Date(first.scheduled_start_at).getTime()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(first_start)

      await expect(complete(first.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_NOT_COMPLETABLE' } },
      })
      await expect(start(first.id)).resolves.toMatchObject({ status: 200 })
      await expect(complete(first.id, null)).resolves.toMatchObject({
        status: 401,
      })
      await expect(
        complete(first.id, 'customer', customer_user_id),
      ).resolves.toMatchObject({ status: 403 })
      await expect(complete(missing_user_id)).resolves.toMatchObject({
        status: 404,
      })

      vi.setSystemTime(first_start + 4 * 60_000)
      const results = await Promise.all([
        complete(first.id),
        complete(first.id),
      ])
      expect(results[0]).toMatchObject({
        status: 200,
        body: {
          data: {
            id: first.id,
            completed_at: next.scheduled_start_at.replace('09:03', '09:04'),
          },
        },
      })
      expect(results[1]).toEqual(results[0])
      vi.setSystemTime(first_start + 5 * 60_000)
      await expect(complete(first.id)).resolves.toEqual(results[0])
      await expect(start(next.id)).resolves.toMatchObject({ status: 200 })
    })

    it('lets only an admin close a job someone else left open', async () => {
      const appointment = await book()
      const prisma = getPrismaClient()
      const admin = await prisma.user.create({
        data: {
          full_name: 'Booking admin',
          phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
          password_hash: 'unused',
          admin: { create: {} },
        },
      })
      const close = async (
        appointment_id: number,
        role: UserRole,
        user_id: number,
      ) => {
        const response = await fetch(
          `${url.replace('/appointments', '/admin/appointments')}/${appointment_id}/complete`,
          {
            method: 'PATCH',
            headers: {
              authorization: `Bearer ${await signAccessToken(user_id, [role])}`,
            },
            signal: AbortSignal.timeout(10_000),
          },
        )
        return { status: response.status, body: await response.json() }
      }
      const info = vi.spyOn(console, 'info').mockImplementation(() => {})
      try {
        await expect(
          close(appointment.id, 'admin', admin.id),
        ).resolves.toMatchObject({
          status: 409,
          body: { error: { code: 'APPOINTMENT_NOT_COMPLETABLE' } },
        })
        await expect(
          close(appointment.id, 'technician', ids.technician_user),
        ).resolves.toMatchObject({ status: 403 })
        // An admin role in the token without an admin record.
        await expect(
          close(appointment.id, 'admin', customer_user_id),
        ).resolves.toMatchObject({ status: 403 })
        await expect(
          close(missing_user_id, 'admin', admin.id),
        ).resolves.toMatchObject({ status: 404 })

        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { started_at: new Date() },
        })
        const closed = await close(appointment.id, 'admin', admin.id)
        expect(closed).toMatchObject({ status: 200 })
        await expect(close(appointment.id, 'admin', admin.id)).resolves.toEqual(
          closed,
        )
        await expect(
          prisma.appointment.findUnique({ where: { id: appointment.id } }),
        ).resolves.toMatchObject({ completed_at: expect.any(Date) })
        expect(info).toHaveBeenCalledExactlyOnceWith(
          `Appointment ${appointment.id} was completed by admin user ${admin.id}`,
        )
      } finally {
        info.mockRestore()
        await prisma.admin.delete({ where: { user_id: admin.id } })
        await prisma.user.delete({ where: { id: admin.id } })
      }
    })

    it('rejects completing a canceled appointment', async () => {
      const appointment = await book()
      await getPrismaClient().appointment.update({
        where: { id: appointment.id },
        data: { started_at: new Date(), canceled_at: new Date() },
      })
      await expect(complete(appointment.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_NOT_COMPLETABLE' } },
      })
    })

    it('accepts a late start only before the scheduled end', async () => {
      const appointment = await book()
      const end =
        new Date(appointment.scheduled_start_at).getTime() + 3 * 60_000
      vi.useFakeTimers({ toFake: ['Date'] })

      vi.setSystemTime(end)
      await expect(start(appointment.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_START_EXPIRED' } },
      })
      vi.setSystemTime(end - 1000)
      await expect(start(appointment.id)).resolves.toMatchObject({
        status: 200,
      })
    })

    it('warns when a late start may delay a later booking', async () => {
      const first = await book()
      const next = await book('09:03', '51A-54321')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(first.scheduled_start_at).getTime() + 60_000)

      try {
        await expect(start(first.id)).resolves.toMatchObject({ status: 200 })
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          `Appointment ${first.id} started late and may delay appointments ${next.id}`,
        )
      } finally {
        warn.mockRestore()
      }
    })

    it('does not start a vehicle that another job still has', async () => {
      const first = await book()
      const next = await book('09:03')
      const prisma = getPrismaClient()
      const user = await prisma.user.create({
        data: {
          full_name: 'Second technician',
          phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
          password_hash: 'unused',
        },
      })
      const technician = await prisma.technician.create({
        data: { user_id: user.id, dealership_id: ids.dealership },
      })
      const bay = await prisma.serviceBay.create({
        data: { code: `SECOND-${suffix}`, dealership_id: ids.dealership },
      })
      try {
        // Only the plate is shared between the two jobs.
        await prisma.appointment.update({
          where: { id: next.id },
          data: { technician_id: technician.id, service_bay_id: bay.id },
        })
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date(first.scheduled_start_at))
        await expect(start(first.id)).resolves.toMatchObject({ status: 200 })
        vi.setSystemTime(new Date(next.scheduled_start_at))
        await expect(
          start(next.id, 'technician', user.id),
        ).resolves.toMatchObject({
          status: 409,
          body: { error: { code: 'APPOINTMENT_RESOURCES_BUSY' } },
        })
      } finally {
        await prisma.appointment.deleteMany({
          where: { dealership_id: ids.dealership },
        })
        await prisma.serviceBay.delete({ where: { id: bay.id } })
        await prisma.technician.delete({ where: { id: technician.id } })
        await prisma.user.delete({ where: { id: user.id } })
      }
    })

    it('records the server clock once, including for concurrent retries', async () => {
      const appointment = await book()
      const scheduled_start = new Date(appointment.scheduled_start_at)
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(scheduled_start)

      const expected = {
        status: 200,
        body: {
          success: true,
          data: {
            id: appointment.id,
            started_at: appointment.scheduled_start_at,
          },
        },
      }
      expect(
        await Promise.all([start(appointment.id), start(appointment.id)]),
      ).toEqual([expected, expected])

      vi.setSystemTime(scheduled_start.getTime() + 60_000)
      await expect(start(appointment.id)).resolves.toEqual(expected)
      await expect(
        getPrismaClient().appointment.findUnique({
          where: { id: appointment.id },
        }),
      ).resolves.toMatchObject({
        scheduled_start_at: scheduled_start,
        scheduled_end_at: new Date(scheduled_start.getTime() + 3 * 60_000),
        started_at: scheduled_start,
      })
    })

    it('requires the assigned technician and validates the path ID', async () => {
      const appointment = await book()
      const prisma = getPrismaClient()
      const other_user = await prisma.user.create({
        data: {
          full_name: 'Another technician',
          phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
          password_hash: 'unused',
          technician: { create: { dealership_id: ids.dealership } },
        },
      })
      try {
        await expect(start(appointment.id, null)).resolves.toMatchObject({
          status: 401,
        })
        await expect(
          start(appointment.id, 'customer', customer_user_id),
        ).resolves.toMatchObject({ status: 403 })
        await expect(
          start(appointment.id, 'technician', customer_user_id),
        ).resolves.toMatchObject({ status: 403 })
        await expect(
          start(appointment.id, 'technician', other_user.id),
        ).resolves.toMatchObject({ status: 404 })
        await expect(start(missing_user_id)).resolves.toMatchObject({
          status: 404,
        })
        await expect(start('2147483648')).resolves.toMatchObject({
          status: 400,
        })
      } finally {
        await prisma.technician.delete({ where: { user_id: other_user.id } })
        await prisma.user.delete({ where: { id: other_user.id } })
      }
    })

    it('rejects starts before the scheduled time and on canceled or completed appointments', async () => {
      const appointment = await book()
      const prisma = getPrismaClient()
      const where = { id: appointment.id }
      await expect(start(appointment.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_TOO_EARLY' } },
      })
      await prisma.appointment.update({
        where,
        data: { canceled_at: new Date() },
      })
      await expect(start(appointment.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_NOT_STARTABLE' } },
      })
      await prisma.appointment.update({
        where,
        data: { canceled_at: null, completed_at: new Date() },
      })
      await expect(start(appointment.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_NOT_STARTABLE' } },
      })
      await expect(
        prisma.appointment.findUnique({ where }),
      ).resolves.toMatchObject({ started_at: null })
    })

    it('makes the next job wait until the late one is completed', async () => {
      const first = await book()
      const next = await book('09:03', '51A-54321')
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(first.scheduled_start_at).getTime() + 120_000)
      await expect(start(first.id)).resolves.toMatchObject({ status: 200 })

      vi.setSystemTime(new Date(next.scheduled_start_at))
      await expect(start(next.id)).resolves.toMatchObject({
        status: 409,
        body: { error: { code: 'APPOINTMENT_RESOURCES_BUSY' } },
      })
      await expect(complete(first.id)).resolves.toMatchObject({ status: 200 })
      await expect(start(next.id)).resolves.toMatchObject({ status: 200 })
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

  describe('when the vehicle already has an appointment', () => {
    const plate = `51A${randomInt(10_000, 100_000)}`
    const at = (time: string) => new Date(`${bookableDate()}T${time}:00+07:00`)
    // The existing appointment is at another dealership than the request.
    const other = { dealership: 0, bay: 0, technician: 0, user: 0 }

    beforeAll(async () => {
      const prisma = getPrismaClient()
      const dealership = await prisma.dealership.create({
        data: {
          name: `Other ${suffix}`,
          address: '2 Test Street',
          zone_id: ids.zone,
        },
      })
      other.dealership = dealership.id
      const bay = await prisma.serviceBay.create({
        data: { code: `OTHER-${suffix}`, dealership_id: dealership.id },
      })
      other.bay = bay.id
      const user = await prisma.user.create({
        data: {
          full_name: 'Other technician',
          phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
          password_hash: 'unused',
        },
      })
      other.user = user.id
      const technician = await prisma.technician.create({
        data: { user_id: user.id, dealership_id: dealership.id },
      })
      other.technician = technician.id
    })

    afterEach(async () => {
      await getPrismaClient().appointment.deleteMany({
        where: { dealership_id: other.dealership },
      })
    })

    afterAll(async () => {
      const prisma = getPrismaClient()
      await prisma.technician.deleteMany({ where: { id: other.technician } })
      await prisma.user.deleteMany({ where: { id: other.user } })
      await prisma.serviceBay.deleteMany({ where: { id: other.bay } })
      await prisma.dealership.deleteMany({ where: { id: other.dealership } })
    })

    // An appointment from 09:00 to 09:45.
    async function bookExisting(
      changes: { completed_at?: Date; canceled_at?: Date } = {},
      prisma: Prisma.TransactionClient = getPrismaClient(),
    ) {
      const customer = await prisma.customer.findUniqueOrThrow({
        where: { user_id: customer_user_id },
      })
      await prisma.appointment.create({
        data: {
          customer_id: customer.id,
          vehicle_license_plate: plate,
          service_type_id: ids.service_type,
          dealership_id: other.dealership,
          service_bay_id: other.bay,
          technician_id: other.technician,
          scheduled_start_at: at('09:00'),
          scheduled_end_at: at('09:45'),
          ...changes,
        },
      })
    }

    function request(time: string, vehicle_license_plate = plate) {
      return post('customer', customer_user_id, {
        vehicle_license_plate,
        scheduled_start_time: time,
      })
    }

    const conflict = {
      status: 409,
      body: { error: { code: 'VEHICLE_ALREADY_BOOKED' } },
    }
    const passed = { status: 201 }

    it('rejects an overlapping time, however the plate is typed', async () => {
      await bookExisting()
      const retyped = `${plate.slice(0, 3).toLowerCase()}-${plate.slice(3)}`

      await expect(request('09:30')).resolves.toMatchObject(conflict)
      await expect(request('09:30', retyped)).resolves.toMatchObject(conflict)
      // Starts before the existing one and runs one minute into it.
      await expect(request('08:58')).resolves.toMatchObject(conflict)
    })

    it('allows back-to-back times and other vehicles', async () => {
      await bookExisting()

      await expect(request('09:45')).resolves.toMatchObject(passed)
      await expect(request('08:57')).resolves.toMatchObject(passed)
      await expect(request('09:30', '30A00001')).resolves.toMatchObject(passed)
    })

    it('frees the vehicle from the completion time', async () => {
      await bookExisting({ completed_at: at('09:29') })

      await expect(request('09:28')).resolves.toMatchObject(conflict)
      await expect(request('09:29')).resolves.toMatchObject(passed)
    })

    // The row stays uncommitted while the request checks, so only the database
    // constraint can catch it, as with a booking at another dealership.
    it('answers 409 when the database finds the overlap first', async () => {
      let release = () => {}
      let inserted = () => {}
      const released = new Promise<void>((resolve) => (release = resolve))
      const saved = new Promise<void>((resolve) => (inserted = resolve))
      const transaction = getPrismaClient().$transaction(async (tx) => {
        await bookExisting({}, tx)
        inserted()
        await released
      })
      await saved

      const response = request('09:30')
      await new Promise((resolve) => setTimeout(resolve, 500))
      release()
      await transaction

      await expect(response).resolves.toMatchObject(conflict)
    })

    it('ignores a canceled appointment', async () => {
      await bookExisting({ canceled_at: new Date() })

      await expect(request('09:30')).resolves.toMatchObject(passed)
    })
  })

  describe('when the bays or technicians are taken', () => {
    // A technician without the skill and a second bay let one side stay busy
    // while the other stays free.
    const spare = { technician: 0, user: 0, bay: 0 }

    beforeAll(async () => {
      const prisma = getPrismaClient()
      const user = await prisma.user.create({
        data: {
          full_name: 'Unqualified technician',
          phone_number: `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`,
          password_hash: 'unused',
        },
      })
      spare.user = user.id
      const technician = await prisma.technician.create({
        data: { user_id: user.id, dealership_id: ids.dealership },
      })
      spare.technician = technician.id
    })

    afterEach(async () => {
      vi.useRealTimers()
      const prisma = getPrismaClient()
      await prisma.appointment.deleteMany({
        where: { dealership_id: ids.dealership },
      })
      await prisma.serviceBay.deleteMany({ where: { id: spare.bay } })
    })

    afterAll(async () => {
      const prisma = getPrismaClient()
      await prisma.technician.deleteMany({ where: { id: spare.technician } })
      await prisma.user.deleteMany({ where: { id: spare.user } })
    })

    async function addSpareBay() {
      const bay = await getPrismaClient().serviceBay.create({
        data: { code: `SPARE-${suffix}`, dealership_id: ids.dealership },
      })
      spare.bay = bay.id
      return bay.id
    }

    // Another vehicle, from 08:00 to 09:00 on the given date.
    async function occupy(
      date: string,
      resources: { service_bay_id?: number; technician_id?: number } = {},
      times: {
        started_at?: Date
        completed_at?: Date
        canceled_at?: Date
      } = {},
    ) {
      const prisma = getPrismaClient()
      const customer = await prisma.customer.findUniqueOrThrow({
        where: { user_id: customer_user_id },
      })
      await prisma.appointment.create({
        data: {
          customer_id: customer.id,
          vehicle_license_plate: '30A99999',
          service_type_id: ids.service_type,
          dealership_id: ids.dealership,
          service_bay_id: ids.bay,
          technician_id: ids.technician,
          scheduled_start_at: new Date(`${date}T08:00:00+07:00`),
          scheduled_end_at: new Date(`${date}T09:00:00+07:00`),
          ...resources,
          ...times,
        },
      })
    }

    function request(date: string, time: string) {
      return post('customer', customer_user_id, {
        scheduled_date: date,
        scheduled_start_time: time,
      })
    }

    const unavailable = (missing: string) => ({
      status: 409,
      body: {
        error: {
          code: 'SLOT_UNAVAILABLE',
          message: `No ${missing} is available at that time`,
        },
      },
    })
    const passed = { status: 201 }

    it('says when only the service bay is missing', async () => {
      const date = bookableDate()
      await occupy(date, { technician_id: spare.technician })

      await expect(request(date, '08:30')).resolves.toMatchObject(
        unavailable('service bay'),
      )
    })

    it('says when only the technician is missing', async () => {
      const date = bookableDate()
      await occupy(date, { service_bay_id: await addSpareBay() })

      await expect(request(date, '08:30')).resolves.toMatchObject(
        unavailable('technician'),
      )
    })

    it('says when both are missing, but not back to back', async () => {
      const date = bookableDate()
      await occupy(date)

      await expect(request(date, '08:30')).resolves.toMatchObject(
        unavailable('service bay or technician'),
      )
      await expect(request(date, '09:00')).resolves.toMatchObject(passed)
    })

    it.each([
      ['completed early', { completed_at: '08:20' }],
      ['canceled', { canceled_at: '07:00' }],
    ])('frees both when the appointment is %s', async (_case, change) => {
      const date = bookableDate()
      const [[column, time]] = Object.entries(change) as [[string, string]]
      await occupy(date, {}, { [column]: new Date(`${date}T${time}:00+07:00`) })

      await expect(request(date, '08:30')).resolves.toMatchObject(passed)
    })

    // 2030-01-07 is a Monday. Only the clock the code reads is faked.
    const monday = '2030-01-07'
    const at = (time: string) => new Date(`${monday}T${time}:00+07:00`)
    function setNow(time: string) {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(at(time))
    }

    it.each([
      // now, still taken at, free again at
      ['09:10', '09:15', '09:30'],
      ['09:50', '10:00', '10:20'],
    ])(
      'keeps an overrunning job blocking when it is %s',
      async (now, taken, free) => {
        await occupy(monday, {}, { started_at: at('08:00') })
        setNow(now)

        await expect(request(monday, taken)).resolves.toMatchObject(
          unavailable('service bay or technician'),
        )
        await expect(request(monday, free)).resolves.toMatchObject(passed)
      },
    )

    it('does not treat a job that never started as running late', async () => {
      await occupy(monday)
      setNow('09:10')

      await expect(request(monday, '09:15')).resolves.toMatchObject(passed)
    })
  })

  describe('the dealership lock', () => {
    const sleep = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms))

    // Holds the lock in a separate transaction until release() is called.
    async function holdLock(dealership_id: number) {
      let release = () => {}
      let locked = () => {}
      const released = new Promise<void>((resolve) => (release = resolve))
      const acquired = new Promise<void>((resolve) => (locked = resolve))
      const transaction = getPrismaClient().$transaction(
        async (tx) => {
          await lockDealership(tx, dealership_id)
          locked()
          await released
        },
        { timeout: 20_000 },
      )
      await acquired

      return async () => {
        release()
        await transaction
      }
    }

    it('makes a booking wait until the lock is free', async () => {
      const release = await holdLock(ids.dealership)
      let answered = false
      const request = post('customer').then((response) => {
        answered = true
        return response
      })

      try {
        await sleep(500)
        expect(answered).toBe(false)
      } finally {
        await release()
      }
      await expect(request).resolves.toMatchObject({ status: 201 })
    })

    it('does not hold up another dealership, or a request that fails early', async () => {
      const release_other = await holdLock(missing_user_id)
      try {
        await expect(post('customer')).resolves.toMatchObject({ status: 201 })
      } finally {
        await release_other()
      }

      const release = await holdLock(ids.dealership)
      try {
        await expect(
          post('customer', customer_user_id, { scheduled_start_time: '06:00' }),
        ).resolves.toMatchObject({ status: 422 })
      } finally {
        await release()
      }
    })

    it('answers 503 when the wait outlasts the transaction', async () => {
      const release = await holdLock(ids.dealership)
      const request = post('customer')
      try {
        // Longer than Prisma's default transaction timeout of 5 seconds.
        await sleep(5_500)
      } finally {
        await release()
      }

      await expect(request).resolves.toMatchObject({
        status: 503,
        body: { error: { code: 'DATABASE_UNAVAILABLE' } },
      })
    }, 15_000)
  })
})
