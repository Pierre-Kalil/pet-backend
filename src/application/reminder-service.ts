import { ApplicationError } from './errors.js'
import type { ReminderFilter, ReminderInput, ReminderRepository, VersionedReminderInput } from './reminder-ports.js'
import type { ReminderSourceType, ScheduleState } from '../domain/reminder.js'
import { calculateNextTrigger, getScheduleGuidance } from '../domain/reminder.js'
import type { TelemetryService } from './telemetry-service.js'

export class ReminderService {
  public constructor(private readonly reminders: ReminderRepository, private readonly now: () => Date = () => new Date(), private readonly telemetry?: TelemetryService) {}

  public async prepare(accountId: string, sourceType: Exclude<ReminderSourceType, 'CUSTOM'>, sourceId: string): Promise<ReminderInput> {
    const reminder = await this.reminders.findSource(accountId, sourceId, sourceType)
    if (reminder === null) throw this.notFound()
    const triggerAt = reminder.triggerAt > this.now() ? reminder.triggerAt : calculateNextTrigger({ now: this.now(), recurrence: reminder.recurrence, triggerAt: reminder.triggerAt })
    return triggerAt === null ? reminder : { ...reminder, triggerAt }
  }
  public async confirm(accountId: string, input: ReminderInput): Promise<unknown> {
    this.validate(input)
    await this.validateSource(accountId, input)
    const reminder = await this.reminders.create(accountId, normalize(input), await this.reminders.getScheduleState(accountId))
    await this.telemetry?.recordEvent({ accountId, operation: 'REMINDER_CREATION', onlyFirst: true, type: 'FIRST_REMINDER_CREATED' })
    return reminder
  }
  public async list(accountId: string, filter: ReminderFilter): Promise<unknown[]> { return this.reminders.list(accountId, filter) }
  public async get(accountId: string, reminderId: string): Promise<unknown> { return this.requireResource(await this.reminders.findOwned(accountId, reminderId)) }
  public async update(accountId: string, reminderId: string, input: VersionedReminderInput): Promise<unknown> {
    if (input.subject !== undefined && input.subject.trim().length === 0) throw this.validationError('Informe o assunto do lembrete.')
    if (input.triggerAt !== undefined && input.triggerAt <= this.now()) throw this.validationError('Informe uma data e hora futuras.')
    const updated = await this.reminders.update(accountId, reminderId, normalize(input))
    if (updated !== null) return updated
    if (input.baseVersion !== undefined && await this.reminders.findOwned(accountId, reminderId) !== null) throw new ApplicationError({ code: 'VERSION_CONFLICT', message: 'O recurso foi alterado por outra instalação.' })
    throw this.notFound()
  }
  public async setActive(accountId: string, reminderId: string, active: boolean): Promise<unknown> { return this.requireResource(await this.reminders.updateActive(accountId, reminderId, active, await this.reminders.getScheduleState(accountId))) }
  public async delete(accountId: string, reminderId: string): Promise<void> { if (!await this.reminders.delete(accountId, reminderId)) throw this.notFound() }
  public async history(accountId: string, reminderId: string): Promise<unknown[]> { return this.requireResource(await this.reminders.listHistory(accountId, reminderId)) }

  private async validateSource(accountId: string, input: ReminderInput): Promise<void> {
    if (!await this.reminders.findOwnedPet(accountId, input.petId)) throw this.notFound()
    if (input.sourceType === 'CUSTOM') return
    if (input.sourceId === undefined || input.sourceId === null) throw this.validationError('Informe o registro de origem do lembrete.')
    const source = await this.reminders.findSource(accountId, input.sourceId, input.sourceType)
    if (source === null || source.petId !== input.petId) throw this.notFound()
  }
  private validate(input: ReminderInput): void {
    if (input.subject.trim().length === 0) throw this.validationError('Informe o assunto do lembrete.')
    if (input.triggerAt <= this.now()) throw this.validationError('Informe uma data e hora futuras.')
    if (input.sourceType === 'CUSTOM' && input.sourceId !== undefined && input.sourceId !== null) throw this.validationError('Lembretes personalizados não possuem registro de origem.')
  }
  private requireResource<T>(resource: T | null): T { if (resource === null) throw this.notFound(); return resource }
  private notFound(): ApplicationError { return new ApplicationError({ code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' }) }
  private validationError(message: string): ApplicationError { return new ApplicationError({ code: 'VALIDATION_ERROR', message }) }
}

const normalize = <T extends Partial<ReminderInput>>(input: T): T => ({ ...input, ...(input.subject === undefined ? {} : { subject: input.subject.trim() }) })

export const withScheduleGuidance = <T extends { state: ScheduleState }>(reminder: T): T & { scheduleGuidance: string } => ({ ...reminder, scheduleGuidance: getScheduleGuidance(reminder.state) })
