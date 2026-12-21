import { randomUUID } from 'node:crypto'
import type { Request, RequestHandler, Response } from 'express'
import { toWorkshopIso } from '../lib/utils/workshop-time.js'

// Masked even where input logging is on, so a route that turns it on by mistake
// does not write secrets or personal data.
const sensitive_keys = [
  'password',
  'confirm_password',
  'phone_number',
  'vehicle_license_plate',
  'vehicle_license_plate_display',
]

// Works on a copy, so the body the request was handled with is never changed.
// A shallow copy is enough while bodies are flat.
function toInputForLog(body: object) {
  const input_for_log: Record<string, unknown> = { ...body }
  for (const [key, value] of Object.entries(input_for_log)) {
    if (sensitive_keys.includes(key)) input_for_log[key] = '***'
    else if (value instanceof Date) input_for_log[key] = toWorkshopIso(value)
  }
  return input_for_log
}

function writeLog(
  request: Request,
  response: Response,
  request_id: string,
  started_ms: number,
) {
  const status = response.statusCode
  const { auth, error_code, appointment_id, include_input, validated_params } =
    response.locals
  // Input that failed validation is never logged: it can hold anything.
  const log_input = include_input && response.locals.input_validated

  console.log(
    JSON.stringify({
      timestamp: toWorkshopIso(new Date()),
      level: status < 400 ? 'info' : status < 500 ? 'warn' : 'error',
      event: 'http_request',
      request_id,
      method: request.method,
      // Without the query string, and with ids replaced so that lines for one
      // endpoint group together.
      route: request.originalUrl
        .split('?')[0]
        .replace(/\/\d+(?=\/|$)/g, '/:id')
        .slice(0, 200),
      status,
      duration_ms: Math.round(performance.now() - started_ms),
      error_code,
      user_id: auth?.user_id,
      appointment_id,
      params: log_input ? validated_params : undefined,
      body: log_input && request.body ? toInputForLog(request.body) : undefined,
    }),
  )
}

// Writes one JSON line per request after the response has been sent. Mount it
// before the body parser, so that requests with invalid JSON are logged too.
export const requestLog: RequestHandler = (request, response, next) => {
  // Generated here, not taken from the client, so it cannot be forged.
  const request_id = randomUUID()
  const started_ms = performance.now()
  response.set('X-Request-Id', request_id)
  response.on('finish', () =>
    writeLog(request, response, request_id, started_ms),
  )
  next()
}

// Per-route settings for the line above. Input is left out unless asked for.
export function logOptions({ include_input = false } = {}): RequestHandler {
  return (_request, response, next) => {
    response.locals.include_input = include_input
    next()
  }
}
