import type { FastifyPluginAsync } from 'fastify'

import type { AccountService } from '../../../application/account-service.js'
import type { DemoService } from '../../../application/demo-service.js'
import type { TelemetryService } from '../../../application/telemetry-service.js'
import type { ProductEventType, SafeOperation } from '../../../application/telemetry-service.js'
import { ApplicationError } from '../../../application/errors.js'
import { authenticateRequest, getAuthenticatedAccount, type AuthenticatedRequest } from '../auth/authentication.js'
import { errorResponses, telemetryEventSchema } from '../schemas/api-schemas.js'

const protectedRoute = { security: [{ bearerAuth: [] }], response: errorResponses } as const
type TelemetryEventBody = { operation: SafeOperation; type: ProductEventType }

export const createDemoTelemetryRoutes = (accounts: AccountService, demos: DemoService, telemetry: TelemetryService): FastifyPluginAsync => async (app) => {
  app.post('/demo/reset', {
    preHandler: async (request) => authenticateRequest(request, accounts),
    schema: { tags: ['demo'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'DemoResetResponse#' } } },
  }, async (request) => {
    return demos.reset(getAuthenticatedAccount(request as AuthenticatedRequest))
  })

  app.post<{ Body: TelemetryEventBody }>('/telemetry/events', {
    preHandler: async (request) => authenticateRequest(request, accounts),
    preValidation: async (request) => {
      if (!hasOnlyTelemetryFields(request.body)) {
        throw new ApplicationError({ code: 'VALIDATION_ERROR', message: 'Eventos de telemetria não aceitam campos adicionais.' })
      }
    },
    schema: {
      tags: ['telemetry'],
      ...protectedRoute,
      body: telemetryEventSchema,
      response: { ...protectedRoute.response, 204: { type: 'null' } },
    },
  }, async (request, reply) => {
    await telemetry.recordConsentedEvent({ accountId: getAuthenticatedAccount(request as AuthenticatedRequest).id, ...request.body })
    return reply.status(204).send()
  })

  app.get('/telemetry/summary', {
    preHandler: async (request) => authenticateRequest(request, accounts),
    schema: {
      tags: ['telemetry'],
      ...protectedRoute,
      response: { ...protectedRoute.response, 200: { $ref: 'TelemetrySummary#' } },
    },
  }, async (request) => telemetry.getSummary(getAuthenticatedAccount(request as AuthenticatedRequest).id))
}

const hasOnlyTelemetryFields = (body: unknown): body is TelemetryEventBody => {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return false
  return Object.keys(body).every((field) => field === 'operation' || field === 'type')
}
