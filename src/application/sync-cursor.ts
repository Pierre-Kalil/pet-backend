import { ApplicationError } from './errors.js'

const CURSOR_VERSION = 3

type CursorData = { version: number; accountId: string; sequence: number; mode?: 'incremental' | 'snapshot'; after?: { resourceType: string; resourceId: string }; anchor?: number }
type CursorInput = { accountId: string; sequence: number; mode?: 'incremental' | 'snapshot'; after?: { resourceType: string; resourceId: string }; anchor?: number }

const snapshotTypes = new Set(['PET', 'REMINDER', 'ROUTINE_ACTIVITY', 'ROUTINE_COMPLETION'])

export const encodeCursor = (input: CursorInput): string => {
  if (input.accountId.length === 0 || !Number.isSafeInteger(input.sequence) || input.sequence < 0 || (input.mode === 'snapshot' && (!Number.isSafeInteger(input.anchor) || (input.anchor ?? -1) < 0 || input.after !== undefined && (!snapshotTypes.has(input.after.resourceType) || input.after.resourceId.length === 0)))) {
    throw new ApplicationError({ code: 'CURSOR_INVALID', message: 'O cursor de sincronização é inválido; faça uma reconstrução completa.' })
  }
  const data: CursorData = { version: CURSOR_VERSION, accountId: input.accountId, sequence: input.sequence, mode: input.mode ?? 'incremental', ...(input.after === undefined ? {} : { after: input.after }), ...(input.anchor === undefined ? {} : { anchor: input.anchor }) }
  return Buffer.from(JSON.stringify(data), 'utf8').toString('base64url')
}

export const decodeCursorData = (cursor: string, accountId: string): CursorData => {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<CursorData>
    const mode = parsed.mode ?? 'incremental'
    const snapshotPosition = parsed.after
    if ((parsed.version !== CURSOR_VERSION && parsed.version !== 2 && parsed.version !== 1) || parsed.accountId !== accountId || accountId.length === 0 || !Number.isSafeInteger(parsed.sequence) || (parsed.sequence ?? 0) < 0 || (mode !== 'incremental' && mode !== 'snapshot') || (mode === 'snapshot' && (parsed.version !== CURSOR_VERSION || !Number.isSafeInteger(parsed.anchor) || (parsed.anchor ?? -1) < 0 || (snapshotPosition !== undefined && (typeof snapshotPosition !== 'object' || snapshotPosition === null || !snapshotTypes.has(snapshotPosition.resourceType ?? '') || typeof snapshotPosition.resourceId !== 'string' || snapshotPosition.resourceId.length === 0))))) throw new Error('invalid')
    return { version: parsed.version as number, accountId, sequence: parsed.sequence as number, mode, after: snapshotPosition as CursorData['after'], anchor: parsed.anchor }
  } catch {
    throw new ApplicationError({ code: 'CURSOR_INVALID', message: 'O cursor de sincronização é inválido; faça uma reconstrução completa.' })
  }
}

/** Kept for consumers of the 1.0 application port. */
export const decodeCursor = (cursor: string, accountId: string): number => decodeCursorData(cursor, accountId).sequence
