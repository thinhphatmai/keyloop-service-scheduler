import type { Request, Response } from 'express'
import type {
  AppointmentInput,
  AppointmentIdParams,
} from '../lib/types/appointment.type.js'
import type { AuthContext } from '../lib/types/auth.type.js'
import { successResponse } from '../lib/utils/response.js'
import {
  bookAppointment,
  cancelAppointment,
  completeAppointment,
  completeAppointmentAsAdmin,
  startAppointment,
} from '../services/appointment.service.js'

export async function createAppointment(
  request: Request<Record<string, string>, unknown, AppointmentInput>,
  response: Response,
) {
  // The identity comes from the token, never from the body.
  const { user_id } = response.locals.auth as AuthContext
  const appointment = await bookAppointment(user_id, request.body)
  // The new id is not in the request, so hand it to the request log.
  response.locals.appointment_id = appointment.id
  return successResponse(response, appointment, undefined, 201)
}

export async function markAppointmentStarted(
  _request: Request,
  response: Response<
    unknown,
    { auth: AuthContext; validated_params: AppointmentIdParams }
  >,
) {
  const { user_id } = response.locals.auth
  const { appointment_id } = response.locals.validated_params
  const appointment = await startAppointment(user_id, appointment_id)
  return successResponse(response, appointment)
}

export async function markAppointmentCompleted(
  _request: Request,
  response: Response<
    unknown,
    { auth: AuthContext; validated_params: AppointmentIdParams }
  >,
) {
  const { user_id } = response.locals.auth
  const { appointment_id } = response.locals.validated_params
  const appointment = await completeAppointment(user_id, appointment_id)
  return successResponse(response, appointment)
}

export async function markAppointmentCompletedByAdmin(
  _request: Request,
  response: Response<
    unknown,
    { auth: AuthContext; validated_params: AppointmentIdParams }
  >,
) {
  const { user_id } = response.locals.auth
  const { appointment_id } = response.locals.validated_params
  const appointment = await completeAppointmentAsAdmin(user_id, appointment_id)
  return successResponse(response, appointment)
}

export async function markAppointmentCanceled(
  _request: Request,
  response: Response<
    unknown,
    { auth: AuthContext; validated_params: AppointmentIdParams }
  >,
) {
  const { user_id } = response.locals.auth
  const { appointment_id } = response.locals.validated_params
  const appointment = await cancelAppointment(user_id, appointment_id)
  return successResponse(response, appointment)
}
