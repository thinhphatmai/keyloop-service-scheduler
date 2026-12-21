import type { RequestHandler } from 'express'
import type { ZodType } from 'zod'
import { AppError } from '../lib/types/app-error.type.js'

export function validateDto(
  schema: ZodType<{ body?: unknown; params?: unknown }>,
): RequestHandler {
  return (request, response, next) => {
    const result = schema.safeParse({
      body: request.body,
      params: request.params,
    })

    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message)
      return next(
        new AppError(
          'VALIDATION_DTO_FAILED',
          400,
          messages.join(', '),
          messages,
        ),
      )
    }

    // Lets the request log record the input, which is now known to be clean.
    response.locals.input_validated = true
    if ('body' in result.data) request.body = result.data.body
    if ('params' in result.data) {
      response.locals.validated_params = result.data.params
    }
    return next()
  }
}
