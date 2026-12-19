import { randomBytes, scrypt } from 'node:crypto'

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const options = {
    cost: 32_768,
    blockSize: 8,
    parallelization: 3,
    maxmem: 64 * 1024 * 1024,
  }

  const hash = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, derivedKey) => {
      if (error) {
        reject(error)
        return
      }

      resolve(derivedKey)
    })
  })

  return [
    'scrypt',
    options.cost,
    options.blockSize,
    options.parallelization,
    salt.toString('base64url'),
    hash.toString('base64url'),
  ].join('$')
}
