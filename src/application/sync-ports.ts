export type SyncOperationStatus = 'CONFIRMED' | 'CONFLICT' | 'REJECTED'
export type ChangeOperation = 'UPSERT' | 'DELETE'

export type CreateRoutineActivityCommand = { type: 'CREATE_ROUTINE_ACTIVITY'; resourceId?: string; petId: string; title: string }
export type UpdateRoutineActivityCommand = { type: 'UPDATE_ROUTINE_ACTIVITY'; resourceId: string; baseVersion: number; title?: string; active?: boolean }
export type DeleteRoutineActivityCommand = { type: 'DELETE_ROUTINE_ACTIVITY'; resourceId: string; baseVersion: number }
export type CompleteRoutineActivityCommand = { type: 'COMPLETE_ROUTINE_ACTIVITY'; resourceId: string; completionId?: string; date: string }
export type CreatePetCommand = { type: 'CREATE_PET'; resourceId?: string; name: string; species: string; breed?: string | null; birthDate?: string | null }
export type UpdatePetCommand = { type: 'UPDATE_PET'; resourceId: string; baseVersion: number; name?: string; species?: string; breed?: string | null; birthDate?: string | null }
export type DeletePetCommand = { type: 'DELETE_PET'; resourceId: string; baseVersion: number }
export type CreateReminderCommand = { type: 'CREATE_REMINDER'; resourceId?: string; petId: string; sourceType: string; sourceId?: string | null; subject: string; triggerAt: string; recurrence: string }
export type UpdateReminderCommand = { type: 'UPDATE_REMINDER'; resourceId: string; baseVersion: number; subject?: string; triggerAt?: string; recurrence?: string; active?: boolean }
export type DeleteReminderCommand = { type: 'DELETE_REMINDER'; resourceId: string; baseVersion: number }
export type UnsupportedSyncCommand = { type: string; [key: string]: unknown }
export type SyncMutationCommand = CreatePetCommand | UpdatePetCommand | DeletePetCommand | CreateReminderCommand | UpdateReminderCommand | DeleteReminderCommand | CreateRoutineActivityCommand | UpdateRoutineActivityCommand | DeleteRoutineActivityCommand | CompleteRoutineActivityCommand
export type SyncCommand = SyncMutationCommand | UnsupportedSyncCommand

export type SyncMutationInput = {
  accountId: string
  installationId: string
  sequence: number
  operationId: string
  baseVersion?: number
  command: SyncCommand
}

export type SyncMutationOutcome = 'APPLIED' | 'DUPLICATE' | 'CONFLICT' | 'REJECTED' | 'LIMIT_REACHED'
export type SyncError = { code: string; message: string; details?: Record<string, unknown> }
export type SyncPetResource = { id: string; name: string; species: 'DOG' | 'CAT'; breed: string | null; birthDate: string | null; version: number; createdAt: string; updatedAt: string; deletedAt: string | null }
export type SyncReminderResource = { id: string; petId: string; sourceType: 'CUSTOM' | 'VACCINE' | 'MEDICATION'; sourceId: string | null; subject: string; triggerAt: string; recurrence: 'ONCE' | 'DAILY' | 'WEEKDAYS'; active: boolean; state: 'EXACT' | 'INEXACT' | 'NOTIFICATION_DENIED' | 'FAILED'; version: number; createdAt: string; updatedAt: string; deletedAt: string | null }
export type SyncRoutineActivityResource = { id: string; petId: string; title: string; active: boolean; version: number; createdAt: string; updatedAt: string; deletedAt: string | null }
export type SyncRoutineCompletionResource = { id: string; activityId: string; date: string; completedAt: string; version: number; createdAt: string; updatedAt: string; deletedAt: string | null }
export type SyncResource = SyncPetResource | SyncReminderResource | SyncRoutineActivityResource | SyncRoutineCompletionResource
export type SyncTombstone<Type extends SyncResourceType = SyncResourceType> = { resourceType: Type; resourceId: string; version: number; deletedAt: string; tombstone: true }
export type SyncMutationResult =
  | { operationId: string; outcome: 'APPLIED'; resource: SyncResource | SyncTombstone }
  | { operationId: string; outcome: 'DUPLICATE'; resource?: SyncResource | SyncTombstone; error?: SyncError }
  | { operationId: string; outcome: 'CONFLICT'; error: SyncError }
  | { operationId: string; outcome: 'REJECTED'; error: SyncError }
  | { operationId: string; outcome: 'LIMIT_REACHED'; error: SyncError }

