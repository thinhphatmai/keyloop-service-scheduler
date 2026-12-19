import type { Request, Response } from 'express'
import type { RegistrationInput } from '../lib/types/auth.type.js'
import { successResponse } from '../lib/utils/response.js'
import { registerCustomer } from '../services/auth.service.js'

export async function register(
  request: Request<Record<string, string>, unknown, RegistrationInput>,
  response: Response,
) {
  const account = await registerCustomer(request.body)
  return successResponse(response, account, undefined, 201)
}
