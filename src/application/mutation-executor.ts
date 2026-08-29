import { ApplicationError } from './errors.js'
import { canonicalHash, isValidSequence } from './version-policy.js'
import type {
  ChangeLogRepository,
  InstallationSequenceRepository,
  MutationExecution,
  MutationHandler,
  SyncMutationInput,
  SyncMutationResult,
  SyncOperation,
  SyncOperationRepository,
} from './sync-ports.js'

type MutationExecutorDependencies = {
  operations: SyncOperationRepository
  sequences: InstallationSequenceRepository
  changes: ChangeLogRepository
  handle: MutationHandler
  runInTransaction?: <T>(work: (transactionClient: unknown) => Promise<T>) => Promise<T>
  createTransactionalHandler?: (transactionClient: unknown) => MutationHandler
  createTransactionalRepositories?: (transactionClient: unknown) => Pick<MutationExecutorDependencies, 'operations' | 'sequences' | 'changes'>
  observability?: MutationExecutorObservability
}

export type MutationExecutorObservability = {
  onResult?: (event: { operationId: string; outcome: SyncMutationResult['outcome'] }) => void
  onUnexpectedError?: (event: { operationId: string; errorName: string }) => void
}

const invalidSequence = (operationId: string): SyncMutationResult => ({
  operationId,
  outcome: 'REJECTED',
  error: { code: 'MUTATION_INVALID', message: 'A sequência da instalação é inválida.' },
})

const conflict = (operationId: string, message: string, details?: Record<string, unknown>): SyncMutationResult => ({
  operationId,
  outcome: 'CONFLICT',
  error: { code: 'VERSION_CONFLICT', message, details },
})

const serialize = (result: SyncMutationResult): string => JSON.stringify(result)

const parseStoredResult = (operation: SyncOperation): SyncMutationResult => {
  try {
    const result = JSON.parse(operation.response) as SyncMutationResult
    return { ...result, operationId: operation.operationId, outcome: 'DUPLICATE' }
  } catch {
    return { operationId: operation.operationId, outcome: 'DUPLICATE' }
  }
}

const safeResource = (resource: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
  if (resource === undefined) return undefined
  const privateKeys = new Set(['accessToken', 'refreshToken', 'password', 'passwordHash', 'email', 'token'])
  return Object.entries(resource).reduce<Record<string, unknown>>((result, [key, value]) => {
    if (privateKeys.has(key)) return result
    if (Array.isArray(value)) return { ...result, [key]: value.map((item) => (isRecord(item) ? safeResource(item) : item)) }
    return { ...result, [key]: isRecord(value) ? safeResource(value) : value }
  }, {})
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

const sanitizePayload = (payload: string): string => {
  try {
    const parsed = JSON.parse(payload) as unknown
    return JSON.stringify(isRecord(parsed) ? safeResource(parsed) : parsed)
  } catch {
    return '{}'
  }
}

export class MutationExecutor {
  public constructor(private readonly dependencies: MutationExecutorDependencies) {}

  public async execute(input: SyncMutationInput): Promise<SyncMutationResult> {
    const work = async (transactionClient?: unknown): Promise<SyncMutationResult> => {
      const repositories = transactionClient === undefined || this.dependencies.createTransactionalRepositories === undefined
        ? this.dependencies
        : { ...this.dependencies, ...this.dependencies.createTransactionalRepositories(transactionClient) }
      const inputHash = canonicalHash({
        installationId: input.installationId,
        sequence: input.sequence,
        operationId: input.operationId,
        baseVersion: input.baseVersion,
        command: input.command,
      })
      const previous = await repositories.operations.find(input.accountId, input.operationId)
      if (previous !== null) return this.recordResult(this.resolveRetry(previous, inputHash))

      const sequence = await repositories.sequences.find(input.accountId, input.installationId)
      const lastSequence = sequence?.lastSequence ?? 0
      if (!isValidSequence(lastSequence, input.sequence)) return this.recordResult(await this.persist(repositories, input, inputHash, invalidSequence(input.operationId), false))

      let execution: MutationExecution
      try {
        const handler = transactionClient === undefined || this.dependencies.createTransactionalHandler === undefined
          ? this.dependencies.handle
          : this.dependencies.createTransactionalHandler(transactionClient)
        execution = await handler(input)
      } catch (error) {
        if (!(error instanceof ApplicationError)) {
          throw error
        }
        execution = { result: this.mapError(input.operationId, error) }
      }

      const result: SyncMutationResult = 'resource' in execution.result && execution.result.resource !== undefined
        ? { ...execution.result, operationId: input.operationId, resource: safeResource(execution.result.resource) as typeof execution.result.resource }
        : { ...execution.result, operationId: input.operationId }
      const saved = await this.persist(repositories, input, inputHash, result, result.outcome !== 'REJECTED')
      if (saved.outcome === 'APPLIED' && execution.change !== undefined) await repositories.changes.append({ ...execution.change, accountId: input.accountId, payload: sanitizePayload(execution.change.payload) })
      return this.recordResult(saved)
    }
    try {
      return this.dependencies.runInTransaction === undefined ? await work() : await this.dependencies.runInTransaction((transactionClient) => work(transactionClient))
    } catch (error) {
      if (!(error instanceof ApplicationError)) this.recordUnexpectedError(input.operationId, error)
      throw error
    }
  }

  private resolveRetry(previous: SyncOperation, inputHash: string): SyncMutationResult {
    if (previous.inputHash !== inputHash) return conflict(previous.operationId, 'O identificador da operação já foi usado com outro conteúdo.')
    return parseStoredResult(previous)
  }

  private async persist(repositories: Pick<MutationExecutorDependencies, 'operations' | 'sequences' | 'changes'>, input: SyncMutationInput, inputHash: string, result: SyncMutationResult, advanceSequence: boolean): Promise<SyncMutationResult> {
    await repositories.operations.save({
      accountId: input.accountId,
      operationId: input.operationId,
      installationId: input.installationId,
      sequence: input.sequence,
      inputHash,
      status: result.outcome === 'APPLIED' ? 'CONFIRMED' : result.outcome === 'CONFLICT' ? 'CONFLICT' : 'REJECTED',
      response: serialize(result),
    })
    if (advanceSequence) await repositories.sequences.advance({ accountId: input.accountId, installationId: input.installationId, sequence: input.sequence })
    return result
  }

  private mapError(operationId: string, error: ApplicationError): SyncMutationResult {
    const outcome: SyncMutationResult['outcome'] = error.code === 'PET_LIMIT_REACHED' ? 'LIMIT_REACHED' : error.code === 'VERSION_CONFLICT' || error.code === 'RESOURCE_ID_CONFLICT' ? 'CONFLICT' : 'REJECTED'
    return { operationId, outcome, error: { code: error.code, message: error.message, ...(Object.keys(error.context).length === 0 ? {} : { details: error.context }) } }
  }

  private recordResult(result: SyncMutationResult): SyncMutationResult {
    this.dependencies.observability?.onResult?.({ operationId: result.operationId, outcome: result.outcome })
    return result
  }

  private recordUnexpectedError(operationId: string, error: unknown): void {
    this.dependencies.observability?.onUnexpectedError?.({ operationId, errorName: error instanceof Error ? error.name : 'UnknownError' })
  }
}

export type MutationExecutorPort = Pick<MutationExecutor, 'execute'>
