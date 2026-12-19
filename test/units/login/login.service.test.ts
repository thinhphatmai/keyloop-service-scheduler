import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../src/infra/prisma-client/client.js'
import {
  login_window_ms,
  max_login_attempts,
} from '../../../src/lib/utils/login-limiter.js'
import { verifyPassword } from '../../../src/lib/utils/password.js'
import { signAccessToken } from '../../../src/lib/utils/token.js'
import { findUserForLogin } from '../../../src/models/user.model.js'
import { loginUser } from '../../../src/services/auth.service.js'

vi.mock('../../../src/lib/utils/password.js', () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}))
vi.mock('../../../src/lib/utils/token.js', () => ({
  access_token_ttl_seconds: 3600,
  signAccessToken: vi.fn(),
}))
vi.mock('../../../src/models/user.model.js', () => ({
  findUserForLogin: vi.fn(),
}))

const input = { phone_number: '01234567', password: 'demo pass' }
const user = {
  id: 1,
  full_name: 'Demo Customer',
  phone_number: input.phone_number,
  password_hash: 'stored hash',
  customer: { id: 2 },
  admin: null,
  technician: null,
}
const find_user = vi.mocked(findUserForLogin)
const verify_password = vi.mocked(verifyPassword)
const sign_token = vi.mocked(signAccessToken)

const invalid_credentials = {
  status_code: 401,
  error_code: 'INVALID_CREDENTIALS',
}
const too_many_attempts = { status_code: 429, error_code: 'TOO_MANY_ATTEMPTS' }

// The limiter keeps state in the module, so each test uses its own client.
let client_count = 0
let client_ip = ''

async function failAttempts(count: number) {
  verify_password.mockResolvedValue(false)
  for (let attempt = 0; attempt < count; attempt += 1) {
    await expect(loginUser(input, client_ip)).rejects.toMatchObject(
      invalid_credentials,
    )
  }
  verify_password.mockResolvedValue(true)
}

describe('login service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    client_count += 1
    client_ip = `10.0.0.${client_count}`
    find_user.mockResolvedValue(user)
    verify_password.mockResolvedValue(true)
    sign_token.mockResolvedValue('test token')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns a token and public fields', async () => {
    await expect(loginUser(input, client_ip)).resolves.toEqual({
      access_token: 'test token',
      token_type: 'Bearer',
      expires_in: 3600,
      user: {
        user_id: 1,
        full_name: user.full_name,
        phone_number: user.phone_number,
        roles: ['customer'],
      },
    })
    expect(find_user).toHaveBeenCalledExactlyOnceWith(input.phone_number)
    expect(verify_password).toHaveBeenCalledExactlyOnceWith(
      input.password,
      user.password_hash,
    )
    expect(sign_token).toHaveBeenCalledExactlyOnceWith(1, ['customer'])
  })

  it.each([
    [{ customer: null, admin: null, technician: null }, []],
    [
      { customer: { id: 2 }, admin: { id: 3 }, technician: { id: 4 } },
      ['customer', 'admin', 'technician'],
    ],
  ])('derives the roles from the profiles %j', async (profiles, roles) => {
    find_user.mockResolvedValueOnce({ ...user, ...profiles })

    await loginUser(input, client_ip)

    expect(sign_token).toHaveBeenCalledExactlyOnceWith(1, roles)
  })

  it('rejects a wrong password without signing a token', async () => {
    verify_password.mockResolvedValueOnce(false)

    await expect(loginUser(input, client_ip)).rejects.toMatchObject(
      invalid_credentials,
    )
    expect(sign_token).not.toHaveBeenCalled()
  })

  it('verifies a dummy hash for an unknown phone number', async () => {
    find_user.mockResolvedValueOnce(null)

    // Rejected even if the dummy hash were to verify.
    await expect(loginUser(input, client_ip)).rejects.toMatchObject(
      invalid_credentials,
    )
    expect(sign_token).not.toHaveBeenCalled()

    const dummy_hash = verify_password.mock.calls[0][1]
    expect(dummy_hash).toMatch(/^scrypt\$32768\$8\$3\$/)

    // The real function must accept the format and do the work.
    const actual = await vi.importActual<
      typeof import('../../../src/lib/utils/password.js')
    >('../../../src/lib/utils/password.js')
    await expect(
      actual.verifyPassword(input.password, dummy_hash),
    ).resolves.toBe(false)
  })

  it('blocks a client after too many failures, even with the right password', async () => {
    await failAttempts(max_login_attempts)
    find_user.mockClear()

    await expect(loginUser(input, client_ip)).rejects.toMatchObject({
      ...too_many_attempts,
      headers: { 'Retry-After': expect.stringMatching(/^[0-9]+$/) },
    })
    expect(find_user).not.toHaveBeenCalled()
  })

  it('does not block the same phone number from another client', async () => {
    await failAttempts(max_login_attempts)

    await expect(loginUser(input, `${client_ip}-other`)).resolves.toMatchObject(
      { access_token: 'test token' },
    )
  })

  it('counts parallel attempts before checking the password', async () => {
    verify_password.mockResolvedValue(false)

    const results = await Promise.allSettled(
      Array.from({ length: max_login_attempts + 3 }, () =>
        loginUser(input, client_ip),
      ),
    )

    expect(verify_password).toHaveBeenCalledTimes(max_login_attempts)
    expect(
      results.filter(
        (result) =>
          result.status === 'rejected' && result.reason.status_code === 429,
      ),
    ).toHaveLength(3)
  })

  it('clears the failures after a successful login', async () => {
    await failAttempts(max_login_attempts - 1)
    await loginUser(input, client_ip)

    await failAttempts(max_login_attempts)
  })

  it('allows attempts again when the window has passed', async () => {
    vi.useFakeTimers()
    await failAttempts(max_login_attempts)
    vi.advanceTimersByTime(login_window_ms)

    await expect(loginUser(input, client_ip)).resolves.toMatchObject({
      access_token: 'test token',
    })
  })

  it('returns 503 and does not count an attempt when the database is down', async () => {
    find_user.mockRejectedValue(
      new Prisma.PrismaClientInitializationError(
        'Internal connection details',
        Prisma.prismaVersion.client,
        'P1001',
      ),
    )

    for (let attempt = 0; attempt <= max_login_attempts; attempt += 1) {
      await expect(loginUser(input, client_ip)).rejects.toMatchObject({
        status_code: 503,
        error_code: 'DATABASE_UNAVAILABLE',
      })
    }
  })

  it('propagates unexpected errors', async () => {
    const failure = new Error('Signing failed')
    sign_token.mockRejectedValueOnce(failure)

    await expect(loginUser(input, client_ip)).rejects.toBe(failure)
  })
})
