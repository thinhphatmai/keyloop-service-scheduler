import { AppError } from '../lib/types/app-error.type.js'

// Placeholder until the booking rules are added one block at a time.
export async function bookAppointment(): Promise<never> {
  throw new AppError(
    'NOT_IMPLEMENTED',
    501,
    'Appointment booking is not available yet',
  )
}
