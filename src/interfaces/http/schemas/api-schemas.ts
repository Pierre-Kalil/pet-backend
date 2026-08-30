const stringId = { type: 'string', format: 'uuid' } as const
const dateTime = { type: 'string', format: 'date-time' } as const
const nullable = <T>(schema: T) => ({ anyOf: [schema, { type: 'null' }] })

export const reminderCreateSchema = {
  type: 'object', additionalProperties: false,
  required: ['petId', 'sourceType', 'subject', 'triggerAt', 'recurrence'],
  properties: {
    petId: { type: 'string', minLength: 1 },
    sourceType: { type: 'string', enum: ['CUSTOM', 'VACCINE', 'MEDICATION'] },
    sourceId: { type: ['string', 'null'], minLength: 1 },
    subject: { type: 'string', minLength: 1, maxLength: 160 },
    triggerAt: { type: 'string', format: 'date-time' },
    recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] },
  },
} as const

export const reminderUpdateSchema = {
  type: 'object', additionalProperties: false, minProperties: 1,
  properties: {
    subject: { type: 'string', minLength: 1, maxLength: 160 },
    triggerAt: { type: 'string', format: 'date-time' },
    recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] },
  },
} as const

export const reminderPrepareSchema = {
  type: 'object', additionalProperties: false,
  required: ['sourceType', 'sourceId'],
  properties: {
    sourceType: { type: 'string', enum: ['VACCINE', 'MEDICATION'] },
    sourceId: { type: 'string', minLength: 1 },
  },
} as const

export const reminderQuerySchema = {
  type: 'object', additionalProperties: false,
  properties: {
    active: { type: 'boolean' },
    sourceType: { type: 'string', enum: ['CUSTOM', 'VACCINE', 'MEDICATION'] },
  },
} as const

export const telemetryEventSchema = {
  type: 'object', additionalProperties: false,
  required: ['type', 'operation'],
  properties: {
    type: { type: 'string', enum: ['ONBOARDING_VIEWED', 'FIRST_PET_CREATED', 'FIRST_REMINDER_CREATED', 'CONSENT_CHANGED', 'NON_FATAL_FAILURE'] },
    operation: { type: 'string', enum: ['ACCOUNT_CONSENT', 'ACCOUNT_ONBOARDING', 'PET_CREATION', 'REMINDER_CREATION', 'REMINDER_PROCESSING'] },
  },
} as const

export const photoUploadSchema = {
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
    },
  },
} as const

