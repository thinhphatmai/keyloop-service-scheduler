import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../lib/types/app-error.type.js'
import { failResponse } from '../lib/utils/response.js'

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  if (res.headersSent) {
    return next(error)
  }

  if (error instanceof AppError) {
    res.set(error.headers ?? {})
    return failResponse(
      res,
      error.error_code,
      error.message,
      error.status_code,
      error.details,
    )
  }

  const parserError = error as { type?: string } | null | undefined
  switch (parserError?.type) {
    case 'entity.parse.failed':
      return failResponse(res, 'VALIDATION_ERROR', 'Invalid JSON body', 400)
    case 'entity.too.large':
      return failResponse(
        res,
        'PAYLOAD_TOO_LARGE',
        'Request body is too large',
        413,
      )
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return failResponse(
        res,
        'UNSUPPORTED_MEDIA_TYPE',
        'Unsupported request body encoding',
        415,
      )
  }

  console.error(error)

  if (process.env.NODE_ENV === 'development' && error instanceof Error) {
    return failResponse(
      res,
      'INTERNAL_SERVER_ERROR',
      error.message,
      500,
      error.stack,
    )
  }

  return failResponse(
    res,
    'INTERNAL_SERVER_ERROR',
    'Internal server error',
    500,
  )
}
