import { PrismaPg } from '@prisma/adapter-pg'
import { env } from '../config/env.js'
import { AppError } from '../lib/types/app-error.type.js'
import { Prisma, PrismaClient } from './prisma-client/client.js'

let prisma: PrismaClient | undefined

export function getPrismaClient(): PrismaClient {
  if (!env.database_url) {
    throw new AppError(
      'DATABASE_UNAVAILABLE',
      503,
      'Database connection is not configured',
    )
  }

  prisma ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.database_url }),
  })
  return prisma
}

export function isDatabaseUnavailable(error: unknown): boolean {
  let code: string | undefined

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    code = error.code
  } else if (error instanceof Prisma.PrismaClientInitializationError) {
    code = error.errorCode
  }

  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1017' ||
    code === 'P2024' ||
    code === 'P2037'
  )
}
