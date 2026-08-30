import type { FastifyPluginAsync } from 'fastify'
import { errorResponses } from '../schemas/api-schemas.js'

type HealthRouteOptions = {
  appVersion: string
}

const healthResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'version'],
  properties: {
    status: { type: 'string', const: 'ok' },
    version: { type: 'string', minLength: 1 },
  },
} as const

const healthQuerySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    check: {
      type: 'string',
      enum: ['liveness', 'readiness'],
      description: 'Tipo de verificação diagnóstica local.',
    },
  },
} as const

export const healthRoutes: FastifyPluginAsync<HealthRouteOptions> = async (app, options) => {
  app.get(
    '/health',
    {
      schema: {
        description: 'Verifica se o serviço local está disponível.',
        tags: ['system'],
        querystring: healthQuerySchema,
        response: {
          ...errorResponses,
          200: { $ref: 'HealthResponse#' },
        },
      },
    },
    async () => ({ status: 'ok', version: options.appVersion }),
  )
}
