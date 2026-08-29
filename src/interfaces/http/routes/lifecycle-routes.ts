import type { FastifyPluginAsync } from 'fastify'

import type { AccountLifecycleService } from '../../../application/account-lifecycle-service.js'
import type { AccountService } from '../../../application/account-service.js'
import { authenticateRequest, getAuthenticatedAccount, type AuthenticatedRequest } from '../auth/authentication.js'
import { errorResponses } from '../schemas/api-schemas.js'

type DeleteAccountBody = { confirmation: string }

const protectedRoute = { security: [{ bearerAuth: [] }], response: errorResponses } as const

export const createLifecycleRoutes = (accounts: AccountService, lifecycle: AccountLifecycleService): FastifyPluginAsync => async (app) => {
  app.delete<{ Body: DeleteAccountBody }>('/account', {
    preHandler: async (request) => authenticateRequest(request, accounts),
    schema: {
      tags: ['account'],
      ...protectedRoute,
      body: { type: 'object', additionalProperties: false, required: ['confirmation'], properties: { confirmation: { type: 'string' } } },
      response: { ...protectedRoute.response, 200: { $ref: 'MessageResponse#' } },
    },
  }, async (request, reply) => {
    await lifecycle.deleteAccount(getAuthenticatedAccount(request as AuthenticatedRequest).id, request.body.confirmation)
    return reply.status(200).send({ message: 'Conta e dados associados excluídos.' })
  })
}
