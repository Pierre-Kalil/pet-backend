import type { FastifyPluginAsync } from 'fastify'

import type { AccountService } from '../../../application/account-service.js'
import { ReminderService, withScheduleGuidance } from '../../../application/reminder-service.js'
import type { Recurrence } from '../../../domain/pet.js'
import type { ReminderSourceType, ScheduleState } from '../../../domain/reminder.js'
import { authenticateRequest, getAuthenticatedAccount, type AuthenticatedRequest } from '../auth/authentication.js'
import { errorResponses, noContentResponse, reminderCreateSchema, reminderPrepareSchema, reminderQuerySchema, reminderUpdateSchema } from '../schemas/api-schemas.js'
import type { DirectChangeTransaction } from '../../../application/direct-change-transaction.js'
import { syncChange } from '../../../application/sync-change-serializer.js'

type CreateBody = { petId: string; recurrence: Recurrence; sourceId?: string | null; sourceType: ReminderSourceType; subject: string; triggerAt: string }
type UpdateBody = { recurrence?: Recurrence; subject?: string; triggerAt?: string }
type PrepareBody = { sourceId: string; sourceType: 'VACCINE' | 'MEDICATION' }
type ReminderParams = { reminderId: string }
type ReminderQuery = { active?: boolean; sourceType?: ReminderSourceType }

const protectedRoute = { security: [{ bearerAuth: [] }], response: errorResponses } as const
const getAccountId = (request: AuthenticatedRequest): string => getAuthenticatedAccount(request).id
const mapReminder = (value: unknown): unknown => withScheduleGuidance(value as { state: ScheduleState })

export const createReminderRoutes = (accountService: AccountService, service: ReminderService, writes?: DirectChangeTransaction<ReminderService>): FastifyPluginAsync => async (app) => {
  const authenticate = async (request: AuthenticatedRequest): Promise<void> => authenticateRequest(request, accountService)
  const write = async <T>(work: (transactionalService: ReminderService, publish: (accountId: string, resource: Record<string, unknown>, operation?: 'UPSERT' | 'DELETE') => Promise<void>) => Promise<T>): Promise<T> => writes === undefined ? work(service, async () => undefined) : writes.execute((transactionalService, changes) => work(transactionalService, async (accountId, resource, operation = 'UPSERT') => changes.append(syncChange(accountId, 'REMINDER', resource, operation)).then(() => undefined)))
  app.post<{ Body: PrepareBody }>('/reminders/prepare', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, body: reminderPrepareSchema, response: { ...protectedRoute.response, 200: { $ref: 'ReminderPreparation#' } } } }, async (request) => {
    return service.prepare(getAccountId(request as AuthenticatedRequest), request.body.sourceType, request.body.sourceId)
  })
  app.get<{ Querystring: ReminderQuery }>('/reminders', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, querystring: reminderQuerySchema, response: { ...protectedRoute.response, 200: { $ref: 'ReminderCollection#' } } } }, async (request) => {
    return (await service.list(getAccountId(request as AuthenticatedRequest), request.query)).map(mapReminder)
  })
  app.post<{ Body: CreateBody }>('/reminders', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, body: reminderCreateSchema, response: { ...protectedRoute.response, 201: { $ref: 'Reminder#' } } } }, async (request, reply) => {
    const id = getAccountId(request as AuthenticatedRequest)
    const reminder = await write(async (transactionalService, publish) => { const resource = await transactionalService.confirm(id, { ...request.body, triggerAt: new Date(request.body.triggerAt) }); await publish(id, resource as Record<string, unknown>); return resource })
    return reply.status(201).send(mapReminder(reminder))
  })
  app.get<{ Params: ReminderParams }>('/reminders/:reminderId', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'Reminder#' } } } }, async (request) => {
    return mapReminder(await service.get(getAccountId(request as AuthenticatedRequest), request.params.reminderId))
  })
  app.patch<{ Body: UpdateBody; Params: ReminderParams }>('/reminders/:reminderId', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, body: reminderUpdateSchema, response: { ...protectedRoute.response, 200: { $ref: 'Reminder#' } } } }, async (request) => {
    const id = getAccountId(request as AuthenticatedRequest)
    const { triggerAt, ...input } = request.body
    const reminder = await write(async (transactionalService, publish) => { const resource = await transactionalService.update(id, request.params.reminderId, { ...input, ...(triggerAt === undefined ? {} : { triggerAt: new Date(triggerAt) }) }); await publish(id, resource as Record<string, unknown>); return resource })
    return mapReminder(reminder)
  })
  app.post<{ Params: ReminderParams }>('/reminders/:reminderId/activate', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'Reminder#' } } } }, async (request) => {
    const id = getAccountId(request as AuthenticatedRequest); const reminder = await write(async (transactionalService, publish) => { const resource = await transactionalService.setActive(id, request.params.reminderId, true); await publish(id, resource as Record<string, unknown>); return resource }); return mapReminder(reminder)
  })
  app.post<{ Params: ReminderParams }>('/reminders/:reminderId/deactivate', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'Reminder#' } } } }, async (request) => {
    const id = getAccountId(request as AuthenticatedRequest); const reminder = await write(async (transactionalService, publish) => { const resource = await transactionalService.setActive(id, request.params.reminderId, false); await publish(id, resource as Record<string, unknown>); return resource }); return mapReminder(reminder)
  })
  app.delete<{ Params: ReminderParams }>('/reminders/:reminderId', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, response: { ...protectedRoute.response, ...noContentResponse } } }, async (request, reply) => { const id = getAccountId(request as AuthenticatedRequest); await write(async (transactionalService, publish) => { const current = await transactionalService.get(id, request.params.reminderId) as Record<string, unknown>; await transactionalService.delete(id, request.params.reminderId); await publish(id, { id: current.id, version: Number(current.version) + 1, deletedAt: new Date() }, 'DELETE') }); return reply.status(204).send() })
  app.get<{ Params: ReminderParams }>('/reminders/:reminderId/history', { preHandler: authenticate, schema: { tags: ['reminders'], ...protectedRoute, response: { ...protectedRoute.response, 200: { $ref: 'ReminderHistoryCollection#' } } } }, async (request) => {
    return (await service.history(getAccountId(request as AuthenticatedRequest), request.params.reminderId)).map(mapReminder)
  })
}
