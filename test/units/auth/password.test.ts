import { describe, expect, it } from 'vitest'
import {
  hashPassword,
  verifyPassword,
} from '../../../src/lib/utils/password.js'

describe('password verification', () => {
  it('accepts only the password that produced the hash', async () => {
    const password_hash = await hashPassword('demo pass')

    await expect(verifyPassword('demo pass', password_hash)).resolves.toBe(true)
    await expect(verifyPassword('demo pasS', password_hash)).resolves.toBe(
      false,
    )
  })

  it.each(['', 'plain text', 'bcrypt$1$2$3$salt$hash'])(
    'rejects an unsupported hash %j',
    async (password_hash) => {
      await expect(verifyPassword('demo pass', password_hash)).resolves.toBe(
        false,
      )
    },
  )
})
