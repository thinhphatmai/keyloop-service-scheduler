import type { Request, Response } from 'express'
import type { AppointmentInput } from '../lib/types/appointment.type.js'
import type { AuthContext } from '../lib/types/auth.type.js'
import { successResponse } from '../lib/utils/response.js'
import { bookAppointment } from '../services/appointment.service.js'

export async function createAppointment(
  request: Request<Record<string, string>, unknown, AppointmentInput>,
  response: Response,
) {
  // The identity comes from the token, never from the body.
  const { user_id } = response.locals.auth as AuthContext
  const appointment = await bookAppointment(user_id, request.body)
  return successResponse(response, appointment, undefined, 201)
}
