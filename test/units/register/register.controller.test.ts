import type { Request, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { register } from '../../../src/controllers/auth.controller.js'
import type { RegistrationInput } from '../../../src/lib/types/auth.type.js'
import { registerCustomer } from '../../../src/services/auth.service.js'

vi.mock('../../../src/services/auth.service.js', () => ({
  registerCustomer: vi.fn(),
}))

const body: RegistrationInput = {
  full_name: 'Demo Customer',
  phone_number: '01234567',
  password: 'demo pass',
}
const account = {
  user_id: 1,
  customer_id: 2,
  full_name: body.full_name,
  phone_number: body.phone_number,
}
const request = { body } as Request<
  Record<string, string>,
  unknown,
  RegistrationInput
>

describe('registration controller', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('returns the public account in the shared HTTP 201 response', async () => {
    vi.mocked(registerCustomer).mockResolvedValueOnce(account)
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn() }

    await register(request, response as unknown as Response)

    expect(registerCustomer).toHaveBeenCalledExactlyOnceWith(body)
    expect(response.status).toHaveBeenCalledExactlyOnceWith(201)
    expect(response.json).toHaveBeenCalledExactlyOnceWith({
      success: true,
      data: account,
      message: undefined,
      meta: undefined,
    })
  })

  it('does not send a response if the service throws', async () => {
    const failure = new Error('Write failed')
    vi.mocked(registerCustomer).mockRejectedValueOnce(failure)
    const response = { status: vi.fn(), json: vi.fn() }

    await expect(
      register(request, response as unknown as Response),
    ).rejects.toBe(failure)
    expect(response.status).not.toHaveBeenCalled()
    expect(response.json).not.toHaveBeenCalled()
  })
})
