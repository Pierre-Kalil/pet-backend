import type { FastifyPluginAsync } from 'fastify'

import type { AccountService, AccountSession } from '../../../application/account-service.js'
import type { Account } from '../../../domain/account.js'
import { authenticateRequest, getAuthenticatedAccount, type AuthenticatedRequest } from '../auth/authentication.js'
import { errorResponses } from '../schemas/api-schemas.js'

const accountResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'email', 'name', 'darkMode', 'notificationsEnabled', 'telemetryConsent', 'onboardingCompleted', 'isDemo'],
  properties: {
    id: { type: 'string' },
    email: { type: 'string', format: 'email' },
    name: { type: 'string' },
    photoPath: { type: ['string', 'null'] },
    darkMode: { type: 'boolean' },
    notificationsEnabled: { type: 'boolean' },
    telemetryConsent: { type: 'boolean' },
    onboardingCompleted: { type: 'boolean' },
    isDemo: { type: 'boolean' },
  },
} as const

const sessionResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['account', 'accessToken', 'refreshToken', 'accessTokenExpiresAt', 'refreshTokenExpiresAt', 'offlineUntil'],
  properties: {
    account: accountResponseSchema,
    accessToken: { type: 'string' },
    refreshToken: { type: 'string' },
    accessTokenExpiresAt: { type: 'string', format: 'date-time' },
    refreshTokenExpiresAt: { type: 'string', format: 'date-time' },
    offlineUntil: { type: 'string', format: 'date-time' },
  },
} as const

const demoSessionResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['account', 'token', 'tokenExpiresAt'],
  properties: {
    account: accountResponseSchema,
    token: { type: 'string' },
    tokenExpiresAt: { type: 'string', format: 'date-time' },
  },
} as const

const credentialsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email', minLength: 3, maxLength: 254 },
    password: { type: 'string', minLength: 8, maxLength: 128 },
  },
} as const

const registerSchema = {
  ...credentialsSchema,
  required: ['email', 'name', 'password'],
  properties: { ...credentialsSchema.properties, name: { type: 'string', minLength: 1, maxLength: 120 } },
} as const

const profileSchema = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    email: { type: 'string', format: 'email', minLength: 3, maxLength: 254 },
    name: { type: 'string', minLength: 1, maxLength: 120 },
    darkMode: { type: 'boolean' },
    notificationsEnabled: { type: 'boolean' },
  },
} as const

const consentSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['telemetryConsent'],
  properties: { telemetryConsent: { type: 'boolean' } },
} as const

type CredentialsBody = { email: string; password: string }
type RegisterBody = CredentialsBody & { name: string }
type ProfileBody = { darkMode?: boolean; email?: string; name?: string; notificationsEnabled?: boolean }
type ConsentBody = { telemetryConsent: boolean }
type RefreshBody = { refreshToken: string }

const protectedRoute = { security: [{ bearerAuth: [] }], response: errorResponses } as const

const toAccountResponse = (account: Account): Account => account
const toDemoSessionResponse = (session: AccountSession) => ({ account: session.account, token: session.accessToken, tokenExpiresAt: session.accessTokenExpiresAt })

export const createAuthRoutes = (service: AccountService): FastifyPluginAsync => async (app) => {
  app.post<{ Body: RegisterBody }>('/auth/register', {
    schema: { tags: ['auth'], body: registerSchema, response: { ...errorResponses, 201: { $ref: 'SessionResponse#' } } },
  }, async (request, reply) => reply.status(201).send(await service.register(request.body)))

  app.post('/auth/demo', {
    schema: { tags: ['auth'], response: { ...errorResponses, 201: demoSessionResponseSchema } },
  }, async (_request, reply) => reply.status(201).send(toDemoSessionResponse(await service.createDemoSession())))

  app.post<{ Body: CredentialsBody }>('/auth/login', {
    schema: { tags: ['auth'], body: credentialsSchema, response: { ...errorResponses, 200: { $ref: 'SessionResponse#' } } },
  }, async (request) => service.login(request.body))

  app.post<{ Body: RefreshBody }>('/auth/refresh', {
    schema: {
      tags: ['auth'],
      body: {
        type: 'object',
        additionalProperties: false,
        required: ['refreshToken'],
        properties: { refreshToken: { type: 'string', minLength: 1 } },
      },
      response: { ...errorResponses, 200: { $ref: 'SessionResponse#' } },
    },
  }, async (request) => service.refresh(request.body.refreshToken))

  app.post('/auth/logout', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['auth'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'MessageResponse#' } } },
  }, async (request) => {
    const authorization = request.headers.authorization ?? ''
    await service.logout(authorization.slice('Bearer '.length))
    return { message: 'Sessão encerrada.' }
  })

  app.get('/auth/me', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['auth'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'Account#' } } },
  }, async (request) => toAccountResponse(getAuthenticatedAccount(request as AuthenticatedRequest)))

  app.get('/account', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['account'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'Account#' } } },
  }, async (request) => toAccountResponse(getAuthenticatedAccount(request as AuthenticatedRequest)))

  app.patch<{ Body: ProfileBody }>('/account', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['account'], ...protectedRoute, body: profileSchema, response: { ...protectedRoute.response, 200: { $ref: 'Account#' } } },
  }, async (request) => service.updateProfile(getAuthenticatedAccount(request as AuthenticatedRequest).id, request.body))

  app.post('/account/onboarding/complete', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['account'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'Account#' } } },
  }, async (request) => service.completeOnboarding(getAuthenticatedAccount(request as AuthenticatedRequest).id))

  app.post('/account/onboarding/viewed', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['account'], ...protectedRoute, response: { ...protectedRoute.response, 204: { type: 'null' } } },
  }, async (request, reply) => {
    await service.recordOnboardingViewed(getAuthenticatedAccount(request as AuthenticatedRequest).id)
    return reply.status(204).send()
  })

  app.patch<{ Body: ConsentBody }>('/account/consent', {
    preHandler: async (request) => authenticateRequest(request, service),
    schema: { tags: ['account'], ...protectedRoute, body: consentSchema, response: { ...protectedRoute.response, 200: { $ref: 'Account#' } } },
  }, async (request) => service.updateConsent(getAuthenticatedAccount(request as AuthenticatedRequest).id, request.body.telemetryConsent))
}
