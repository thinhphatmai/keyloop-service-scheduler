import { isDatabaseUnavailable } from '../infra/prisma.js'
import { AppError } from '../lib/types/app-error.type.js'
import { findDealerships, findServiceTypes } from '../models/catalog.model.js'

async function readCatalog<Result>(query: () => Promise<Result>) {
  try {
    return await query()
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      throw new AppError(
        'DATABASE_UNAVAILABLE',
        503,
        'Database is temporarily unavailable',
      )
    }

    throw error
  }
}

export function listDealerships() {
  return readCatalog(findDealerships)
}

export function listServiceTypes() {
  return readCatalog(findServiceTypes)
}
