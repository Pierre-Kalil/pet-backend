import { ApplicationError } from './errors.js'
import type { RoutineActivity, RoutineCompletion, RoutineRepository } from './routine-ports.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export class RoutineService {
  public constructor(private readonly routines: RoutineRepository) {}

  public async createActivity(accountId: string, input: { id?: string; petId: string; title: string }): Promise<RoutineActivity> {
    const title = this.validateTitle(input.title)
    try {
      return await this.routines.createActivity({ accountId, id: input.id, petId: input.petId, title })
    } catch (error) {
      if (error instanceof Error && error.message === 'Pet não encontrado.') throw this.notFound()
      throw error
    }
  }

  public async listActivities(accountId: string): Promise<RoutineActivity[]> { return this.routines.listActivities(accountId) }

  public async getActivity(accountId: string, activityId: string): Promise<RoutineActivity> {
    return this.require(await this.routines.findActivity(accountId, activityId))
  }

  public async updateActivity(accountId: string, activityId: string, input: { title?: string; active?: boolean; baseVersion: number }): Promise<RoutineActivity> {
    if (!Number.isInteger(input.baseVersion) || input.baseVersion < 1) throw this.validation('A versão base da atividade é inválida.')
    const title = input.title === undefined ? undefined : this.validateTitle(input.title)
    const updated = await this.routines.updateActivity(accountId, activityId, { ...input, title })
    if (updated !== null) return updated
    await this.require(this.routines.findActivity(accountId, activityId))
    throw this.conflict()
  }

  public async deleteActivity(accountId: string, activityId: string, baseVersion: number): Promise<RoutineActivity> {
    if (!Number.isInteger(baseVersion) || baseVersion < 1) throw this.validation('A versão base da atividade é inválida.')
    const deleted = await this.routines.deleteActivity(accountId, activityId, baseVersion)
    if (deleted !== null) return deleted
    await this.require(this.routines.findActivity(accountId, activityId))
    throw this.conflict()
  }

  public async complete(accountId: string, activityId: string, date: string, completionId?: string): Promise<RoutineCompletion> {
    this.validateDate(date)
    try {
      return await this.routines.upsertCompletion({ accountId, activityId, date, id: completionId })
    } catch (error) {
      if (error instanceof Error && error.message === 'Atividade não encontrada.') throw this.notFound()
      throw error
    }
  }

  public async getCompletion(accountId: string, activityId: string, date: string): Promise<RoutineCompletion> {
    this.validateDate(date)
    return this.require(await this.routines.findCompletion(accountId, activityId, date))
  }

  private validateTitle(title: string): string {
    const normalized = title.trim()
    if (normalized.length === 0 || normalized.length > 160) throw this.validation('O título da atividade deve ter entre 1 e 160 caracteres.')
    return normalized
  }

  private validateDate(date: string): void {
    if (!DATE_PATTERN.test(date)) throw this.validation('A data da conclusão deve usar o formato AAAA-MM-DD.')
    const parsed = new Date(`${date}T00:00:00Z`)
    if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) throw this.validation('A data da conclusão não existe no calendário.')
  }

  private require<T>(value: T | null): T {
    if (value === null) throw this.notFound()
    return value
  }

  private notFound(): ApplicationError { return new ApplicationError({ code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' }) }
  private conflict(): ApplicationError { return new ApplicationError({ code: 'VERSION_CONFLICT', message: 'A atividade foi alterada por outra instalação.' }) }
  private validation(message: string): ApplicationError { return new ApplicationError({ code: 'VALIDATION_ERROR', message }) }
}
