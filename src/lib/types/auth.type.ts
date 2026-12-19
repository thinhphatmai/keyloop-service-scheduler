import { z } from 'zod'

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
      phone_number: z
        .string()
        .regex(/^[0-9]{8,14}$/, 'Phone number must contain 8 to 14 digits'),
      password: z.string().refine((password) => {
        const length = Array.from(password).length
        return length >= 8 && length <= 16
      }, 'Password must contain 8 to 16 characters'),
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

export type RegistrationInput = z.infer<typeof RegistrationSchema>['body']