export const apiSchemas = [
  {
    $id: 'Account', type: 'object', additionalProperties: false,
    required: ['id', 'email', 'name', 'darkMode', 'notificationsEnabled', 'telemetryConsent', 'onboardingCompleted', 'isDemo'],
    properties: { id: stringId, email: { type: 'string', format: 'email' }, name: { type: 'string' }, photoPath: nullable({ type: 'string' }), darkMode: { type: 'boolean' }, notificationsEnabled: { type: 'boolean' }, telemetryConsent: { type: 'boolean' }, onboardingCompleted: { type: 'boolean' }, isDemo: { type: 'boolean' } },
  },
  {
    $id: 'SessionResponse', type: 'object', additionalProperties: false,
    required: ['account', 'accessToken', 'refreshToken', 'accessTokenExpiresAt', 'refreshTokenExpiresAt', 'offlineUntil'],
    properties: { account: { $ref: 'Account#' }, accessToken: { type: 'string' }, refreshToken: { type: 'string' }, accessTokenExpiresAt: dateTime, refreshTokenExpiresAt: dateTime, offlineUntil: dateTime },
  },
  {
    $id: 'DemoSessionResponse', type: 'object', additionalProperties: false,
    required: ['account', 'token', 'tokenExpiresAt'],
    properties: { account: { $ref: 'Account#' }, token: { type: 'string' }, tokenExpiresAt: dateTime },
  },
  {
    $id: 'Pet', type: 'object', additionalProperties: false,
    required: ['id', 'name', 'species', 'breed', 'birthDate', 'age', 'photo'],
    properties: { id: stringId, name: { type: 'string' }, species: { type: 'string', enum: ['DOG', 'CAT'] }, breed: nullable({ type: 'string' }), birthDate: nullable({ type: 'string', format: 'date' }), age: nullable({ type: 'integer' }), photo: nullable({ type: 'object', additionalProperties: false, required: ['altText', 'mimeType'], properties: { altText: { type: 'string' }, mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] } } }) },
  },
  { $id: 'PetCollection', type: 'array', items: { $ref: 'Pet#' } },
  {
    $id: 'PetPhoto', type: 'object', additionalProperties: false,
    required: ['altText', 'mimeType'],
    properties: { altText: { type: 'string' }, mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] } },
  },
  {
    $id: 'VaccineRecord', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'name', 'appliedAt', 'nextAppliedAt', 'notes', 'createdAt', 'updatedAt', 'pet'],
    properties: { id: stringId, petId: stringId, name: { type: 'string' }, appliedAt: dateTime, nextAppliedAt: nullable(dateTime), notes: nullable({ type: 'string' }), createdAt: dateTime, updatedAt: dateTime, pet: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: stringId, name: { type: 'string' } } } },
  },
  { $id: 'VaccineCollection', type: 'array', items: { $ref: 'VaccineRecord#' } },
  {
    $id: 'MedicationRecord', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'name', 'startedAt', 'time', 'recurrence', 'endedAt', 'dosage', 'notes', 'createdAt', 'updatedAt', 'pet'],
    properties: { id: stringId, petId: stringId, name: { type: 'string' }, startedAt: dateTime, time: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }, recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] }, endedAt: nullable(dateTime), dosage: nullable({ type: 'string' }), notes: nullable({ type: 'string' }), createdAt: dateTime, updatedAt: dateTime, pet: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: stringId, name: { type: 'string' } } } },
  },
  { $id: 'MedicationCollection', type: 'array', items: { $ref: 'MedicationRecord#' } },
  {
    $id: 'WeightRecord', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'value', 'unit', 'measuredAt', 'createdAt', 'updatedAt', 'pet'],
    properties: { id: stringId, petId: stringId, value: { type: 'number' }, unit: { type: 'string' }, measuredAt: dateTime, createdAt: dateTime, updatedAt: dateTime, pet: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: stringId, name: { type: 'string' } } } },
  },
  { $id: 'WeightCollection', type: 'array', items: { $ref: 'WeightRecord#' } },
  {
    $id: 'Contact', type: 'object', additionalProperties: false,
    required: ['id', 'name', 'category', 'phone', 'address', 'createdAt', 'updatedAt', 'petLinks'],
    properties: { id: stringId, name: { type: 'string' }, category: { type: 'string', enum: ['VETERINARIAN', 'CLINIC', 'PET_SHOP'] }, phone: { type: 'string' }, address: nullable({ type: 'string' }), createdAt: dateTime, updatedAt: dateTime, petLinks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['pet'], properties: { pet: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: stringId, name: { type: 'string' } } } } } } },
  },
  { $id: 'ContactCollection', type: 'array', items: { $ref: 'Contact#' } },
  {
    $id: 'Reminder', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'sourceType', 'sourceId', 'subject', 'triggerAt', 'recurrence', 'active', 'state', 'createdAt', 'updatedAt', 'pet', 'scheduleGuidance'],
    properties: { id: stringId, petId: stringId, sourceType: { type: 'string', enum: ['CUSTOM', 'VACCINE', 'MEDICATION'] }, sourceId: nullable(stringId), subject: { type: 'string' }, triggerAt: dateTime, recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] }, active: { type: 'boolean' }, state: { type: 'string', enum: ['EXACT', 'INEXACT', 'NOTIFICATION_DENIED', 'FAILED'] }, createdAt: dateTime, updatedAt: dateTime, scheduleGuidance: { type: 'string' }, pet: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: stringId, name: { type: 'string' } } } },
  },
  { $id: 'ReminderCollection', type: 'array', items: { $ref: 'Reminder#' } },
  {
    $id: 'ReminderPreparation', type: 'object', additionalProperties: false,
    required: ['petId', 'sourceType', 'sourceId', 'subject', 'triggerAt', 'recurrence'],
    properties: { petId: stringId, sourceType: { type: 'string', enum: ['VACCINE', 'MEDICATION'] }, sourceId: stringId, subject: { type: 'string' }, triggerAt: dateTime, recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] } },
  },
  {
    $id: 'ReminderHistory', type: 'object', additionalProperties: false,
    required: ['id', 'reminderId', 'petId', 'sourceType', 'sourceId', 'occurrenceAt', 'state', 'createdAt', 'pet', 'scheduleGuidance'],
    properties: { id: stringId, reminderId: stringId, petId: stringId, sourceType: { type: 'string', enum: ['CUSTOM', 'VACCINE', 'MEDICATION'] }, sourceId: nullable(stringId), occurrenceAt: dateTime, state: { type: 'string', enum: ['EXACT', 'INEXACT', 'NOTIFICATION_DENIED', 'FAILED'] }, createdAt: dateTime, scheduleGuidance: { type: 'string' }, pet: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: stringId, name: { type: 'string' } } } },
  },
  { $id: 'ReminderHistoryCollection', type: 'array', items: { $ref: 'ReminderHistory#' } },
  {
    $id: 'DemoResetResponse', type: 'object', additionalProperties: false,
    required: ['account', 'scenarioRevision'],
    properties: { account: { $ref: 'Account#' }, scenarioRevision: { type: 'string', minLength: 1 } },
  },
  { $id: 'MessageResponse', type: 'object', additionalProperties: false, required: ['message'], properties: { message: { type: 'string' } } },
  { $id: 'HealthResponse', type: 'object', additionalProperties: false, required: ['status', 'version'], properties: { status: { type: 'string', const: 'ok' }, version: { type: 'string', minLength: 1 } } },
  { $id: 'TelemetrySummary', type: 'object', additionalProperties: false, required: ['completionRate', 'completedSteps', 'totalSteps'], properties: { completionRate: { type: 'number' }, completedSteps: { type: 'integer' }, totalSteps: { type: 'integer' } } },
] as const

