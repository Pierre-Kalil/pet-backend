export type TombstoneInput = {
  resourceType: string
  resourceId: string
  version: number
  deletedAt: Date
}

export type Tombstone = {
  resourceType: string
  resourceId: string
  version: number
  deletedAt: string
  tombstone: true
}

export const serializeTombstone = (input: TombstoneInput): Tombstone => ({
  resourceType: input.resourceType,
  resourceId: input.resourceId,
  version: input.version,
  deletedAt: input.deletedAt.toISOString(),
  tombstone: true,
})