export type SyncOperation = {
  accountId: string
  operationId: string
  installationId: string
  sequence: number
  inputHash: string
  status: SyncOperationStatus
  response: string
}

export type InstallationSequence = { accountId: string; installationId: string; lastSequence: number }
export type SyncResourceType = 'PET' | 'REMINDER' | 'ROUTINE_ACTIVITY' | 'ROUTINE_COMPLETION'
/** `id` is persistence-only and is stripped before a change reaches the wire. */
export type ChangeEntry = { id?: string; accountId: string; sequence: number; resourceType: SyncResourceType; resourceId: string; operation: ChangeOperation; version: number; payload: string; createdAt: Date }
export type SyncChange =
  | { sequence: number; resourceType: 'PET'; resourceId: string; operation: 'UPSERT'; version: number; payloadVersion: 1; payload: SyncPetResource; occurredAt: string }
  | { sequence: number; resourceType: 'REMINDER'; resourceId: string; operation: 'UPSERT'; version: number; payloadVersion: 1; payload: SyncReminderResource; occurredAt: string }
  | { sequence: number; resourceType: 'ROUTINE_ACTIVITY'; resourceId: string; operation: 'UPSERT'; version: number; payloadVersion: 1; payload: SyncRoutineActivityResource; occurredAt: string }
  | { sequence: number; resourceType: 'ROUTINE_COMPLETION'; resourceId: string; operation: 'UPSERT'; version: number; payloadVersion: 1; payload: SyncRoutineCompletionResource; occurredAt: string }
  | { sequence: number; resourceType: 'PET'; resourceId: string; operation: 'DELETE'; version: number; payloadVersion: 1; payload: SyncTombstone<'PET'>; occurredAt: string }
  | { sequence: number; resourceType: 'REMINDER'; resourceId: string; operation: 'DELETE'; version: number; payloadVersion: 1; payload: SyncTombstone<'REMINDER'>; occurredAt: string }
  | { sequence: number; resourceType: 'ROUTINE_ACTIVITY'; resourceId: string; operation: 'DELETE'; version: number; payloadVersion: 1; payload: SyncTombstone<'ROUTINE_ACTIVITY'>; occurredAt: string }
  | { sequence: number; resourceType: 'ROUTINE_COMPLETION'; resourceId: string; operation: 'DELETE'; version: number; payloadVersion: 1; payload: SyncTombstone<'ROUTINE_COMPLETION'>; occurredAt: string }
export type SyncChangePage = { changes: SyncChange[]; nextCursor: string | null; rebuildRequired: boolean }
export type SnapshotPosition = { resourceType: SyncResourceType; resourceId: string }
export type SyncOperationRepository = {
  find(accountId: string, operationId: string): Promise<SyncOperation | null>
  save(input: SyncOperation): Promise<SyncOperation>
}
export type InstallationSequenceRepository = {
  find(accountId: string, installationId: string): Promise<InstallationSequence | null>
  advance(input: { accountId: string; installationId: string; sequence: number }): Promise<InstallationSequence>
}
export type ChangeLogRepository = {
  append(input: Omit<ChangeEntry, 'sequence' | 'createdAt'>): Promise<ChangeEntry>
  list(input: { accountId: string; afterSequence?: number; limit: number }): Promise<{ changes: ChangeEntry[]; hasMore: boolean }>
  oldestSequence(accountId: string): Promise<number | null>
  latestSequence?(accountId: string): Promise<number>
  /**
   * Returns the materialized state as it existed at `anchor`.  Snapshot reads
   * are deliberately reconstructed from the append-only feed: SQLite cannot
   * retain one MVCC read transaction across HTTP requests, while the feed can
   * faithfully represent the state at a fixed sequence.
   */
  snapshot?(input: { accountId: string; anchor: number; after?: SnapshotPosition; limit: number }): Promise<{ changes: ChangeEntry[]; hasMore: boolean; last?: SnapshotPosition }>
}

export type MutationExecution = {
  result: SyncMutationResult
  change?: Omit<ChangeEntry, 'sequence' | 'createdAt'>
}

export type MutationHandler = (input: SyncMutationInput) => Promise<MutationExecution>
