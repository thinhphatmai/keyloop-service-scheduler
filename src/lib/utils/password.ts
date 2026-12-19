import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto'

const max_memory = 64 * 1024 * 1024

function deriveKey(password: string, salt: Buffer, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, derivedKey) => {
      if (error) {
        reject(error)
        return
      }

      resolve(derivedKey)
    })
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const options = {
    cost: 32_768,
    blockSize: 8,
    parallelization: 3,
    maxmem: max_memory,
  }

  const hash = await deriveKey(password, salt, options)

  return [
    'scrypt',
    options.cost,
    options.blockSize,
    options.parallelization,
    salt.toString('base64url'),
    hash.toString('base64url'),
  ].join('$')
}

export async function verifyPassword(
  password: string,
  password_hash: string,
): Promise<boolean> {
  const [algorithm, cost, block_size, parallelization, salt, hash] =
    password_hash.split('$')
  if (algorithm !== 'scrypt' || !salt || !hash) return false

  const expected = Buffer.from(hash, 'base64url')
  const actual = await deriveKey(password, Buffer.from(salt, 'base64url'), {
    cost: Number(cost),
    blockSize: Number(block_size),
    parallelization: Number(parallelization),
    maxmem: max_memory,
  })

  return expected.length === actual.length && timingSafeEqual(actual, expected)
}
