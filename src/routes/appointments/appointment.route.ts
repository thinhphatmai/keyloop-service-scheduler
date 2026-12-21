import { Router } from 'express'
import {
  createAppointment,
  markAppointmentCanceled,
  markAppointmentCompleted,
  markAppointmentCompletedByAdmin,
  markAppointmentStarted,
} from '../../controllers/appointment.controller.js'
import {
  AppointmentIdSchema,
  AppointmentSchema,
} from '../../lib/types/appointment.type.js'
import type { AuthContext } from '../../lib/types/auth.type.js'
import { createRateLimiter } from '../../middlewares/rate-limit.middleware.js'
import { requireAuth, requireRole } from '../../middlewares/auth.middleware.js'
import { logOptions } from '../../middlewares/request-log.middleware.js'
import { validateDto } from '../../middlewares/validate.middleware.js'

export const appointmentRouter = Router()

// Per customer, not per IP: many customers can share one network, and one
// customer can change address. The number is an assumption; it limits spam, not
// the number of slots someone can hold over time.
const bookingRateLimit = createRateLimiter(
  10,
  15 * 60 * 1000,
  (_request, response) => String((response.locals.auth as AuthContext).user_id),
)

appointmentRouter.patch(
  '/appointments/:appointment_id/start',
  logOptions({ include_input: true }),
  requireAuth,
  requireRole('technician'),
  validateDto(AppointmentIdSchema),
  markAppointmentStarted,
  /* #swagger.tags = ['Appointments']
     #swagger.summary = 'Start an assigned appointment as a technician'
     #swagger.description = 'The server records the actual start from the scheduled start until just before the scheduled end. A late start may delay later bookings. Send no request body. Repeating the request while the appointment is in progress returns the recorded time.'
     #swagger.security = [{ "bearerAuth": [] }]
     #swagger.parameters['appointment_id'] = { in: 'path', required: true, '@schema': { type: 'integer', minimum: 1, maximum: 2147483647 } }
     #swagger.responses[200] = {
       description: 'The recorded actual start in Asia/Ho_Chi_Minh.',
       content: { 'application/json': { example: { success: true, data: { id: 1, started_at: '2026-12-21T09:01:30+07:00' } } } }
     }
     #swagger.responses[400] = { description: 'Invalid appointment ID (VALIDATION_DTO_FAILED)' }
     #swagger.responses[401] = { description: 'Missing, invalid or expired access token (UNAUTHORIZED)' }
     #swagger.responses[403] = { description: 'The user is not a technician (FORBIDDEN)' }
     #swagger.responses[404] = { description: 'No appointment with this ID is assigned to this technician (APPOINTMENT_NOT_FOUND)' }
     #swagger.responses[409] = { description: 'Too early (APPOINTMENT_TOO_EARLY), at or after the scheduled end (APPOINTMENT_START_EXPIRED), canceled or completed (APPOINTMENT_NOT_STARTABLE), or an unfinished appointment holds the bay, technician or vehicle (APPOINTMENT_RESOURCES_BUSY)' }
     #swagger.responses[503] = { description: 'Database is temporarily unavailable (DATABASE_UNAVAILABLE)' }
  */
)

appointmentRouter.patch(
  '/appointments/:appointment_id/complete',
  logOptions({ include_input: true }),
  requireAuth,
  requireRole('technician'),
  validateDto(AppointmentIdSchema),
  markAppointmentCompleted,
  /* #swagger.tags = ['Appointments']
     #swagger.summary = 'Complete an assigned appointment as a technician'
     #swagger.description = 'The server records the actual completion of a started appointment, which releases its bay, technician and vehicle. Send no request body. Repeating the request returns the recorded time.'
     #swagger.security = [{ "bearerAuth": [] }]
     #swagger.parameters['appointment_id'] = { in: 'path', required: true, '@schema': { type: 'integer', minimum: 1, maximum: 2147483647 } }
     #swagger.responses[200] = {
       description: 'The recorded actual completion in Asia/Ho_Chi_Minh.',
       content: { 'application/json': { example: { success: true, data: { id: 1, completed_at: '2026-12-21T09:45:00+07:00' } } } }
     }
     #swagger.responses[400] = { description: 'Invalid appointment ID (VALIDATION_DTO_FAILED)' }
     #swagger.responses[401] = { description: 'Missing, invalid or expired access token (UNAUTHORIZED)' }
     #swagger.responses[403] = { description: 'The user is not a technician (FORBIDDEN)' }
     #swagger.responses[404] = { description: 'No appointment with this ID is assigned to this technician (APPOINTMENT_NOT_FOUND)' }
     #swagger.responses[409] = { description: 'Not started or canceled (APPOINTMENT_NOT_COMPLETABLE)' }
     #swagger.responses[503] = { description: 'Database is temporarily unavailable (DATABASE_UNAVAILABLE)' }
  */
)

appointmentRouter.patch(
  '/admin/appointments/:appointment_id/complete',
  logOptions({ include_input: true }),
  requireAuth,
  requireRole('admin'),
  validateDto(AppointmentIdSchema),
  markAppointmentCompletedByAdmin,
  /* #swagger.tags = ['Appointments']
     #swagger.summary = 'Close a started appointment as an admin'
     #swagger.description = 'For a job the assigned technician left open. Records the completion time, which releases the bay, technician and vehicle. Send no request body. Repeating the request returns the recorded time.'
     #swagger.security = [{ "bearerAuth": [] }]
     #swagger.parameters['appointment_id'] = { in: 'path', required: true, '@schema': { type: 'integer', minimum: 1, maximum: 2147483647 } }
     #swagger.responses[200] = {
       description: 'The recorded actual completion in Asia/Ho_Chi_Minh.',
       content: { 'application/json': { example: { success: true, data: { id: 1, completed_at: '2026-12-21T09:45:00+07:00' } } } }
     }
     #swagger.responses[400] = { description: 'Invalid appointment ID (VALIDATION_DTO_FAILED)' }
     #swagger.responses[401] = { description: 'Missing, invalid or expired access token (UNAUTHORIZED)' }
     #swagger.responses[403] = { description: 'The user is not an admin (FORBIDDEN)' }
     #swagger.responses[404] = { description: 'No appointment with this ID (APPOINTMENT_NOT_FOUND)' }
     #swagger.responses[409] = { description: 'Not started or canceled (APPOINTMENT_NOT_COMPLETABLE)' }
     #swagger.responses[503] = { description: 'Database is temporarily unavailable (DATABASE_UNAVAILABLE)' }
  */
)