const routineActivityId = '00000000-0000-4000-8000-000000000000'

const petCreateCommandSchema = {
  $id: 'CreatePetCommand', type: 'object', additionalProperties: false,
  required: ['type', 'name', 'species'],
  properties: { type: { const: 'CREATE_PET' }, resourceId: stringId, name: { type: 'string', minLength: 1, maxLength: 120 }, species: { type: 'string', enum: ['DOG', 'CAT'] }, breed: nullable({ type: 'string', maxLength: 120 }), birthDate: nullable({ type: 'string', format: 'date' }) },
  examples: [{ type: 'CREATE_PET', name: 'Luna', species: 'DOG', breed: 'SRD', birthDate: '2020-04-12' }],
} as const

const petUpdateCommandSchema = {
  $id: 'UpdatePetCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'baseVersion'],
  properties: { type: { const: 'UPDATE_PET' }, resourceId: stringId, baseVersion: { type: 'integer', minimum: 1 }, name: { type: 'string', minLength: 1, maxLength: 120 }, species: { type: 'string', enum: ['DOG', 'CAT'] }, breed: nullable({ type: 'string', maxLength: 120 }), birthDate: nullable({ type: 'string', format: 'date' }) },
} as const

const petDeleteCommandSchema = {
  $id: 'DeletePetCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'baseVersion'],
  properties: { type: { const: 'DELETE_PET' }, resourceId: stringId, baseVersion: { type: 'integer', minimum: 1 } },
} as const

const reminderCreateCommandSchema = {
  $id: 'CreateReminderCommand', type: 'object', additionalProperties: false,
  required: ['type', 'petId', 'sourceType', 'subject', 'triggerAt', 'recurrence'],
  properties: { type: { const: 'CREATE_REMINDER' }, resourceId: stringId, petId: stringId, sourceType: { type: 'string', enum: ['CUSTOM', 'VACCINE', 'MEDICATION'] }, sourceId: nullable(stringId), subject: { type: 'string', minLength: 1, maxLength: 160 }, triggerAt: { type: 'string', format: 'date-time' }, recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] } },
} as const

const reminderUpdateCommandSchema = {
  $id: 'UpdateReminderCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'baseVersion'],
  properties: { type: { const: 'UPDATE_REMINDER' }, resourceId: stringId, baseVersion: { type: 'integer', minimum: 1 }, subject: { type: 'string', minLength: 1, maxLength: 160 }, triggerAt: { type: 'string', format: 'date-time' }, recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] }, active: { type: 'boolean' } },
} as const

const reminderDeleteCommandSchema = {
  $id: 'DeleteReminderCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'baseVersion'],
  properties: { type: { const: 'DELETE_REMINDER' }, resourceId: stringId, baseVersion: { type: 'integer', minimum: 1 } },
} as const

const routineCreateCommandSchema = {
  $id: 'CreateRoutineActivityCommand', type: 'object', additionalProperties: false,
  required: ['type', 'petId', 'title'],
  properties: { type: { const: 'CREATE_ROUTINE_ACTIVITY' }, resourceId: stringId, petId: stringId, title: { type: 'string', minLength: 1, maxLength: 160 } },
  examples: [{ type: 'CREATE_ROUTINE_ACTIVITY', petId: routineActivityId, title: 'Dar ração' }],
} as const

