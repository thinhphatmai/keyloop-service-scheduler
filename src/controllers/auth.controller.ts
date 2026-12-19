import type { Request, Response } from 'express'
import type { LoginInput, RegistrationInput } from '../lib/types/auth.type.js'
import { successResponse } from '../lib/utils/response.js'
import { loginUser, registerCustomer } from '../services/auth.service.js'

export async function register(
  request: Request<Record<string, string>, unknown, RegistrationInput>,
  response: Response,
) {
  const account = await registerCustomer(request.body)
  return successResponse(response, account, undefined, 201)
}

export async function login(
  request: Request<Record<string, string>, unknown, LoginInput>,
  response: Response,
) {
  const session = await loginUser(request.body, request.ip ?? 'unknown')
  response.set('Cache-Control', 'no-store')
  return successResponse(response, session)
}
