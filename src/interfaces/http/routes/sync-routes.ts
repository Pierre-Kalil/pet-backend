import type { FastifyPluginAsync } from 'fastify'
import { SyncService } from '../../../application/sync-service.js'
import type { SyncCommand } from '../../../application/sync-ports.js'
import { authenticateRequest, getAuthenticatedAccount, type AuthenticatedRequest } from '../auth/authentication.js'
import type { AccountService } from '../../../application/account-service.js'
import { errorResponses } from '../schemas/api-schemas.js'

type MutationRequest = { mutations: Array<{ installationId: string; sequence: number; operationId: string; baseVersion?: number; command: SyncCommand }> }

export const createSyncRoutes = (accounts: AccountService, sync: SyncService): FastifyPluginAsync => async (app) => {
  const authenticate = async (request: AuthenticatedRequest): Promise<void> => authenticateRequest(request, accounts)
  app.post<{ Body: MutationRequest }>('/sync/mutations', { preHandler: authenticate, schema: { tags: ['sync'], security: [{ bearerAuth: [] }], body: { $ref: 'SyncMutationRequest#' }, response: { ...errorResponses, 200: { $ref: 'SyncMutationResponse#' } } } }, async (request) => {
    const accountId = getAuthenticatedAccount(request as AuthenticatedRequest).id
    return { results: await sync.push(accountId, request.body.mutations) }
  })
  app.get<{ Querystring: { cursor?: string; limit?: number } }>('/sync/changes', { preHandler: authenticate, schema: { tags: ['sync'], description: 'Without a cursor, returns a staged, keyset-paginated snapshot of active resources at a fixed feed anchor. Apply its pages as a complete staging set and swap only after its final cursor. That final cursor is incremental; changes written after the anchor, including deletes, are returned there. An expired incremental cursor returns rebuildRequired without a partial page.', security: [{ bearerAuth: [] }], querystring: { type: 'object', additionalProperties: false, properties: { cursor: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 } } }, response: { ...errorResponses, 200: { $ref: 'SyncChangePage#' } } } }, async (request) => {
    const accountId = getAuthenticatedAccount(request as AuthenticatedRequest).id
    return sync.pull({ accountId, cursor: request.query.cursor, limit: request.query.limit })
  })
}
