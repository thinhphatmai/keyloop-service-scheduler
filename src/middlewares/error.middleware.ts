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

  // Read by the request log.
  res.locals.error_code =
    error instanceof AppError ? error.error_code : undefined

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
      res.locals.error_code = 'VALIDATION_ERROR'
      return failResponse(res, 'VALIDATION_ERROR', 'Invalid JSON body', 400)
    case 'entity.too.large':
      res.locals.error_code = 'PAYLOAD_TOO_LARGE'
      return failResponse(
        res,
        'PAYLOAD_TOO_LARGE',
        'Request body is too large',
        413,
      )
    case 'charset.unsupported':
    case 'encoding.unsupported':
      res.locals.error_code = 'UNSUPPORTED_MEDIA_TYPE'
      return failResponse(
        res,
        'UNSUPPORTED_MEDIA_TYPE',
        'Unsupported request body encoding',
        415,
      )
  }

  res.locals.error_code = 'INTERNAL_SERVER_ERROR'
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
