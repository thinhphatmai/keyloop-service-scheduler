import type { Request, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../../src/lib/types/app-error.type.js'
import type { UserRole } from '../../../src/lib/types/auth.type.js'
import { verifyAccessToken } from '../../../src/lib/utils/token.js'
import {
  requireAuth,
  requireRole,
} from '../../../src/middlewares/auth.middleware.js'

vi.mock('../../../src/lib/utils/token.js', () => ({
  verifyAccessToken: vi.fn(),
}))

const verify_token = vi.mocked(verifyAccessToken)
const unauthorized = { status_code: 401, error_code: 'UNAUTHORIZED' }
const forbidden = { status_code: 403, error_code: 'FORBIDDEN' }

function authenticate(authorization?: string) {
  const request = { headers: { authorization } } as Request
  const response = { locals: {} } as Response
  const next = vi.fn()

  return {
    response,
    next,
    run: () => Promise.resolve(requireAuth(request, response, next)),
  }
}

function authorize(roles: UserRole[] | null, ...allowed_roles: UserRole[]) {
  const locals = roles ? { auth: { user_id: 1, roles } } : {}
  const next = vi.fn()

  return {
    next,
    run: () =>
      requireRole(...allowed_roles)(
        {} as Request,
        { locals } as unknown as Response,
        next,
      ),
  }
}

describe('requireAuth', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    verify_token.mockResolvedValue({ user_id: 1, roles: ['customer'] })
  })

  it.each(['Bearer test-token', 'bearer test-token'])(
    'stores the identity for the header %j',
    async (header) => {
      const { response, next, run } = authenticate(header)

      await run()

      expect(verify_token).toHaveBeenCalledExactlyOnceWith('test-token')
      expect(response.locals.auth).toEqual({
        user_id: 1,
        roles: ['customer'],
      })
      expect(next).toHaveBeenCalledExactlyOnceWith()
    },
  )

  it.each([
    undefined,
    '',
    'test-token',
    'Basic test-token',
    'Bearer',
    'Bearer ',
    'Bearer test-token extra',
  ])('rejects the header %j without verifying', async (header) => {
    const { next, run } = authenticate(header)

    await expect(run()).rejects.toMatchObject(unauthorized)
    expect(verify_token).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it('passes on the verification failure', async () => {
    const failure = new AppError('UNAUTHORIZED', 401, 'Invalid token')
    verify_token.mockRejectedValueOnce(failure)
    const { response, next, run } = authenticate('Bearer expired-token')

    await expect(run()).rejects.toBe(failure)
    expect(response.locals.auth).toBeUndefined()
    expect(next).not.toHaveBeenCalled()
  })
})

describe('requireRole', () => {
  it('allows a user holding one of the listed roles', () => {
    const { next, run } = authorize(['customer'], 'admin', 'customer')

    run()

    expect(next).toHaveBeenCalledExactlyOnceWith()
  })

  it.each([[['customer'] as UserRole[]], [[] as UserRole[]]])(
    'forbids a user with the roles %j',
    (roles) => {
      const { next, run } = authorize(roles, 'admin')

      expect(run).toThrow(expect.objectContaining(forbidden))
      expect(next).not.toHaveBeenCalled()
    },
  )

  it('rejects a request that skipped requireAuth', () => {
    const { next, run } = authorize(null, 'admin')

    expect(run).toThrow(expect.objectContaining(unauthorized))
    expect(next).not.toHaveBeenCalled()
  })
})
