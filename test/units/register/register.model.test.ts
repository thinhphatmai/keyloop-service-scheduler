import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../src/infra/prisma-client/client.js'
import {
  createCustomerAccount,
  isPhoneRegistered,
} from '../../../src/models/user.model.js'

const { find_unique, create } = vi.hoisted(() => ({
  find_unique: vi.fn(),
  create: vi.fn(),
}))

vi.mock('../../../src/infra/prisma.js', () => ({
  getPrismaClient: () => ({
    user: { findUnique: find_unique },
    customer: { create },
  }),
}))

const user = {
  full_name: 'Demo Customer',
  phone_number: '01234567',
  password_hash: 'test hash',
}
const customer = {
  id: 2,
  user: { id: 1, full_name: user.full_name, phone_number: user.phone_number },
}

function uniqueViolation(index: string) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: Prisma.prismaVersion.client,
    meta: { driverAdapterError: { cause: { constraint: { index } } } },
  })
}

describe('registration model', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('uses the unique phone number to look up an account', async () => {
    find_unique.mockResolvedValueOnce({ id: 1 }).mockResolvedValueOnce(null)

    await expect(isPhoneRegistered(user.phone_number)).resolves.toBe(true)
    expect(find_unique).toHaveBeenCalledExactlyOnceWith({
      where: { phone_number: user.phone_number },
      select: { id: true },
    })
    await expect(isPhoneRegistered(user.phone_number)).resolves.toBe(false)
  })

  it('creates the user and customer in one Prisma nested write', async () => {
    create.mockResolvedValueOnce(customer)

    await expect(createCustomerAccount(user)).resolves.toEqual(customer)
    expect(create).toHaveBeenCalledExactlyOnceWith({
      data: { user: { create: user } },
      select: {
        id: true,
        user: { select: { id: true, full_name: true, phone_number: true } },
      },
    })
  })

  it('maps the phone uniqueness violation to a duplicate', async () => {
    create.mockRejectedValueOnce(uniqueViolation('users_phone_number_key'))

    await expect(createCustomerAccount(user)).resolves.toBeNull()
  })

  it('propagates other uniqueness violations', async () => {
    const failure = uniqueViolation('customers_user_id_key')
    create.mockRejectedValueOnce(failure)

    await expect(createCustomerAccount(user)).rejects.toBe(failure)
  })
})
