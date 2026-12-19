import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../src/infra/prisma-client/client.js'
import { hashPassword } from '../../../src/lib/utils/password.js'
import {
  createCustomerAccount,
  isPhoneRegistered,
} from '../../../src/models/user.model.js'
import { registerCustomer } from '../../../src/services/auth.service.js'

vi.mock('../../../src/lib/utils/password.js', () => ({ hashPassword: vi.fn() }))
vi.mock('../../../src/models/user.model.js', () => ({
  createCustomerAccount: vi.fn(),
  isPhoneRegistered: vi.fn(),
}))

const input = {
  full_name: 'Demo Customer',
  phone_number: '01234567',
  password: 'demo pass',
}
const customer = {
  id: 2,
  user: { id: 1, full_name: input.full_name, phone_number: input.phone_number },
}
const phone_lookup = vi.mocked(isPhoneRegistered)
const hash_password = vi.mocked(hashPassword)
const create_account = vi.mocked(createCustomerAccount)

describe('registration service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    phone_lookup.mockResolvedValue(false)
    hash_password.mockResolvedValue('test hash')
    create_account.mockResolvedValue(customer)
  })

  it('passes the hash to the model and returns public account fields', async () => {
    await expect(registerCustomer(input)).resolves.toEqual({
      user_id: 1,
      customer_id: 2,
      full_name: input.full_name,
      phone_number: input.phone_number,
    })
    expect(phone_lookup).toHaveBeenCalledExactlyOnceWith(input.phone_number)
    expect(hash_password).toHaveBeenCalledExactlyOnceWith(input.password)
    expect(create_account).toHaveBeenCalledExactlyOnceWith({
      full_name: input.full_name,
      phone_number: input.phone_number,
      password_hash: 'test hash',
    })
  })

  it('returns 409 before hashing when the phone is already registered', async () => {
    phone_lookup.mockResolvedValueOnce(true)

    await expect(registerCustomer(input)).rejects.toMatchObject({
      status_code: 409,
      error_code: 'ACCOUNT_CONFLICT',
    })
    expect(hash_password).not.toHaveBeenCalled()
    expect(create_account).not.toHaveBeenCalled()
  })

  it('returns 409 when the model detects a duplicate at write time', async () => {
    create_account.mockResolvedValueOnce(null)

    await expect(registerCustomer(input)).rejects.toMatchObject({
      status_code: 409,
      error_code: 'ACCOUNT_CONFLICT',
    })
    expect(create_account).toHaveBeenCalledTimes(1)
  })

  it('returns 503 when the database cannot be reached during lookup', async () => {
    phone_lookup.mockRejectedValueOnce(
      new Prisma.PrismaClientInitializationError(
        'Internal connection details',
        Prisma.prismaVersion.client,
        'P1001',
      ),
    )

    await expect(registerCustomer(input)).rejects.toMatchObject({
      status_code: 503,
      error_code: 'DATABASE_UNAVAILABLE',
      message: 'Database is temporarily unavailable',
    })
    expect(create_account).not.toHaveBeenCalled()
  })

  it('returns 503 when the connection pool times out during the write', async () => {
    create_account.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Internal pool details', {
        code: 'P2024',
        clientVersion: Prisma.prismaVersion.client,
      }),
    )

    await expect(registerCustomer(input)).rejects.toMatchObject({
      status_code: 503,
      error_code: 'DATABASE_UNAVAILABLE',
      message: 'Database is temporarily unavailable',
    })
  })

  it('propagates unexpected write errors', async () => {
    const failure = new Error('Unexpected write failure')
    create_account.mockRejectedValueOnce(failure)

    await expect(registerCustomer(input)).rejects.toBe(failure)
  })
})
