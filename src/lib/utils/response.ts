import type { Response } from 'express'
import type {
  ApiError,
  ApiSuccess,
  PaginationMeta,
} from '../types/api-response.type.js'

export function successResponse<TData>(
  res: Response,
  data: TData,
  message?: string,
  statusCode = 200,
  meta?: PaginationMeta,
) {
  if (statusCode === 204) {
    return res.status(statusCode).end()
  }

  const payload: ApiSuccess<TData> = { success: true, data, message, meta }
  return res.status(statusCode).json(payload)
}

export function failResponse<TDetails>(
  res: Response,
  errorCode: string,
  errorMessage: string,
  statusCode = 400,
  details?: TDetails,
) {
  const payload: ApiError<TDetails> = {
    success: false,
    error: { code: errorCode, message: errorMessage, details },
  }
  return res.status(statusCode).json(payload)
}
