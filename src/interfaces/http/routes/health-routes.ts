import type { FastifyPluginAsync } from 'fastify'
import { errorResponses } from '../schemas/api-schemas.js'

const healthResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status'],
  properties: {
    status: { type: 'string', const: 'ok' },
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

export const healthRoutes: FastifyPluginAsync = async (app) => {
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
    async () => ({ status: 'ok' }),
  )
}
