import { describe, expect, it } from 'vitest'
import { LoginSchema } from '../../../src/lib/types/auth.type.js'

const body = { phone_number: '01234567', password: 'demo pass' }

describe('login DTO', () => {
  it('accepts valid credentials unchanged', () => {
    expect(LoginSchema.parse({ body })).toEqual({ body })
  })

  it.each([
    ['a 14-digit phone number', { ...body, phone_number: '1'.repeat(14) }],
    ['a 1-character password', { ...body, password: 'x' }],
    ['a 16-character password', { ...body, password: 'x'.repeat(16) }],
  ])('accepts %s', (_case, valid_body) => {
    expect(LoginSchema.safeParse({ body: valid_body }).success).toBe(true)
  })

  it.each([
    ['a 7-digit phone number', { ...body, phone_number: '1'.repeat(7) }],
    ['a 15-digit phone number', { ...body, phone_number: '1'.repeat(15) }],
    ['a non-digit phone number', { ...body, phone_number: '0123456a' }],
    ['a numeric phone number', { ...body, phone_number: 12345678 }],
    ['an empty password', { ...body, password: '' }],
    ['a 17-character password', { ...body, password: 'x'.repeat(17) }],
    ['a missing password', { phone_number: body.phone_number }],
    ['an unknown field', { ...body, roles: ['admin'] }],
    ['no body', undefined],
  ])('rejects %s', (_case, invalid_body) => {
    expect(LoginSchema.safeParse({ body: invalid_body }).success).toBe(false)
  })
})
