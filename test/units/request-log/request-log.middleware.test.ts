import express from 'express'
import type { AddressInfo } from 'node:net'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  AppointmentIdSchema,
  AppointmentSchema,
} from '../../../src/lib/types/appointment.type.js'
import { errorHandler } from '../../../src/middlewares/error.middleware.js'
import {
  logOptions,
  requestLog,
} from '../../../src/middlewares/request-log.middleware.js'
import { validateDto } from '../../../src/middlewares/validate.middleware.js'

// The plate the handler saw, to check that masking did not change the request.
let handled_plate: string | undefined

const app = express()
app.use('/api', requestLog)
app.use(express.json())
app.post(
  '/api/appointments',
  logOptions({ include_input: true }),
  validateDto(AppointmentSchema),
  (request, response) => {
    handled_plate = request.body.vehicle_license_plate
    response.status(201).end()
  },
)
app.patch(
  '/api/appointments/:appointment_id/cancel',
  logOptions({ include_input: true }),
  validateDto(AppointmentIdSchema),
  (_request, response) => {
    response.end()
  },
)
app.post('/api/auth/login', (_request, response) => {
  response.end()
})
app.use(errorHandler)

const server = app.listen(0)
let base_url: string
const log = vi.spyOn(console, 'log')

const booking = {
  dealership_id: 1,
  service_type_id: 2,
  vehicle_license_plate: '51A-123.45',
  scheduled_date: '2026-12-22',
  scheduled_start_time: '09:00',
}

// Sends a request and returns the response with the one line logged for it.
async function send(method: string, path: string, body?: string) {
  const response = await fetch(base_url + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body,
  })
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1))
  const line = String(log.mock.calls[0]?.[0])
  return { response, line, entry: JSON.parse(line) }
}

beforeAll(() => {
  base_url = `http://localhost:${(server.address() as AddressInfo).port}`
})

beforeEach(() => {
  log.mockReset().mockImplementation(() => {})
  handled_plate = undefined
})

afterAll(() => {
  log.mockRestore()
  server.close()
})

describe('request log', () => {
  it('records the input with the plate masked, without changing the request', async () => {
    const { response, line, entry } = await send(
      'POST',
      '/api/appointments',
      JSON.stringify(booking),
    )

    expect(entry).toMatchObject({
      level: 'info',
      method: 'POST',
      route: '/api/appointments',
      status: 201,
      body: {
        dealership_id: 1,
        service_type_id: 2,
        vehicle_license_plate: '***',
        vehicle_license_plate_display: '***',
        scheduled_start_at: '2026-12-22T09:00:00+07:00',
      },
    })
    expect(entry.request_id).toBe(response.headers.get('x-request-id'))
    expect(line).not.toMatch(/51A/)
    expect(handled_plate).toBe('51A12345')
  })

  it('leaves the input out unless the route asks for it', async () => {
    const { line, entry } = await send(
      'POST',
      '/api/auth/login',
      '{"phone_number":"0900000001","password":"demo pass"}',
    )

    expect(entry).not.toHaveProperty('body')
    expect(line).not.toMatch(/0900000001|demo pass/)
  })

  it('leaves out input that failed validation', async () => {
    const { entry } = await send(
      'POST',
      '/api/appointments',
      JSON.stringify({ ...booking, dealership_id: 'x' }),
    )

    expect(entry).toMatchObject({
      level: 'warn',
      status: 400,
      error_code: 'VALIDATION_DTO_FAILED',
    })
    expect(entry).not.toHaveProperty('body')
  })

  it('logs a request whose JSON cannot be parsed', async () => {
    const { entry } = await send('POST', '/api/appointments', '{"oops"')

    expect(entry).toMatchObject({
      status: 400,
      error_code: 'VALIDATION_ERROR',
    })
    expect(entry).not.toHaveProperty('body')
  })

  it('records params and groups the route without ids or query', async () => {
    const { entry } = await send('PATCH', '/api/appointments/5/cancel?x=1')

    expect(entry).toMatchObject({
      route: '/api/appointments/:id/cancel',
      params: { appointment_id: 5 },
    })
  })
})
