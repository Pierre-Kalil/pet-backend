export type ApplicationErrorCode =
  | 'AUTHENTICATION_ERROR'
  | 'AUTHORIZATION_ERROR'
  | 'CONFLICT_ERROR'
  | 'NOT_FOUND_ERROR'
  | 'OWNERSHIP_ERROR'
  | 'VALIDATION_ERROR'
  | 'PET_LIMIT_REACHED'
  | 'VERSION_CONFLICT'
  | 'MUTATION_INVALID'
  | 'CURSOR_INVALID'
  | 'SESSION_EXPIRED'
  | 'RESOURCE_ID_CONFLICT'

export type ValidationDetail = {
  field: string
  message: string
}

export class ApplicationError extends Error {
  public readonly code: ApplicationErrorCode
  public readonly details: ValidationDetail[]
  public readonly context: Record<string, unknown>

  public constructor({
    code,
    message,
    details = [],
    context = {},
  }: {
    code: ApplicationErrorCode
    message: string
    details?: ValidationDetail[]
    context?: Record<string, unknown>
  }) {
    super(message)
    this.code = code
    this.details = details
    this.context = context
  }
}
