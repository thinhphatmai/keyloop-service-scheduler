import type { RequestHandler } from 'express'
import { AppError } from '../lib/types/app-error.type.js'
import type { AuthContext, UserRole } from '../lib/types/auth.type.js'
import { verifyAccessToken } from '../lib/utils/token.js'

export const requireAuth: RequestHandler = async (request, response, next) => {
  const [scheme, token, ...rest] =
    request.headers.authorization?.split(' ') ?? []
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0) {
    throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired access token')
  }

  const auth: AuthContext = await verifyAccessToken(token)
  response.locals.auth = auth
  next()
}

// Use after requireAuth. Passes when the user has any of the listed roles.
// Roles come from the token, so they can be stale until it expires.
export function requireRole(...allowed_roles: UserRole[]): RequestHandler {
  return (_request, response, next) => {
    const auth = response.locals.auth as AuthContext | undefined
    if (!auth) {
      throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired access token')
    }

    if (!auth.roles.some((role) => allowed_roles.includes(role))) {
      throw new AppError('FORBIDDEN', 403, 'You do not have access')
    }

    next()
  }
}
