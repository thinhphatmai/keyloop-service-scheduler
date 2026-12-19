import { z } from 'zod'

const password_max_length = 16

const phone_number_field = z
  .string()
  .regex(/^[0-9]{8,14}$/, 'Phone number must contain 8 to 14 digits')

function passwordField(min_length: number) {
  return z.string().refine((password) => {
    const length = Array.from(password).length
    return length >= min_length && length <= password_max_length
  }, `Password must contain ${min_length} to ${password_max_length} characters`)
}

export const RegistrationSchema = z.object({
  body: z
    .strictObject({
      full_name: z
        .string()
        .trim()
        .refine((name) => {
          const length = Array.from(name).length
          return length >= 1 && length <= 64 && !name.includes('\0')
        }, 'Full name must contain 1 to 64 characters'),
      phone_number: phone_number_field,
      password: passwordField(8),
      confirm_password: z.string(),
    })
    .refine(({ password, confirm_password }) => password === confirm_password, {
      path: ['confirm_password'],
      message: 'Password confirmation must match the password',
    })
    .transform(({ full_name, phone_number, password }) => ({
      full_name,
      phone_number,
      password,
    })),
})

export const LoginSchema = z.object({
  body: z.strictObject({
    phone_number: phone_number_field,
    password: passwordField(1),
  }),
})

export type LoginInput = z.infer<typeof LoginSchema>['body']

export const user_roles = ['customer', 'admin', 'technician'] as const

export type UserRole = (typeof user_roles)[number]

export interface AuthContext {
  user_id: number
  roles: UserRole[]
}

export interface LoginResult {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  user: {
    user_id: number
    full_name: string
    phone_number: string
    roles: UserRole[]
  }
}

export type RegistrationInput = z.infer<typeof RegistrationSchema>['body']
