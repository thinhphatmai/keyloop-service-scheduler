export interface PaginationMeta {
  total: number
  page: number
  limit: number
}

export interface ApiSuccess<TData> {
  success: true
  data: TData
  message?: string
  meta?: PaginationMeta
}

export interface ApiError<TDetails = unknown> {
  success: false
  error: {
    code: string
    message: string
    details?: TDetails
  }
}

export type ApiResponse<TData, TDetails = unknown> =
  | ApiSuccess<TData>
  | ApiError<TDetails>
