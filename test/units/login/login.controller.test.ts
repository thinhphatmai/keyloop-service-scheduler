import type { Request, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '../../../src/controllers/auth.controller.js'
import type {
  LoginInput,
  LoginResult,
} from '../../../src/lib/types/auth.type.js'
import { loginUser } from '../../../src/services/auth.service.js'

vi.mock('../../../src/services/auth.service.js', () => ({
  loginUser: vi.fn(),
  registerCustomer: vi.fn(),
}))

const body: LoginInput = { phone_number: '01234567', password: 'demo pass' }
const session: LoginResult = {
  access_token: 'test token',
  token_type: 'Bearer',
  expires_in: 3600,
  user: {
    user_id: 1,
    full_name: 'Demo Customer',
    phone_number: body.phone_number,
    roles: ['customer'],
  },
}

function createRequest(ip: string | undefined) {
  return { body, ip } as Request<Record<string, string>, unknown, LoginInput>
}

function createResponse() {
  return {
    set: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  }
}

describe('login controller', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('returns the session in an uncacheable HTTP 200 response', async () => {
    vi.mocked(loginUser).mockResolvedValueOnce(session)
    const response = createResponse()

    await login(createRequest('10.0.0.1'), response as unknown as Response)

    expect(loginUser).toHaveBeenCalledExactlyOnceWith(body, '10.0.0.1')
    expect(response.set).toHaveBeenCalledExactlyOnceWith(
      'Cache-Control',
      'no-store',
    )
    expect(response.status).toHaveBeenCalledExactlyOnceWith(200)
    expect(response.json).toHaveBeenCalledExactlyOnceWith({
      success: true,
      data: session,
      message: undefined,
      meta: undefined,
    })
  })

  it('passes a placeholder when the client IP is unknown', async () => {
    vi.mocked(loginUser).mockResolvedValueOnce(session)
    const response = createResponse()

    await login(createRequest(undefined), response as unknown as Response)

    expect(loginUser).toHaveBeenCalledExactlyOnceWith(body, 'unknown')
  })

  it('does not send a response if the service throws', async () => {
    const failure = new Error('Login failed')
    vi.mocked(loginUser).mockRejectedValueOnce(failure)
    const response = createResponse()

    await expect(
      login(createRequest('10.0.0.1'), response as unknown as Response),
    ).rejects.toBe(failure)
    expect(response.status).not.toHaveBeenCalled()
    expect(response.json).not.toHaveBeenCalled()
  })
})
