import { isDatabaseUnavailable } from '../infra/prisma.js'
import { AppError } from '../lib/types/app-error.type.js'
import {
  user_roles,
  type LoginInput,
  type LoginResult,
  type RegistrationInput,
} from '../lib/types/auth.type.js'
import {
  clearLoginAttempts,
  releaseLoginAttempt,
  reserveLoginAttempt,
} from '../lib/utils/login-limiter.js'
import { hashPassword, verifyPassword } from '../lib/utils/password.js'
import {
  access_token_ttl_seconds,
  signAccessToken,
} from '../lib/utils/token.js'
import {
  createCustomerAccount,
  findUserForLogin,
  isPhoneRegistered,
} from '../models/user.model.js'

// Verified when the phone number is unknown, so both failures cost one scrypt run.
// The parameters must match the ones used by hashPassword.
const dummy_password_hash = `scrypt$32768$8$3$${'A'.repeat(22)}$${'A'.repeat(43)}`

function toServiceError(error: unknown) {
  if (isDatabaseUnavailable(error)) {
    return new AppError(
      'DATABASE_UNAVAILABLE',
      503,
      'Database is temporarily unavailable',
    )
  }

  return error
}

export async function registerCustomer({
  full_name,
  phone_number,
  password,
}: RegistrationInput) {
  try {
    const phone_is_registered = await isPhoneRegistered(phone_number)
    const customer = phone_is_registered
      ? null
      : await createCustomerAccount({
          full_name,
          phone_number,
          password_hash: await hashPassword(password),
        })

    if (!customer) {
      throw new AppError(
        'ACCOUNT_CONFLICT',
        409,
        'Unable to register with these details',
      )
    }

    return {
      user_id: customer.user.id,
      customer_id: customer.id,
      full_name: customer.user.full_name,
      phone_number: customer.user.phone_number,
    }
  } catch (error) {
    throw toServiceError(error)
  }
}

export async function loginUser(
  { phone_number, password }: LoginInput,
  client_ip: string,
): Promise<LoginResult> {
  // Keyed by both so that another client cannot lock the owner out.
  const attempt_key = `${client_ip}|${phone_number}`
  const retry_after = reserveLoginAttempt(attempt_key)
  if (retry_after !== null) {
    throw new AppError(
      'TOO_MANY_ATTEMPTS',
      429,
      'Too many login attempts. Try again later',
      undefined,
      { 'Retry-After': String(retry_after) },
    )
  }

  try {
    const user = await findUserForLogin(phone_number)
    const password_matches = await verifyPassword(
      password,
      user?.password_hash ?? dummy_password_hash,
    )

    if (!user || !password_matches) {
      throw new AppError(
        'INVALID_CREDENTIALS',
        401,
        'Wrong phone number or password',
      )
    }

    const profiles = {
      customer: user.customer,
      admin: user.admin,
      technician: user.technician,
    }
    const roles = user_roles.filter((role) => profiles[role] !== null)

    const access_token = await signAccessToken(user.id, roles)
    clearLoginAttempts(attempt_key)

    return {
      access_token,
      token_type: 'Bearer',
      expires_in: access_token_ttl_seconds,
      user: {
        user_id: user.id,
        full_name: user.full_name,
        phone_number: user.phone_number,
        roles,
      },
    }
  } catch (error) {
    if (!(
      error instanceof AppError && error.error_code === 'INVALID_CREDENTIALS'
    )) {
      releaseLoginAttempt(attempt_key)
    }

    throw toServiceError(error)
  }
}
