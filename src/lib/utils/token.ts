import { jwtVerify, SignJWT } from 'jose'
import { env } from '../../config/env.js'
import { AppError } from '../types/app-error.type.js'
import { user_roles, type UserRole } from '../types/auth.type.js'

export const access_token_ttl_seconds = 60 * 60

function getSecret() {
  if (!env.jwt_secret || env.jwt_secret.length < 32) {
    throw new AppError(
      'AUTH_UNAVAILABLE',
      503,
      'Authentication is not configured',
    )
  }

  return new TextEncoder().encode(env.jwt_secret)
}

export async function signAccessToken(
  user_id: number,
  roles: UserRole[],
): Promise<string> {
  const secret = getSecret()
  const issued_at = Math.floor(Date.now() / 1000)

  return new SignJWT({ roles })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user_id))
    .setIssuedAt(issued_at)
    .setExpirationTime(issued_at + access_token_ttl_seconds)
    .sign(secret)
}

export async function verifyAccessToken(token: string) {
  const secret = getSecret()

  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'exp'],
    })
    const user_id = Number(payload.sub)
    const { roles } = payload

    if (
      Number.isInteger(user_id) &&
      user_id > 0 &&
      Array.isArray(roles) &&
      roles.every((role): role is UserRole => user_roles.includes(role))
    ) {
      return { user_id, roles }
    }
  } catch {
    // Every verification failure gets the same response below.
  }

  throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired access token')
}
