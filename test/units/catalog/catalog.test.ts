import type { Request, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getDealerships,
  getServiceTypes,
} from '../../../src/controllers/catalog.controller.js'
import { Prisma } from '../../../src/infra/prisma-client/client.js'

const { find_dealerships, find_service_types } = vi.hoisted(() => ({
  find_dealerships: vi.fn(),
  find_service_types: vi.fn(),
}))

vi.mock('../../../src/infra/prisma.js', async (import_original) => ({
  ...(await import_original<typeof import('../../../src/infra/prisma.js')>()),
  getPrismaClient: () => ({
    dealership: { findMany: find_dealerships },
    serviceType: { findMany: find_service_types },
  }),
}))

const catalogs = [
  {
    name: 'dealerships',
    controller: getDealerships,
    query: find_dealerships,
    select: {
      id: true,
      name: true,
      address: true,
      zone: { select: { id: true, name: true } },
    },
    data: [
      {
        id: 1,
        name: 'Ben Thanh Service Center',
        address: '12 Sample Street, District 1',
        zone: { id: 1, name: 'District 1' },
      },
    ],
  },
  {
    name: 'service types',
    controller: getServiceTypes,
    query: find_service_types,
    select: { id: true, name: true, duration_minutes: true },
    data: [{ id: 1, name: 'Quick Inspection', duration_minutes: 2 }],
  },
]

describe.each(catalogs)(
  '$name catalog',
  ({ controller, query, select, data }) => {
    const request = {} as Request
    const json = vi.fn()
    const status = vi.fn(() => ({ json }))
    const response = { status } as unknown as Response

    beforeEach(() => {
      vi.clearAllMocks()
    })

    it('selects only public fields in ascending ID order and returns HTTP 200', async () => {
      query.mockResolvedValueOnce(data)

      await controller(request, response)

      expect(query).toHaveBeenCalledExactlyOnceWith({
        orderBy: { id: 'asc' },
        select,
      })
      expect(status).toHaveBeenCalledExactlyOnceWith(200)
      expect(json).toHaveBeenCalledExactlyOnceWith({ success: true, data })
    })

    it('returns HTTP 200 with an empty list when there are no entries', async () => {
      query.mockResolvedValueOnce([])

      await controller(request, response)

      expect(status).toHaveBeenCalledExactlyOnceWith(200)
      expect(json).toHaveBeenCalledExactlyOnceWith({ success: true, data: [] })
    })

    it('forwards a database connectivity error as an HTTP 503 AppError', async () => {
      query.mockRejectedValueOnce(
        new Prisma.PrismaClientInitializationError(
          'Internal connection details',
          Prisma.prismaVersion.client,
          'P1001',
        ),
      )

      await expect(controller(request, response)).rejects.toMatchObject({
        status_code: 503,
        error_code: 'DATABASE_UNAVAILABLE',
        message: 'Database is temporarily unavailable',
      })
    })

    it('forwards unexpected errors to the error middleware', async () => {
      const error = new Error('Unexpected query failure')
      query.mockRejectedValueOnce(error)

      await expect(controller(request, response)).rejects.toBe(error)
    })
  },
)
