import { isDatabaseUnavailable } from '../infra/prisma.js'
import { AppError } from '../lib/types/app-error.type.js'
import type { RegistrationInput } from '../lib/types/auth.type.js'
import { hashPassword } from '../lib/utils/password.js'
import {
  createCustomerAccount,
  isPhoneRegistered,
} from '../models/user.model.js'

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
