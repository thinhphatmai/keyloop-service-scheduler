import type { Request, Response } from 'express'
import { bookAppointment } from '../services/appointment.service.js'

export async function createAppointment(
  _request: Request,
  _response: Response,
) {
  await bookAppointment()
}
