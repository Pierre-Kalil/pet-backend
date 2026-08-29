import type { FastifyPluginAsync } from 'fastify'
import type { AccountService } from '../../../application/account-service.js'
import { EntitlementService } from '../../../application/entitlement-ports.js'
import { authenticateRequest, getAuthenticatedAccount, type AuthenticatedRequest } from '../auth/authentication.js'
import { errorResponses } from '../schemas/api-schemas.js'

export const createEntitlementRoutes = (accounts: AccountService, service: EntitlementService): FastifyPluginAsync => async (app) => {
  const authenticate = async (request: AuthenticatedRequest): Promise<void> => authenticateRequest(request, accounts)
  app.get('/account/entitlements', { preHandler: authenticate, schema: { tags: ['account'], security: [{ bearerAuth: [] }], response: { ...errorResponses, 200: { $ref: 'AccountEntitlement#' } } } }, async (request) => service.get(getAuthenticatedAccount(request as AuthenticatedRequest).id))
}
