import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import express from 'express'
import { app } from '../src/app.js'
import { AppError } from '../src/lib/types/app-error.type.js'
import { errorHandler } from '../src/middlewares/error.middleware.js'

test('JSON responses follow the API contract', async (t) => {
  const fixture = express()
  fixture.get('/business-error', async () => {
    throw new AppError(
      'BOOKING_UNAVAILABLE',
      409,
      'Requested time unavailable',
      {
        suggested_start: '2026-12-19T02:00:00.000Z',
      },
    )
  })
  fixture.get('/unexpected-error', async () => {
    throw new Error('Internal test detail')
  })
  fixture.use(app)
  fixture.use(errorHandler)

  const server = fixture.listen(0, '127.0.0.1')
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  )
  await once(server, 'listening')
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  await t.test(
    'health responds with data, a timestamp and a message',
    async () => {
      const response = await fetch(`${url}/health`)
      assert.equal(response.status, 200)
      const payload = await response.json()
      assert.match(
        payload.data.timestamp,
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/,
      )
      assert.ok(
        Math.abs(Date.now() - Date.parse(payload.data.timestamp)) < 5_000,
      )
      assert.deepEqual(payload, {
        success: true,
        data: { status: 'ok', timestamp: payload.data.timestamp },
        message: 'API is running',
      })
    },
  )

  await t.test(
    'an async business error preserves its status, code and public details',
    async () => {
      const response = await fetch(`${url}/business-error`)
      assert.equal(response.status, 409)
      assert.deepEqual(await response.json(), {
        success: false,
        error: {
          code: 'BOOKING_UNAVAILABLE',
          message: 'Requested time unavailable',
          details: { suggested_start: '2026-12-19T02:00:00.000Z' },
        },
      })
    },
  )

  await t.test(
    'malformed and oversized JSON receive explicit client errors',
    async () => {
      const headers = { 'Content-Type': 'application/json' }
      const malformed = await fetch(`${url}/health`, {
        method: 'POST',
        headers,
        body: '{',
      })
      assert.equal(malformed.status, 400)
      assert.deepEqual(await malformed.json(), {
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid JSON body' },
      })

      const oversized = await fetch(`${url}/health`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ value: 'x'.repeat(110 * 1024) }),
      })
      assert.equal(oversized.status, 413)
      assert.deepEqual(await oversized.json(), {
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body is too large',
        },
      })
    },
  )

  await t.test('an unknown route returns a JSON 404', async () => {
    const response = await fetch(`${url}/missing`)
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), {
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    })
  })

  await t.test(
    'unexpected errors do not expose internal details in production',
    async (testContext) => {
      const originalEnv = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'
      testContext.after(() => {
        if (originalEnv === undefined) {
          delete process.env.NODE_ENV
        } else {
          process.env.NODE_ENV = originalEnv
        }
      })
      testContext.mock.method(console, 'error', () => {})

      const response = await fetch(`${url}/unexpected-error`)
      assert.equal(response.status, 500)
      assert.deepEqual(await response.json(), {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        },
      })
    },
  )
})
