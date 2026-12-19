import type { Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import { RegistrationSchema } from '../../../src/lib/types/auth.type.js'
import { validateDto } from '../../../src/middlewares/validate.middleware.js'

const valid_body = {
  full_name: '  Demo Customer  ',
  phone_number: '01234567',
  password: ' demo pass ',
  confirm_password: ' demo pass ',
}

describe('registration DTO', () => {
  it('trims the name, preserves the phone and password, and removes the confirmation', () => {
    expect(RegistrationSchema.parse({ body: valid_body })).toEqual({
      body: {
        full_name: 'Demo Customer',
        phone_number: '01234567',
        password: ' demo pass ',
      },
    })
  })

  it.each([
    [7, false],
    [8, true],
    [14, true],
    [15, false],
  ])('validates a phone number with %i digits', (length, expected) => {
    const body = { ...valid_body, phone_number: '0'.repeat(length) }
    expect(RegistrationSchema.safeParse({ body }).success).toBe(expected)
  })

  it.each([
    [7, false],
    [8, true],
    [16, true],
    [17, false],
  ])('validates a password with %i characters', (length, expected) => {
    const password = 'a'.repeat(length)
    const body = { ...valid_body, password, confirm_password: password }
    expect(RegistrationSchema.safeParse({ body }).success).toBe(expected)
  })

  it.each([undefined, 'demo pass'])(
    'rejects a missing or nonmatching confirmation (%s)',
    (confirm_password) => {
      const result = RegistrationSchema.safeParse({
        body: { ...valid_body, confirm_password },
      })

      expect(result.success).toBe(false)
      expect(result.error?.issues[0].path).toEqual(['body', 'confirm_password'])
    },
  )

  it('sends a 400 error to middleware for an unexpected signup role', () => {
    const request = { body: { ...valid_body, role: 'admin' } } as Request
    const next = vi.fn()

    validateDto(RegistrationSchema)(request, {} as Response, next)

    expect(next).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        status_code: 400,
        error_code: 'VALIDATION_DTO_FAILED',
        details: expect.arrayContaining([expect.stringContaining('role')]),
      }),
    )
  })
})
