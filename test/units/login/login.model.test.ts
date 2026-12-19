import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findUserForLogin } from '../../../src/models/user.model.js'

const { find_unique } = vi.hoisted(() => ({ find_unique: vi.fn() }))

vi.mock('../../../src/infra/prisma.js', () => ({
  getPrismaClient: () => ({ user: { findUnique: find_unique } }),
}))

const user = {
  id: 1,
  full_name: 'Demo Customer',
  phone_number: '01234567',
  password_hash: 'stored hash',
  customer: { id: 2 },
  admin: null,
  technician: null,
}

describe('login model', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('reads the credentials and profiles by phone number', async () => {
    find_unique.mockResolvedValueOnce(user)

    await expect(findUserForLogin(user.phone_number)).resolves.toBe(user)
    expect(find_unique).toHaveBeenCalledExactlyOnceWith({
      where: { phone_number: user.phone_number },
      select: {
        id: true,
        full_name: true,
        phone_number: true,
        password_hash: true,
        customer: { select: { id: true } },
        admin: { select: { id: true } },
        technician: { select: { id: true } },
      },
    })
  })

  it('returns null for an unknown phone number', async () => {
    find_unique.mockResolvedValueOnce(null)

    await expect(findUserForLogin('00000000')).resolves.toBeNull()
  })

  it('propagates query errors', async () => {
    const failure = new Error('Query failed')
    find_unique.mockRejectedValueOnce(failure)

    await expect(findUserForLogin(user.phone_number)).rejects.toBe(failure)
  })
})
