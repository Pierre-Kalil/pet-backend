import type { FastifyError, FastifyInstance } from 'fastify'

import { ApplicationError } from '../../application/errors.js'

type ErrorResponse = {
  code: string
  message: string
  details?: Array<{ field: string; message: string }>
  data?: Record<string, unknown>
}

const applicationErrorStatus: Record<ApplicationError['code'], number> = {
  AUTHENTICATION_ERROR: 401,
  AUTHORIZATION_ERROR: 403,
  CONFLICT_ERROR: 409,
  NOT_FOUND_ERROR: 404,
  OWNERSHIP_ERROR: 404,
  VALIDATION_ERROR: 422,
  PET_LIMIT_REACHED: 409,
  VERSION_CONFLICT: 409,
  MUTATION_INVALID: 422,
  CURSOR_INVALID: 400,
  SESSION_EXPIRED: 401,
  RESOURCE_ID_CONFLICT: 409,
}

const publicErrorMessages: Partial<Record<ApplicationError['code'], string>> = {
  PET_LIMIT_REACHED: 'O limite de pets ativos da conta foi atingido.',
  VERSION_CONFLICT: 'O recurso foi alterado em outro dispositivo.',
  MUTATION_INVALID: 'A operação de sincronização é inválida.',
  CURSOR_INVALID: 'O cursor de sincronização expirou; faça uma reconstrução completa.',
  SESSION_EXPIRED: 'A sessão expirou; faça login novamente.',
  RESOURCE_ID_CONFLICT: 'O identificador do recurso não pode ser usado.',
}

export const registerErrorHandler = (app: FastifyInstance): void => {
  app.setErrorHandler((error, request, reply) => {
    const mappedError = mapError(error)
    if (mappedError.statusCode >= 500) {
      request.log.error({ requestId: request.id, method: request.method, url: request.url }, 'Unexpected HTTP error')
    }
    reply.status(mappedError.statusCode).send(mappedError.body)
  })
}

export const mapError = (error: unknown): {
  body: ErrorResponse
  statusCode: number
} => {
  if (error instanceof ApplicationError) {
    const code = error.code === 'OWNERSHIP_ERROR' ? 'NOT_FOUND_ERROR' : error.code
    return {
      statusCode: applicationErrorStatus[error.code],
      body: {
        code,
        message: publicErrorMessages[error.code] ?? (code === 'NOT_FOUND_ERROR' ? 'Recurso não encontrado.' : error.message),
        ...(error.details.length > 0 ? { details: error.details } : {}),
        ...(Object.keys(error.context).length === 0 ? {} : { data: error.context }),
      },
    }
  }

  if (hasStatusCode(error, 413) || hasErrorCode(error, 'FST_REQ_FILE_TOO_LARGE') || hasErrorCode(error, 'FST_FILES_LIMIT')) {
    return {
      statusCode: 413,
      body: {
        code: 'VALIDATION_ERROR',
        message: 'A foto excede o tamanho máximo permitido.',
      },
    }
  }

  if (isValidationError(error)) {
    return {
      statusCode: 422,
      body: {
        code: 'VALIDATION_ERROR',
        message: 'Dados de entrada inválidos.',
        details: error.validation.map((issue) => ({
          field: String(issue.instancePath || issue.params.missingProperty || 'request'),
          message: issue.message ?? 'Valor inválido.',
        })),
      },
    }
  }

  if (hasStatusCode(error, 400)) {
    return {
      statusCode: 400,
      body: {
        code: 'BAD_REQUEST',
        message: 'Corpo da solicitação inválido.',
      },
    }
  }

  return {
    statusCode: 500,
    body: {
      code: 'INTERNAL_ERROR',
      message: 'Ocorreu um erro interno.',
    },
  }
}

const isValidationError = (error: unknown): error is FastifyError & { validation: NonNullable<FastifyError['validation']> } => {
  return typeof error === 'object' && error !== null && 'validation' in error && Array.isArray(error.validation)
}

const hasStatusCode = (error: unknown, statusCode: number): boolean => {
  return typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === statusCode
}

const hasErrorCode = (error: unknown, code: string): boolean => {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code
}