const routineUpdateCommandSchema = {
  $id: 'UpdateRoutineActivityCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'baseVersion'],
  properties: { type: { const: 'UPDATE_ROUTINE_ACTIVITY' }, resourceId: stringId, title: { type: 'string', minLength: 1, maxLength: 160 }, active: { type: 'boolean' }, baseVersion: { type: 'integer', minimum: 1 } },
  examples: [{ type: 'UPDATE_ROUTINE_ACTIVITY', resourceId: routineActivityId, baseVersion: 1, title: 'Dar ração pela manhã' }],
} as const

const routineDeleteCommandSchema = {
  $id: 'DeleteRoutineActivityCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'baseVersion'],
  properties: { type: { const: 'DELETE_ROUTINE_ACTIVITY' }, resourceId: stringId, baseVersion: { type: 'integer', minimum: 1 } },
  examples: [{ type: 'DELETE_ROUTINE_ACTIVITY', resourceId: routineActivityId, baseVersion: 2 }],
} as const

const routineCompleteCommandSchema = {
  $id: 'CompleteRoutineActivityCommand', type: 'object', additionalProperties: false,
  required: ['type', 'resourceId', 'date'],
  properties: { type: { const: 'COMPLETE_ROUTINE_ACTIVITY' }, resourceId: stringId, completionId: stringId, date: { type: 'string', format: 'date' } },
  examples: [{ type: 'COMPLETE_ROUTINE_ACTIVITY', resourceId: routineActivityId, date: '2026-08-16' }],
} as const

const routineCommandReferences = [
  { $ref: 'CreatePetCommand#' },
  { $ref: 'UpdatePetCommand#' },
  { $ref: 'DeletePetCommand#' },
  { $ref: 'CreateReminderCommand#' },
  { $ref: 'UpdateReminderCommand#' },
  { $ref: 'DeleteReminderCommand#' },
  { $ref: 'CreateRoutineActivityCommand#' },
  { $ref: 'UpdateRoutineActivityCommand#' },
  { $ref: 'DeleteRoutineActivityCommand#' },
  { $ref: 'CompleteRoutineActivityCommand#' },
] as const

const syncResourceReferences = [
  { $ref: 'SyncPetResource#' },
  { $ref: 'SyncReminderResource#' },
  { $ref: 'SyncRoutineActivityResource#' },
  { $ref: 'SyncRoutineCompletionResource#' },
  { $ref: 'SyncTombstone#' },
] as const

const syncError = {
  type: 'object', additionalProperties: false, required: ['code', 'message'],
  properties: { code: { type: 'string' }, message: { type: 'string' }, details: { type: 'object', additionalProperties: true } },
} as const

const syncChangeVariant = (resourceType: 'PET' | 'REMINDER' | 'ROUTINE_ACTIVITY' | 'ROUTINE_COMPLETION', operation: 'UPSERT' | 'DELETE', payloadRef: string) => ({
  type: 'object', additionalProperties: false,
  required: ['sequence', 'resourceType', 'resourceId', 'operation', 'version', 'payloadVersion', 'payload', 'occurredAt'],
  properties: {
    sequence: { type: 'integer', minimum: 1 }, resourceType: { enum: [resourceType] }, resourceId: stringId,
    operation: { enum: [operation] }, version: { type: 'integer', minimum: 1 }, payloadVersion: { enum: [1] },
    payload: operation === 'DELETE'
      ? { type: 'object', additionalProperties: false, required: ['resourceType', 'resourceId', 'version', 'deletedAt', 'tombstone'], properties: { resourceType: { const: resourceType }, resourceId: stringId, version: { type: 'integer', minimum: 1 }, deletedAt: dateTime, tombstone: { const: true } } }
      : { $ref: payloadRef }, occurredAt: dateTime,
  },
})

