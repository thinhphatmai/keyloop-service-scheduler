export class AppError extends Error {
  constructor(
    public readonly error_code: string,
    public readonly status_code: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}
