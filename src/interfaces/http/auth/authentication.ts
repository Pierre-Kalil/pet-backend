import type { FastifyRequest } from 'fastify'

import type { AccountService } from '../../../application/account-service.js'
import { ApplicationError } from '../../../application/errors.js'
import type { Account } from '../../../domain/account.js'

export type AuthenticatedRequest = FastifyRequest & { account?: Account }

export const authenticateRequest = async (request: AuthenticatedRequest, service: AccountService): Promise<void> => {
  const authorization = request.headers.authorization
  if (authorization === undefined || !authorization.startsWith('Bearer ')) {
    throw new ApplicationError({
      code: 'AUTHENTICATION_ERROR',
      message: 'Sessão inválida ou expirada.',
    })
  }

  request.account = await service.authenticate(authorization.slice('Bearer '.length))
}

export const getAuthenticatedAccount = (request: AuthenticatedRequest): Account => {
  if (request.account === undefined) {
    throw new Error('A rota protegida deve executar a autenticação antes do handler.')
  }

  return request.account
}
