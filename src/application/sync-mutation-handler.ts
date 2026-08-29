import type { PetService } from './pet-service.js'
import type { ReminderService } from './reminder-service.js'
import type { RoutineService } from './routine-service.js'
import type { MutationExecution, MutationHandler, SyncMutationCommand, SyncMutationInput, SyncResource, SyncTombstone } from './sync-ports.js'
import type { PetSpecies, Recurrence } from '../domain/pet.js'
import type { ReminderSourceType } from '../domain/reminder.js'
import { ApplicationError } from './errors.js'
import { serializeSyncResource, syncChange } from './sync-change-serializer.js'

type Services = { pets: PetService; reminders: ReminderService; routines: RoutineService }

const asRecord = (value: unknown): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new ApplicationError({ code: 'VALIDATION_ERROR', message: 'O comando de sincronização é inválido.' })
  return value as Record<string, unknown>
}

const result = (input: SyncMutationInput, resource: Record<string, unknown>, resourceType: import('./sync-ports.js').SyncResourceType, operation: 'UPSERT' | 'DELETE' = 'UPSERT'): MutationExecution => ({ result: { operationId: input.operationId, outcome: 'APPLIED', resource: operation === 'UPSERT' ? serializeSyncResource(resourceType, resource) : JSON.parse(syncChange(input.accountId, resourceType, resource, operation).payload) as SyncTombstone }, change: syncChange(input.accountId, resourceType, resource, operation) })

export const createSyncMutationHandler = (services: Services): MutationHandler => async (input) => {
  const command = input.command as SyncMutationCommand
  const accountId = input.accountId
  switch (command.type) {
    case 'CREATE_PET': {
      const pet = await services.pets.createPet(accountId, { id: command.resourceId, name: command.name, species: command.species as PetSpecies, breed: command.breed ?? null, birthDate: command.birthDate === undefined || command.birthDate === null ? null : new Date(command.birthDate) })
      const resource = asRecord(pet)
      return result(input, resource, 'PET')
    }
    case 'UPDATE_PET': {
      const pet = await services.pets.updatePet(accountId, command.resourceId, { baseVersion: command.baseVersion, name: command.name, species: command.species as PetSpecies | undefined, breed: command.breed, birthDate: command.birthDate === undefined || command.birthDate === null ? command.birthDate : new Date(command.birthDate) })
      const resource = asRecord(pet)
      return result(input, resource, 'PET')
    }
    case 'DELETE_PET': {
      const pet = asRecord(await services.pets.getPet(accountId, command.resourceId))
      await services.pets.deletePet(accountId, command.resourceId, command.baseVersion)
      return result(input, { id: command.resourceId, version: Number(pet.version ?? command.baseVersion) + 1, deletedAt: new Date() }, 'PET', 'DELETE')
    }
    case 'CREATE_REMINDER': {
      const reminder = asRecord(await services.reminders.confirm(accountId, { id: command.resourceId, petId: command.petId, sourceType: command.sourceType as ReminderSourceType, sourceId: command.sourceId, subject: command.subject, triggerAt: new Date(command.triggerAt), recurrence: command.recurrence as Recurrence }))
      return result(input, reminder, 'REMINDER')
    }
    case 'UPDATE_REMINDER': {
      const reminder = asRecord(await services.reminders.update(accountId, command.resourceId, { baseVersion: command.baseVersion, subject: command.subject, triggerAt: command.triggerAt === undefined ? undefined : new Date(command.triggerAt), recurrence: command.recurrence as Recurrence | undefined, active: command.active }))
      return result(input, reminder, 'REMINDER')
    }
    case 'DELETE_REMINDER': {
      const reminder = asRecord(await services.reminders.get(accountId, command.resourceId))
      await services.reminders.delete(accountId, command.resourceId)
      return result(input, { id: command.resourceId, version: Number(reminder.version ?? command.baseVersion) + 1, deletedAt: new Date() }, 'REMINDER', 'DELETE')
    }
    case 'CREATE_ROUTINE_ACTIVITY': {
      const activity = asRecord(await services.routines.createActivity(accountId, { id: command.resourceId, petId: command.petId, title: command.title }))
      return result(input, activity, 'ROUTINE_ACTIVITY')
    }
    case 'UPDATE_ROUTINE_ACTIVITY': {
      const activity = asRecord(await services.routines.updateActivity(accountId, command.resourceId, { baseVersion: command.baseVersion, title: command.title, active: command.active }))
      return result(input, activity, 'ROUTINE_ACTIVITY')
    }
    case 'DELETE_ROUTINE_ACTIVITY': {
      const activity = asRecord(await services.routines.deleteActivity(accountId, command.resourceId, command.baseVersion))
      return result(input, activity, 'ROUTINE_ACTIVITY', 'DELETE')
    }
    case 'COMPLETE_ROUTINE_ACTIVITY': {
      const completion = asRecord(await services.routines.complete(accountId, command.resourceId, command.date, command.completionId))
      return result(input, completion, 'ROUTINE_COMPLETION')
    }
    default:
      throw new ApplicationError({ code: 'MUTATION_INVALID', message: 'O comando de sincronização não é permitido.' })
  }
}
