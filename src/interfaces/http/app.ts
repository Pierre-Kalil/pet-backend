import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import multipart from '@fastify/multipart'
import Fastify from 'fastify'
import type { PrismaClient, Prisma } from '@prisma/client'
import type { OpenAPIV3 } from 'openapi-types'

import { AccountService } from '../../application/account-service.js'
import { SessionService } from '../../application/session-service.js'
import { AccountLifecycleService } from '../../application/account-lifecycle-service.js'
import { DemoService } from '../../application/demo-service.js'
import { PetService } from '../../application/pet-service.js'
import { ReminderService } from '../../application/reminder-service.js'
import { TelemetryService } from '../../application/telemetry-service.js'
import { EntitlementService } from '../../application/entitlement-ports.js'
import { MutationExecutor } from '../../application/mutation-executor.js'
import { SyncService } from '../../application/sync-service.js'
import { createSyncMutationHandler } from '../../application/sync-mutation-handler.js'
import { RoutineService } from '../../application/routine-service.js'
import type { DirectChangeTransaction } from '../../application/direct-change-transaction.js'
import { PrismaAccountRepository } from '../../infra/persistence/account-repository.js'
import { PrismaDemoRepository } from '../../infra/persistence/demo-repository.js'
import { PrismaPetRepository } from '../../infra/persistence/pet-repository.js'
import { PrismaReminderRepository } from '../../infra/persistence/reminder-repository.js'
import { PrismaSessionRepository } from '../../infra/persistence/session-repository.js'
import { PrismaTelemetryRepository } from '../../infra/persistence/telemetry-repository.js'
import { PrismaEntitlementRepository } from '../../infra/persistence/entitlement-repository.js'
import { createSyncRepositories } from '../../infra/persistence/sync-repository.js'
import { PrismaRoutineRepository } from '../../infra/persistence/routine-repository.js'
import { createPrismaClient } from '../../infra/persistence/prisma-client.js'
import { ArgonPasswordHasher } from '../../infra/security/argon-password-hasher.js'
import { LocalPhotoStorage } from '../../infra/storage/local-photo-storage.js'
import { registerErrorHandler } from './error-handler.js'
import { registerJsonBodyParser } from './json-body-parser.js'
import { createAuthRoutes } from './routes/auth-routes.js'
import { createDemoTelemetryRoutes } from './routes/demo-telemetry-routes.js'
import { createLifecycleRoutes } from './routes/lifecycle-routes.js'
import { createPetRoutes } from './routes/pet-routes.js'
import { createReminderRoutes } from './routes/reminder-routes.js'
import { createEntitlementRoutes } from './routes/entitlement-routes.js'
import { createSyncRoutes } from './routes/sync-routes.js'
import { createRoutineRoutes } from './routes/routine-routes.js'
import { createServerConfig } from './config.js'
import { healthRoutes } from './routes/health-routes.js'
import { errorResponseSchema } from './schemas/error-schema.js'
import { apiSchemas, syncSchemas } from './schemas/api-schemas.js'

const sensitiveLogPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'req.body.refreshToken',
]

const createDirectChangeTransaction = <Service>(prisma: PrismaClient, createService: (transaction: Prisma.TransactionClient) => Service): DirectChangeTransaction<Service> => ({
  execute: async <Result>(work: (service: Service, changes: import('../../application/sync-ports.js').ChangeLogRepository, afterCommit: (action: () => Promise<void>) => void) => Promise<Result>): Promise<Result> => {
    const afterCommit: Array<() => Promise<void>> = []
    const result = await prisma.$transaction(async (transaction) => work(createService(transaction), createSyncRepositories(transaction).changes, (action: () => Promise<void>) => afterCommit.push(action)))
    await Promise.allSettled(afterCommit.map(async (action) => action()))
    return result
  },
})

const addPhotoMultipartEncoding = (documentObject: { openapiObject?: unknown; swaggerObject?: unknown }): Partial<OpenAPIV3.Document> => {
  if (typeof documentObject.openapiObject !== 'object' || documentObject.openapiObject === null) return {}
  const document = documentObject.openapiObject as OpenAPIV3.Document
  const photoPath = document.paths?.['/api/v1/pets/{petId}/photo']
  if (photoPath === undefined || '$ref' in photoPath) return document
  for (const method of ['post', 'put'] as const) {
    const operation = photoPath[method]
    if (operation === undefined || '$ref' in operation) continue
    operation.requestBody = {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['file', 'altText'],
            properties: {
              file: { type: 'string', format: 'binary', description: 'Imagem com no máximo 5 MiB (5242880 bytes).' },
              altText: { type: 'string', minLength: 1, maxLength: 500 },
            },
          },
          encoding: { file: { contentType: 'image/jpeg, image/png, image/webp' } },
        },
      },
    }
  }
  return document
}

