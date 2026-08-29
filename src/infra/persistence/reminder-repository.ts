import { Prisma, type PrismaClient, type ReminderSourceType as PrismaReminderSourceType, type ScheduleState as PrismaScheduleState } from '@prisma/client'

import type { ReminderFilter, ReminderInput, ReminderRepository } from '../../application/reminder-ports.js'
import type { ReminderSourceType, ScheduleState } from '../../domain/reminder.js'
import { calculateNextTrigger } from '../../domain/reminder.js'
import type { TelemetryService } from '../../application/telemetry-service.js'
import { ApplicationError } from '../../application/errors.js'

const reminderInclude = { pet: { select: { id: true, name: true } } } as const
const historyInclude = { reminder: { select: { accountId: true } }, pet: { select: { id: true, name: true } } } as const

type PrismaDataClient = PrismaClient | Prisma.TransactionClient

export class PrismaReminderRepository implements ReminderRepository {
  public constructor(private readonly prisma: PrismaDataClient, private readonly telemetry?: TelemetryService) {}

  public async create(accountId: string, input: ReminderInput, state: ScheduleState): Promise<unknown> {
    try {
      return await this.prisma.reminder.create({ data: { accountId, ...input, sourceType: input.sourceType as PrismaReminderSourceType, state: state as PrismaScheduleState }, include: reminderInclude })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApplicationError({ code: 'RESOURCE_ID_CONFLICT', message: 'O identificador do recurso não pode ser usado.' })
      throw error
    }
  }
  public async delete(accountId: string, reminderId: string): Promise<boolean> { return (await this.prisma.reminder.deleteMany({ where: { accountId, id: reminderId } })).count > 0 }
  public async findOwnedPet(accountId: string, petId: string): Promise<boolean> { return (await this.prisma.pet.count({ where: { accountId, id: petId } })) > 0 }
  public async findOwned(accountId: string, reminderId: string): Promise<unknown | null> { return this.prisma.reminder.findFirst({ where: { accountId, id: reminderId }, include: reminderInclude }) }
  public async findSource(accountId: string, sourceId: string, sourceType: Exclude<ReminderSourceType, 'CUSTOM'>): Promise<ReminderInput | null> {
    if (sourceType === 'VACCINE') {
      const vaccine = await this.prisma.vaccineRecord.findFirst({ where: { id: sourceId, pet: { accountId } }, select: { id: true, name: true, nextAppliedAt: true, petId: true } })
      return vaccine === null || vaccine.nextAppliedAt === null ? null : { petId: vaccine.petId, sourceId: vaccine.id, sourceType, subject: `Vacina: ${vaccine.name}`, triggerAt: vaccine.nextAppliedAt, recurrence: 'ONCE' }
    }
    const medication = await this.prisma.medicationRecord.findFirst({ where: { id: sourceId, pet: { accountId } }, select: { id: true, name: true, petId: true, recurrence: true, startedAt: true, time: true } })
    if (medication === null) return null
    const [hours, minutes] = medication.time.split(':').map(Number)
    const triggerAt = new Date(medication.startedAt)
    triggerAt.setUTCHours(hours, minutes, 0, 0)
    return { petId: medication.petId, sourceId: medication.id, sourceType, subject: `Medicamento: ${medication.name}`, triggerAt, recurrence: medication.recurrence }
  }
  public async getScheduleState(accountId: string): Promise<ScheduleState> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId }, select: { notificationsEnabled: true } })
    return account?.notificationsEnabled === false ? 'NOTIFICATION_DENIED' : 'EXACT'
  }
  public async list(accountId: string, filter: ReminderFilter): Promise<unknown[]> { return this.prisma.reminder.findMany({ where: { accountId, ...(filter.active === undefined ? {} : { active: filter.active }), ...(filter.sourceType === undefined ? {} : { sourceType: filter.sourceType as PrismaReminderSourceType }) }, include: reminderInclude, orderBy: { triggerAt: 'asc' } }) }
  public async listHistory(accountId: string, reminderId: string): Promise<unknown[] | null> {
    const reminder = await this.prisma.reminder.findFirst({ where: { accountId, id: reminderId }, select: { id: true } })
    return reminder === null ? null : this.prisma.notificationHistory.findMany({ where: { reminderId }, include: historyInclude, orderBy: { occurrenceAt: 'desc' } })
  }
  public async update(accountId: string, reminderId: string, input: Partial<ReminderInput> & { baseVersion?: number; active?: boolean }): Promise<unknown | null> {
    const { baseVersion, ...changes } = input
    const result = await this.prisma.reminder.updateMany({ where: { accountId, id: reminderId, ...(baseVersion === undefined ? {} : { version: baseVersion, deletedAt: null }) }, data: { ...changes, ...(changes.sourceType === undefined ? {} : { sourceType: changes.sourceType as PrismaReminderSourceType }), ...(baseVersion === undefined ? {} : { version: { increment: 1 } }) } })
    return result.count === 0 ? null : this.findOwned(accountId, reminderId)
  }
  public async updateActive(accountId: string, reminderId: string, active: boolean, state: ScheduleState): Promise<unknown | null> {
    const result = await this.prisma.reminder.updateMany({ where: { accountId, id: reminderId }, data: { active, state: state as PrismaScheduleState } })
    return result.count === 0 ? null : this.findOwned(accountId, reminderId)
  }
  public async processDue(now: Date): Promise<void> {
    const dueReminders = await this.prisma.reminder.findMany({ where: { active: true, triggerAt: { lte: now } }, include: { account: { select: { notificationsEnabled: true } } } })
    await Promise.all(dueReminders.map(async (reminder) => {
      try {
        const state: ScheduleState = reminder.account.notificationsEnabled
          ? reminder.triggerAt < now ? 'INEXACT' : 'EXACT'
          : 'NOTIFICATION_DENIED'
        const nextTrigger = calculateNextTrigger({ now, recurrence: reminder.recurrence, triggerAt: reminder.triggerAt })
        await this.transaction(async (transaction) => {
          await transaction.notificationHistory.upsert({ where: { reminderId_occurrenceAt: { reminderId: reminder.id, occurrenceAt: reminder.triggerAt } }, create: { reminderId: reminder.id, petId: reminder.petId, sourceId: reminder.sourceId, sourceType: reminder.sourceType, occurrenceAt: reminder.triggerAt, state: state as PrismaScheduleState }, update: {} })
          await transaction.reminder.update({ where: { id: reminder.id }, data: { active: nextTrigger !== null, triggerAt: nextTrigger ?? reminder.triggerAt, state: state as PrismaScheduleState } })
        })
      } catch {
        await this.prisma.reminder.updateMany({ where: { id: reminder.id }, data: { state: 'FAILED' } })
        await this.telemetry?.recordEvent({ accountId: reminder.accountId, operation: 'REMINDER_PROCESSING', type: 'NON_FATAL_FAILURE' })
      }
    }))
  }
  private async transaction<T>(work: (transaction: PrismaDataClient) => Promise<T>): Promise<T> {
    if ('$transaction' in this.prisma) return this.prisma.$transaction((transaction) => work(transaction))
    return work(this.prisma)
  }
}
