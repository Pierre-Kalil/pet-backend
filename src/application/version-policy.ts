import { createHash } from 'node:crypto'

export type VersionCheck = { accepted: boolean; nextVersion: number; reason?: 'VERSION_CONFLICT' | 'INVALID_VERSION' }

export const checkVersion = (currentVersion: number, baseVersion: number | undefined): VersionCheck => {
  if (currentVersion < 1 || (baseVersion !== undefined && baseVersion < 1)) return { accepted: false, nextVersion: currentVersion, reason: 'INVALID_VERSION' }
  if (baseVersion !== undefined && baseVersion !== currentVersion) return { accepted: false, nextVersion: currentVersion, reason: 'VERSION_CONFLICT' }
  return { accepted: true, nextVersion: currentVersion + 1 }
}

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value !== null && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => ({ ...result, [key]: canonicalize((value as Record<string, unknown>)[key]) }), {})
  }
  return value
}

export const canonicalHash = (value: unknown): string => createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex')

export const isValidSequence = (lastSequence: number, sequence: number): boolean => Number.isInteger(sequence) && sequence === lastSequence + 1