export const createHttpApp = async ({ accountService, logger = false, mediaDirectory, petService, petWrites, prisma: providedPrisma, reminderService, reminderWrites, syncService: providedSyncService }: { accountService?: AccountService; logger?: boolean; mediaDirectory?: string; petService?: PetService; petWrites?: DirectChangeTransaction<PetService>; prisma?: PrismaClient; reminderService?: ReminderService; reminderWrites?: DirectChangeTransaction<ReminderService>; syncService?: SyncService } = {}) => {
  const app = Fastify({ logger: logger ? { redact: sensitiveLogPaths } : false })
  const config = createServerConfig()
  const prisma = providedPrisma ?? createPrismaClient(config.databaseUrl)
  const telemetry = new TelemetryService(new PrismaTelemetryRepository(prisma))
  const service = accountService ?? new AccountService(new PrismaAccountRepository(prisma), new ArgonPasswordHasher(), new SessionService(new PrismaSessionRepository(prisma)), telemetry)
  const storage = new LocalPhotoStorage(mediaDirectory ?? config.mediaDirectory)
  const pets = petService ?? new PetService(new PrismaPetRepository(prisma), storage, telemetry)
  const reminderRepository = new PrismaReminderRepository(prisma, telemetry)
  const reminders = reminderService ?? new ReminderService(reminderRepository, undefined, telemetry)
  const lifecycle = new AccountLifecycleService(new PrismaAccountRepository(prisma), storage)
  const demos = new DemoService(new PrismaDemoRepository(prisma))
  const entitlements = new EntitlementService(new PrismaEntitlementRepository(prisma))
  const routineRepository = new PrismaRoutineRepository(prisma)
  const routines = new RoutineService(routineRepository)
  const syncRepositories = createSyncRepositories(prisma)
  const syncService = providedSyncService ?? new SyncService(
    new MutationExecutor({
      ...syncRepositories,
      handle: createSyncMutationHandler({ pets, reminders, routines }),
      createTransactionalHandler: (transactionClient) => {
        const transaction = transactionClient as Prisma.TransactionClient
        const transactionRepositories = {
          pets: new PetService(new PrismaPetRepository(transaction), storage),
          reminders: new ReminderService(new PrismaReminderRepository(transaction)),
          routines: new RoutineService(new PrismaRoutineRepository(transaction)),
        }
        return createSyncMutationHandler(transactionRepositories)
      },
      createTransactionalRepositories: (transactionClient) => createSyncRepositories(transactionClient as Prisma.TransactionClient),
      runInTransaction: <T>(work: (transactionClient: unknown) => Promise<T>) => prisma.$transaction((transaction) => work(transaction)),
      observability: {
        onResult: ({ operationId, outcome }) => app.log.info({ sync: { operationId, outcome } }, 'Sync mutation result'),
        onUnexpectedError: ({ operationId, errorName }) => app.log.error({ sync: { operationId, errorName } }, 'Unexpected sync mutation error'),
      },
    }),
    syncRepositories.changes,
  )

  registerJsonBodyParser(app)

  await app.register(swagger, {
    refResolver: {
      buildLocalReference: (json) => typeof json.$id === 'string' ? json.$id : `def-${json.$id ?? ''}`,
    },
    openapi: {
      info: {
        title: 'MeuPet API Local',
        description: 'Contrato HTTP local para exploração do MeuPet.',
        version: '1.1.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'opaque session token' },
        },
      },
    },
    transformObject: addPhotoMultipartEncoding,
  })
  await app.register(swaggerUi, { routePrefix: '/documentation' })
  await app.register(multipart, { limits: { files: 1, fileSize: 5 * 1024 * 1024 }, throwFileSizeLimit: true })
  app.addSchema(errorResponseSchema)
  apiSchemas.forEach((schema) => app.addSchema(schema))
  syncSchemas.forEach((schema) => app.addSchema(schema))
  registerErrorHandler(app)
  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({
      code: 'NOT_FOUND_ERROR',
      message: 'Recurso não encontrado.',
    })
  })
  await app.register(healthRoutes, { prefix: '/api/v1', appVersion: config.appVersion })
  await app.register(createAuthRoutes(service), { prefix: '/api/v1' })
  await app.register(createLifecycleRoutes(service, lifecycle), { prefix: '/api/v1' })
  await app.register(createDemoTelemetryRoutes(service, demos, telemetry), { prefix: '/api/v1' })
  // A custom aggregate service owns its persistence boundary.  It must supply
  // its own DirectChangeTransaction rather than letting this app publish into
  // the default Prisma client.
  const defaultPetWrites = petWrites ?? (petService === undefined ? createDirectChangeTransaction(prisma, (transaction) => new PetService(new PrismaPetRepository(transaction), storage, new TelemetryService(new PrismaTelemetryRepository(transaction)))) : undefined)
  const defaultReminderWrites = reminderWrites ?? (reminderService === undefined ? createDirectChangeTransaction(prisma, (transaction) => new ReminderService(new PrismaReminderRepository(transaction), undefined, new TelemetryService(new PrismaTelemetryRepository(transaction)))) : undefined)
  const routineWrites = createDirectChangeTransaction(prisma, (transaction) => new RoutineService(new PrismaRoutineRepository(transaction)))
  await app.register(createPetRoutes(service, pets, defaultPetWrites), { prefix: '/api/v1' })
  await app.register(createReminderRoutes(service, reminders, defaultReminderWrites), { prefix: '/api/v1' })
  await app.register(createEntitlementRoutes(service, entitlements), { prefix: '/api/v1' })
  await app.register(createSyncRoutes(service, syncService), { prefix: '/api/v1' })
  await app.register(createRoutineRoutes(service, routines, routineWrites), { prefix: '/api/v1' })

  return app
}
