import type { ChangeEntry, SyncResource, SyncResourceType, SyncTombstone } from './sync-ports.js'

type PublicRecord = Record<string, unknown>

const iso = (value: unknown): unknown => value instanceof Date ? value.toISOString() : value
const field = (resource: PublicRecord, key: string): unknown => iso(resource[key])
const timestamp = (resource: PublicRecord, key: string, fallback: string): string => {
  const value = field(resource, key)
  return typeof value === 'string' ? value : fallback
}

/** Canonical, allow-listed representation used by both mutation results and the feed. */
export const serializeSyncResource = (resourceType: SyncResourceType, resource: PublicRecord): SyncResource => {
  const updatedAt = timestamp(resource, 'updatedAt', new Date().toISOString())
  const common = { id: String(resource.id), version: Number(resource.version ?? 1), createdAt: timestamp(resource, 'createdAt', updatedAt), updatedAt, deletedAt: field(resource, 'deletedAt') === null ? null : timestamp(resource, 'deletedAt', updatedAt) }
  switch (resourceType) {
    case 'PET': return { ...common, name: String(resource.name), species: resource.species as 'DOG' | 'CAT', breed: resource.breed === null ? null : String(resource.breed ?? ''), birthDate: resource.birthDate === null ? null : typeof field(resource, 'birthDate') === 'string' ? String(field(resource, 'birthDate')).slice(0, 10) : null }
    case 'REMINDER': return { ...common, petId: String(resource.petId), sourceType: resource.sourceType as 'CUSTOM' | 'VACCINE' | 'MEDICATION', sourceId: resource.sourceId === null || resource.sourceId === undefined ? null : String(resource.sourceId), subject: String(resource.subject), triggerAt: timestamp(resource, 'triggerAt', updatedAt), recurrence: resource.recurrence as 'ONCE' | 'DAILY' | 'WEEKDAYS', active: resource.active === true, state: resource.state as 'EXACT' | 'INEXACT' | 'NOTIFICATION_DENIED' | 'FAILED' }
    case 'ROUTINE_ACTIVITY': return { ...common, petId: String(resource.petId), title: String(resource.title), active: resource.active === true }
    case 'ROUTINE_COMPLETION': return { ...common, activityId: String(resource.activityId), date: String(resource.date), completedAt: timestamp(resource, 'completedAt', updatedAt) }
  }
}

export const serializeTombstone = <Type extends SyncResourceType>(resourceType: Type, resourceId: string, version: number, deletedAt: Date = new Date()): SyncTombstone<Type> => ({ resourceType, resourceId, version, deletedAt: deletedAt.toISOString(), tombstone: true })

export const syncChange = (accountId: string, resourceType: SyncResourceType, resource: PublicRecord, operation: 'UPSERT' | 'DELETE' = 'UPSERT'): Omit<ChangeEntry, 'sequence' | 'createdAt'> => {
  const version = Number(resource.version ?? 1)
  return {
    accountId, resourceType, resourceId: String(resource.id ?? resource.resourceId), operation, version,
    payload: JSON.stringify(operation === 'DELETE' ? serializeTombstone(resourceType, String(resource.id ?? resource.resourceId), version, resource.deletedAt instanceof Date ? resource.deletedAt : new Date()) : serializeSyncResource(resourceType, resource)),
  }
}
