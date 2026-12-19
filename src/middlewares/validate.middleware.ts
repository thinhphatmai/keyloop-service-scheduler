import type { RequestHandler } from 'express'
import type { ZodType } from 'zod'
import { AppError } from '../lib/types/app-error.type.js'

export function validateDto(
  schema: ZodType<{ body: unknown }>,
): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse({ body: request.body })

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

    request.body = result.data.body
    return next()
  }
}
