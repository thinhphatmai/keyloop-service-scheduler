import { scryptSync } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  startRegistrationTestServer,
  withRegistrationFixture,
  withRejectedCustomerInsert,
} from './register.fixture.js'

describe('POST /api/auth/register', () => {
  let test_server: Awaited<ReturnType<typeof startRegistrationTestServer>>

  beforeAll(async () => {
    test_server = await startRegistrationTestServer()
  })

  afterAll(async () => {
    await test_server?.close()
  })

  it('stores a linked account and returns only public fields', async () => {
    const { prisma, register } = test_server
    await withRegistrationFixture(prisma, async (fixture) => {
      const response = await register(fixture)
      expect(response.status).toBe(201)

      const user = await prisma.user.findUniqueOrThrow({
        where: { phone_number: fixture.phone_number },
        include: { customer: true },
      })

      expect(user.customer).not.toBeNull()
      expect(await response.json()).toEqual({
        success: true,
        data: {
          user_id: user.id,
          customer_id: user.customer?.id,
          full_name: fixture.full_name,
          phone_number: fixture.phone_number,
        },
      })
      const [algorithm, cost, block_size, parallelization, salt, hash] =
        user.password_hash.split('$')
      expect(algorithm).toBe('scrypt')
      expect(
        scryptSync(fixture.password, Buffer.from(salt, 'base64url'), 32, {
          cost: Number(cost),
          blockSize: Number(block_size),
          parallelization: Number(parallelization),
          maxmem: 64 * 1024 * 1024,
        }).toString('base64url'),
      ).toBe(hash)
    })
  })

  it('allows only one concurrent registration for the same phone', async () => {
    const { prisma, register } = test_server
    await withRegistrationFixture(prisma, async (fixture) => {
      const responses = await Promise.all([
        register(fixture),
        register(fixture),
      ])
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409])
      const [created, conflict] = await Promise.all(
        responses
          .sort((left, right) => left.status - right.status)
          .map((response) => response.json()),
      )

      expect(conflict).toMatchObject({
        success: false,
        error: { code: 'ACCOUNT_CONFLICT' },
      })
      const accounts = await prisma.user.findMany({
        where: { phone_number: fixture.phone_number },
        include: { customer: { select: { id: true } } },
      })
      expect(accounts).toHaveLength(1)
      expect(accounts[0].customer).not.toBeNull()
      expect(created).toMatchObject({
        success: true,
        data: {
          user_id: accounts[0].id,
          customer_id: accounts[0].customer?.id,
        },
      })
    })
  })

  it('rolls back the user when the linked customer insert fails', async () => {
    const { prisma, register } = test_server
    await withRegistrationFixture(prisma, async (fixture) => {
      const log = vi.spyOn(console, 'error').mockImplementationOnce(() => {})
      try {
        await withRejectedCustomerInsert(
          prisma,
          fixture.phone_number,
          async () => {
            const response = await register(fixture)
            expect(response.status).toBe(500)
            expect(await response.json()).toEqual({
              success: false,
              error: {
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Internal server error',
              },
            })
            expect(log).toHaveBeenCalledExactlyOnceWith(
              expect.objectContaining({
                message: expect.stringContaining(
                  'Registration test rejected the customer insert',
                ),
              }),
            )
            await expect(
              prisma.user.findUnique({
                where: { phone_number: fixture.phone_number },
              }),
            ).resolves.toBeNull()
          },
        )
      } finally {
        log.mockRestore()
      }
    })
  })
})
