import { z } from 'zod'
import { fromWorkshopTime } from '../utils/workshop-time.js'

// The messages name the field because the error response carries only messages.
function idField(name: string) {
  const message = `${name} must be a positive integer`
  // The upper bound is the largest value the database column holds.
  return z.int(message).positive(message).max(2_147_483_647, message)
}

const plate_message =
  'vehicle_license_plate must be a Vietnamese plate, for example 51A-123.45'

// Produces the plate to echo back and the plate to store. Only the stored form
// drops separators, so that one vehicle cannot be booked twice by retyping it.
const plate_field = z
  .string(plate_message)
  .max(32, plate_message)
  .transform((plate) => {
    const display = plate.trim().replace(/\s+/g, ' ').toUpperCase()
    return { display, stored: display.replace(/[ .-]/g, '') }
  })
  .refine(
    ({ stored }) => /^\d{2}[A-Z][A-Z0-9]?\d{4,5}$/.test(stored),
    plate_message,
  )

// Both are wall-clock values in the workshop time zone, so there is no offset.
const date_field = z.iso.date(
  'scheduled_date must be a real date in YYYY-MM-DD format',
)

const start_time_message = 'scheduled_start_time must be a time in HH:mm format'

const start_time_field = z
  .string(start_time_message)
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, start_time_message)

export const AppointmentSchema = z.object({
  body: z
    .object(
      {
        dealership_id: idField('dealership_id'),
        service_type_id: idField('service_type_id'),
        vehicle_license_plate: plate_field,
        scheduled_date: date_field,
        scheduled_start_time: start_time_field,
      },
      'Request body must be a JSON object',
    )
    .transform(
      ({
        vehicle_license_plate,
        scheduled_date,
        scheduled_start_time,
        ...body
      }) => ({
        ...body,
        vehicle_license_plate: vehicle_license_plate.stored,
        vehicle_license_plate_display: vehicle_license_plate.display,
        scheduled_start_at: fromWorkshopTime(
          scheduled_date,
          scheduled_start_time,
        ),
      }),
    ),
})

export type AppointmentInput = z.infer<typeof AppointmentSchema>['body']

export const AppointmentIdSchema = z.object({
  params: z.object({
    appointment_id: z
      .string()
      .regex(/^\d+$/, 'appointment_id must be a positive integer')
      .transform(Number)
      .pipe(idField('appointment_id')),
  }),
})

export type AppointmentIdParams = z.infer<typeof AppointmentIdSchema>['params']