// Schemas for the canonical synchronization contract. They are registered before
// the routes so validation and the local OpenAPI document share one source.
export const syncSchemas = [
  petCreateCommandSchema,
  petUpdateCommandSchema,
  petDeleteCommandSchema,
  reminderCreateCommandSchema,
  reminderUpdateCommandSchema,
  reminderDeleteCommandSchema,
  routineCreateCommandSchema,
  routineUpdateCommandSchema,
  routineDeleteCommandSchema,
  routineCompleteCommandSchema,
  {
    $id: 'SyncPetResource', type: 'object', additionalProperties: false,
    required: ['id', 'name', 'species', 'breed', 'birthDate', 'version', 'createdAt', 'updatedAt', 'deletedAt'],
    properties: { id: stringId, name: { type: 'string', minLength: 1 }, species: { type: 'string', enum: ['DOG', 'CAT'] }, breed: nullable({ type: 'string' }), birthDate: nullable({ type: 'string', format: 'date' }), version: { type: 'integer', minimum: 1 }, createdAt: dateTime, updatedAt: dateTime, deletedAt: nullable(dateTime) },
  },
  {
    $id: 'SyncReminderResource', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'sourceType', 'sourceId', 'subject', 'triggerAt', 'recurrence', 'active', 'state', 'version', 'createdAt', 'updatedAt', 'deletedAt'],
    properties: { id: stringId, petId: stringId, sourceType: { type: 'string', enum: ['CUSTOM', 'VACCINE', 'MEDICATION'] }, sourceId: nullable(stringId), subject: { type: 'string', minLength: 1 }, triggerAt: dateTime, recurrence: { type: 'string', enum: ['ONCE', 'DAILY', 'WEEKDAYS'] }, active: { type: 'boolean' }, state: { type: 'string', enum: ['EXACT', 'INEXACT', 'NOTIFICATION_DENIED', 'FAILED'] }, version: { type: 'integer', minimum: 1 }, createdAt: dateTime, updatedAt: dateTime, deletedAt: nullable(dateTime) },
  },
  {
    $id: 'SyncRoutineActivityResource', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'title', 'active', 'version', 'createdAt', 'updatedAt', 'deletedAt'],
    properties: { id: stringId, petId: stringId, title: { type: 'string', minLength: 1, maxLength: 160 }, active: { type: 'boolean' }, version: { type: 'integer', minimum: 1 }, createdAt: dateTime, updatedAt: dateTime, deletedAt: nullable(dateTime) },
  },
  {
    $id: 'SyncRoutineCompletionResource', type: 'object', additionalProperties: false,
    required: ['id', 'activityId', 'date', 'completedAt', 'version', 'createdAt', 'updatedAt', 'deletedAt'],
    properties: { id: stringId, activityId: stringId, date: { type: 'string', format: 'date' }, completedAt: dateTime, version: { type: 'integer', minimum: 1 }, createdAt: dateTime, updatedAt: dateTime, deletedAt: nullable(dateTime) },
  },
  {
    $id: 'SyncTombstone', type: 'object', additionalProperties: false,
    required: ['resourceType', 'resourceId', 'version', 'deletedAt', 'tombstone'],
    properties: { resourceType: { type: 'string', enum: ['PET', 'REMINDER', 'ROUTINE_ACTIVITY', 'ROUTINE_COMPLETION'] }, resourceId: stringId, version: { type: 'integer', minimum: 1 }, deletedAt: dateTime, tombstone: { const: true } },
  },
  {
    $id: 'AccountEntitlement', type: 'object', additionalProperties: false,
    required: ['plan', 'maxPets', 'activePetCount'],
    properties: { plan: { type: 'string', enum: ['FREE'] }, maxPets: { type: 'integer', minimum: 0 }, activePetCount: { type: 'integer', minimum: 0 }, updatedAt: dateTime },
  },
  {
    $id: 'SyncMutation', type: 'object', additionalProperties: false,
    required: ['installationId', 'sequence', 'operationId', 'command'],
    properties: {
      installationId: { type: 'string', minLength: 1, maxLength: 120 }, sequence: { type: 'integer', minimum: 1 }, operationId: { type: 'string', minLength: 1, maxLength: 120 }, baseVersion: { type: 'integer', minimum: 1 },
      command: { oneOf: routineCommandReferences },
    },
    examples: [{ installationId: 'android-main', sequence: 1, operationId: 'operation-001', command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: routineActivityId, title: 'Dar ração' } }],
  },
  {
    $id: 'SyncMutationResult', oneOf: [
      { type: 'object', additionalProperties: false, required: ['operationId', 'outcome', 'resource'], properties: { operationId: { type: 'string', minLength: 1 }, outcome: { enum: ['APPLIED'] }, resource: { oneOf: syncResourceReferences } } },
      { type: 'object', additionalProperties: false, required: ['operationId', 'outcome'], properties: { operationId: { type: 'string', minLength: 1 }, outcome: { enum: ['DUPLICATE'] }, resource: { oneOf: syncResourceReferences }, error: syncError }, oneOf: [{ type: 'object', required: ['resource'] }, { type: 'object', required: ['error'] }] },
      { type: 'object', additionalProperties: false, required: ['operationId', 'outcome', 'error'], properties: { operationId: { type: 'string', minLength: 1 }, outcome: { enum: ['CONFLICT'] }, error: syncError } },
      { type: 'object', additionalProperties: false, required: ['operationId', 'outcome', 'error'], properties: { operationId: { type: 'string', minLength: 1 }, outcome: { enum: ['REJECTED'] }, error: syncError } },
      { type: 'object', additionalProperties: false, required: ['operationId', 'outcome', 'error'], properties: { operationId: { type: 'string', minLength: 1 }, outcome: { enum: ['LIMIT_REACHED'] }, error: syncError } },
    ],
    examples: [{ operationId: 'operation-001', outcome: 'APPLIED', resource: { id: routineActivityId, petId: routineActivityId, title: 'Dar ração', active: true, version: 1, updatedAt: '2026-08-16T10:00:00.000Z', deletedAt: null } }, { operationId: 'operation-002', outcome: 'REJECTED', error: { code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' } }],
  },
  { $id: 'SyncMutationRequest', type: 'object', additionalProperties: false, required: ['mutations'], properties: { mutations: { type: 'array', minItems: 1, maxItems: 100, items: { $ref: 'SyncMutation#' } } }, examples: [{ mutations: [{ installationId: 'android-main', sequence: 1, operationId: 'operation-001', command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: routineActivityId, title: 'Dar ração' } }] }] },
  { $id: 'SyncMutationResponse', type: 'object', additionalProperties: false, required: ['results'], properties: { results: { type: 'array', items: { $ref: 'SyncMutationResult#' } } }, examples: [{ results: [{ operationId: 'operation-001', outcome: 'APPLIED', resource: { id: routineActivityId, title: 'Dar ração' } }] }] },
  {
    $id: 'SyncChange', oneOf: [
      syncChangeVariant('PET', 'UPSERT', 'SyncPetResource#'), syncChangeVariant('REMINDER', 'UPSERT', 'SyncReminderResource#'),
      syncChangeVariant('ROUTINE_ACTIVITY', 'UPSERT', 'SyncRoutineActivityResource#'), syncChangeVariant('ROUTINE_COMPLETION', 'UPSERT', 'SyncRoutineCompletionResource#'),
      syncChangeVariant('PET', 'DELETE', 'SyncTombstone#'), syncChangeVariant('REMINDER', 'DELETE', 'SyncTombstone#'),
      syncChangeVariant('ROUTINE_ACTIVITY', 'DELETE', 'SyncTombstone#'), syncChangeVariant('ROUTINE_COMPLETION', 'DELETE', 'SyncTombstone#'),
    ],
  },
  { $id: 'SyncChangePage', type: 'object', additionalProperties: false, required: ['changes', 'nextCursor', 'rebuildRequired'], properties: { changes: { type: 'array', items: { $ref: 'SyncChange#' } }, nextCursor: nullable({ type: 'string' }), rebuildRequired: { type: 'boolean' } }, examples: [{ changes: [], nextCursor: null, rebuildRequired: false }] },
  {
    $id: 'RoutineActivity', type: 'object', additionalProperties: false,
    required: ['id', 'petId', 'title', 'active', 'version', 'updatedAt'], properties: { id: stringId, petId: stringId, title: { type: 'string', minLength: 1, maxLength: 160 }, active: { type: 'boolean' }, version: { type: 'integer', minimum: 1 }, updatedAt: dateTime, deletedAt: nullable(dateTime) },
  },
  {
    $id: 'RoutineCompletion', type: 'object', additionalProperties: false,
    required: ['id', 'activityId', 'date', 'version', 'updatedAt'], properties: { id: stringId, activityId: stringId, date: { type: 'string', format: 'date' }, version: { type: 'integer', minimum: 1 }, updatedAt: dateTime, deletedAt: nullable(dateTime) },
  },
] as const

export const errorResponses = {
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
  403: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
  409: { $ref: 'ErrorResponse#' },
  413: { $ref: 'ErrorResponse#' },
  422: { $ref: 'ErrorResponse#' },
  500: { $ref: 'ErrorResponse#' },
} as const

export const noContentResponse = {
  204: { type: 'null', description: 'Operação concluída sem conteúdo de resposta.' },
} as const