appointmentRouter.patch(
  '/appointments/:appointment_id/cancel',
  logOptions({ include_input: true }),
  requireAuth,
  requireRole('customer'),
  validateDto(AppointmentIdSchema),
  markAppointmentCanceled,
  /* #swagger.tags = ['Appointments']
     #swagger.summary = 'Cancel your own appointment as a customer'
     #swagger.description = 'Allowed until just before the scheduled end while the job has not started. Releases the bay, technician and vehicle. It cannot be undone. Send no request body. Repeating the request returns the recorded time.'
     #swagger.security = [{ "bearerAuth": [] }]
     #swagger.parameters['appointment_id'] = { in: 'path', required: true, '@schema': { type: 'integer', minimum: 1, maximum: 2147483647 } }
     #swagger.responses[200] = {
       description: 'The recorded cancellation time in Asia/Ho_Chi_Minh.',
       content: { 'application/json': { example: { success: true, data: { id: 1, canceled_at: '2026-12-21T08:30:00+07:00' } } } }
     }
     #swagger.responses[400] = { description: 'Invalid appointment ID (VALIDATION_DTO_FAILED)' }
     #swagger.responses[401] = { description: 'Missing, invalid or expired access token (UNAUTHORIZED)' }
     #swagger.responses[403] = { description: 'The user is not a customer (FORBIDDEN)' }
     #swagger.responses[404] = { description: 'The customer has no appointment with this ID (APPOINTMENT_NOT_FOUND)' }
     #swagger.responses[409] = { description: 'Started, completed, or at or after the scheduled end (APPOINTMENT_NOT_CANCELABLE)' }
     #swagger.responses[503] = { description: 'Database is temporarily unavailable (DATABASE_UNAVAILABLE)' }
  */
)

appointmentRouter.post(
  '/appointments',
  logOptions({ include_input: true }),
  requireAuth,
  requireRole('customer'),
  validateDto(AppointmentSchema),
  // After validation, so that only well-formed requests are counted.
  bookingRateLimit,
  createAppointment,
  /* #swagger.tags = ['Appointments']
     #swagger.summary = 'Book a service appointment'
     #swagger.security = [{ "bearerAuth": [] }]
     #swagger.requestBody = {
       required: true,
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['dealership_id', 'service_type_id', 'vehicle_license_plate', 'scheduled_date', 'scheduled_start_time'],
             properties: {
               dealership_id: { type: 'integer', minimum: 1 },
               service_type_id: { type: 'integer', minimum: 1 },
               vehicle_license_plate: { type: 'string', maxLength: 32, description: 'Vietnamese plate' },
               scheduled_date: { type: 'string', format: 'date', description: 'Workshop date (Asia/Ho_Chi_Minh)' },
               scheduled_start_time: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$', description: 'Workshop time, HH:mm (Asia/Ho_Chi_Minh)' }
             }
           },
           example: {
             dealership_id: 1,
             service_type_id: 2,
             vehicle_license_plate: '51A-123.45',
             scheduled_date: '2026-12-21',
             scheduled_start_time: '09:00'
           }
         }
       }
     }
     #swagger.responses[201] = {
       description: 'The confirmed appointment. Times are in Asia/Ho_Chi_Minh.',
       content: {
         'application/json': {
           example: {
             success: true,
             data: {
               id: 1,
               dealership: { id: 1, name: 'Ben Thanh Service Center' },
               service_type: { id: 2, name: 'Oil Change', duration_minutes: 3 },
               vehicle_license_plate: '51A-123.45',
               service_bay: { id: 1, code: 'BAY-BT-01' },
               technician: { id: 1, full_name: 'Technician One' },
               scheduled_start_at: '2026-12-21T09:00:00+07:00',
               scheduled_end_at: '2026-12-21T09:03:00+07:00'
             }
           }
         }
       }
     }
     #swagger.responses[400] = { description: 'Invalid JSON or request body (VALIDATION_DTO_FAILED)' }
     #swagger.responses[401] = { description: 'Missing, invalid or expired access token (UNAUTHORIZED)' }
     #swagger.responses[403] = { description: 'The user is not a customer (FORBIDDEN)' }
     #swagger.responses[404] = { description: 'Unknown dealership or service type (DEALERSHIP_NOT_FOUND, SERVICE_TYPE_NOT_FOUND)' }
     #swagger.responses[429] = { description: 'More than 10 booking requests in 15 minutes (TOO_MANY_REQUESTS), with a Retry-After header' }
     #swagger.responses[503] = { description: 'Database is temporarily unavailable (DATABASE_UNAVAILABLE)' }
     #swagger.responses[409] = { description: 'The vehicle already has an appointment at that time (VEHICLE_ALREADY_BOOKED), or nothing is free (SLOT_UNAVAILABLE)' }
     #swagger.responses[422] = { description: 'The dealership cannot perform this service (SERVICE_NOT_OFFERED), or the appointment does not fit in the opening hours (OUTSIDE_WORKING_HOURS)' }
  */
)
