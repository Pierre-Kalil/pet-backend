import { mkdir } from 'node:fs/promises'

import { createServerConfig } from './interfaces/http/config.js'
import { createHttpApp } from './interfaces/http/app.js'
import { AccountLifecycleService } from './application/account-lifecycle-service.js'
import { PrismaAccountRepository } from './infra/persistence/account-repository.js'
import { PrismaReminderRepository } from './infra/persistence/reminder-repository.js'
import { createPrismaClient } from './infra/persistence/prisma-client.js'
import { LocalReminderWorker } from './infra/scheduling/local-reminder-worker.js'
import { LocalPhotoStorage } from './infra/storage/local-photo-storage.js'

const WORKER_INTERVAL_MS = 60_000

const startServer = async (): Promise<void> => {
  const config = createServerConfig()
  await mkdir(config.mediaDirectory, { recursive: true })

  const prisma = createPrismaClient(config.databaseUrl)
  await new AccountLifecycleService(new PrismaAccountRepository(prisma), new LocalPhotoStorage(config.mediaDirectory)).retryPendingMediaCleanup()

  const app = await createHttpApp({ logger: true, prisma })
  const worker = new LocalReminderWorker(new PrismaReminderRepository(prisma))
  await worker.restoreAndProcess()
  const stopWorker = worker.start(WORKER_INTERVAL_MS)
  app.addHook('onClose', async () => { stopWorker() })
  await app.listen({ host: config.host, port: config.port })
}

void startServer().catch((error: unknown) => {
  process.stderr.write('Falha ao iniciar o servidor local. Verifique a configuração e tente novamente.\n')
  process.exitCode = 1
})
