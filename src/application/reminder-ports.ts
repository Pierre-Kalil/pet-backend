import type { Recurrence } from '../domain/pet.js'
import type { ReminderSourceType, ScheduleState } from '../domain/reminder.js'

export type ReminderInput = { id?: string; petId: string; recurrence: Recurrence; sourceId?: string | null; sourceType: ReminderSourceType; subject: string; triggerAt: Date }
export type VersionedReminderInput = Partial<ReminderInput> & { baseVersion?: number; active?: boolean }
export type ReminderFilter = { active?: boolean; sourceType?: ReminderSourceType }

export type ReminderRepository = {
  create(accountId: string, input: ReminderInput, state: ScheduleState): Promise<unknown>
  delete(accountId: string, reminderId: string): Promise<boolean>
  findOwnedPet(accountId: string, petId: string): Promise<boolean>
  findOwned(accountId: string, reminderId: string): Promise<unknown | null>
  findSource(accountId: string, sourceId: string, sourceType: Exclude<ReminderSourceType, 'CUSTOM'>): Promise<ReminderInput | null>
  getScheduleState(accountId: string): Promise<ScheduleState>
  list(accountId: string, filter: ReminderFilter): Promise<unknown[]>
  listHistory(accountId: string, reminderId: string): Promise<unknown[] | null>
  processDue(now: Date): Promise<void>
  update(accountId: string, reminderId: string, input: VersionedReminderInput): Promise<unknown | null>
  updateActive(accountId: string, reminderId: string, active: boolean, state: ScheduleState): Promise<unknown | null>
}
