import { Router } from 'express'
import { createAppointment } from '../../controllers/appointment.controller.js'
import { AppointmentSchema } from '../../lib/types/appointment.type.js'
import { requireAuth, requireRole } from '../../middlewares/auth.middleware.js'
import { validateDto } from '../../middlewares/validate.middleware.js'

export const appointmentRouter = Router()

appointmentRouter.post(
  '/appointments',
  requireAuth,
  requireRole('customer'),
  validateDto(AppointmentSchema),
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
     #swagger.responses[503] = { description: 'Database is temporarily unavailable (DATABASE_UNAVAILABLE)' }
     #swagger.responses[409] = { description: 'The vehicle already has an appointment at that time (VEHICLE_ALREADY_BOOKED), or nothing is free (SLOT_UNAVAILABLE)' }
     #swagger.responses[422] = { description: 'The dealership cannot perform this service (SERVICE_NOT_OFFERED), or the appointment does not fit in the opening hours (OUTSIDE_WORKING_HOURS)' }
  */
)
