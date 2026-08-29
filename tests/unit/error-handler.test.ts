import { describe, expect, it } from 'vitest'

import { ApplicationError } from '../../src/application/errors.js'
import { applicationErrorCodes } from '../../src/domain/errors.js'
import { mapError } from '../../src/interfaces/http/error-handler.js'

describe('mapError', () => {
  it('maps ownership errors to a non-disclosing not found response', () => {
    const result = mapError(
      new ApplicationError({
        code: 'OWNERSHIP_ERROR',
        message: 'Recurso não encontrado.',
      }),
    )

    expect(result).toEqual({
      statusCode: 404,
      body: {
        code: 'NOT_FOUND_ERROR',
        message: 'Recurso não encontrado.',
      },
    })
  })

  it('maps validation errors with safe field details', () => {
    const result = mapError(
      new ApplicationError({
        code: 'VALIDATION_ERROR',
        message: 'Dados de entrada inválidos.',
        details: [{ field: 'email', message: 'Informe um e-mail válido.' }],
      }),
    )

    expect(result).toEqual({
      statusCode: 422,
      body: {
        code: 'VALIDATION_ERROR',
        message: 'Dados de entrada inválidos.',
        details: [{ field: 'email', message: 'Informe um e-mail válido.' }],
      },
    })
  })

  it('does not expose unexpected error messages', () => {
    const result = mapError(new Error('database password is secret; access token is secret'))

    expect(result).toEqual({
      statusCode: 500,
      body: {
        code: 'INTERNAL_ERROR',
        message: 'Ocorreu um erro interno.',
      },
    })
  })

  it('maps every application error code to its documented status', () => {
    const expectedStatusCodes = {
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
    } as const

    applicationErrorCodes.forEach((code) => {
      const result = mapError(new ApplicationError({ code, message: 'Mensagem segura.' }))

      expect(result.statusCode).toBe(expectedStatusCodes[code])
      if (['PET_LIMIT_REACHED', 'VERSION_CONFLICT', 'MUTATION_INVALID', 'CURSOR_INVALID', 'SESSION_EXPIRED'].includes(code)) {
        expect(result.body.message).toEqual(expect.any(String))
      } else {
        expect(result.body.message).toBe(code === 'OWNERSHIP_ERROR' || code === 'NOT_FOUND_ERROR' ? 'Recurso não encontrado.' : 'Mensagem segura.')
      }
    })
  })

  it('maps synchronization errors to stable pt-BR public codes and messages', () => {
    const result = mapError(new ApplicationError({ code: 'VERSION_CONFLICT', message: 'internal version details' }))

    expect(result).toEqual({
      statusCode: 409,
      body: { code: 'VERSION_CONFLICT', message: 'O recurso foi alterado em outro dispositivo.' },
    })
  })
})
