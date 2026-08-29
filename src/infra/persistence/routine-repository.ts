import { Prisma, type PrismaClient } from '@prisma/client'
import type { RoutineRepository } from '../../application/routine-ports.js'
import { ApplicationError } from '../../application/errors.js'

type PrismaDataClient = PrismaClient | Prisma.TransactionClient

export class PrismaRoutineRepository implements RoutineRepository {
  public constructor(private readonly prisma: PrismaDataClient) {}
  public async createActivity(input: { accountId: string; id?: string; petId: string; title: string }) {
    const pet = await this.prisma.pet.findFirst({ where: { id: input.petId, accountId: input.accountId, deletedAt: null }, select: { id: true } })
    if (pet === null) throw new Error('Pet não encontrado.')
    try { return await this.prisma.routineActivity.create({ data: input }) } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApplicationError({ code: 'RESOURCE_ID_CONFLICT', message: 'O identificador do recurso não pode ser usado.' })
      throw error
    }
  }
  public async findActivity(accountId: string, id: string) { return this.prisma.routineActivity.findFirst({ where: { accountId, id } }) }
  public async listActivities(accountId: string) { return this.prisma.routineActivity.findMany({ where: { accountId }, orderBy: { updatedAt: 'desc' } }) }
  public async updateActivity(accountId: string, id: string, input: { title?: string; active?: boolean; baseVersion: number }) {
    const result = await this.prisma.routineActivity.updateMany({ where: { accountId, id, version: input.baseVersion }, data: { ...(input.title === undefined ? {} : { title: input.title }), ...(input.active === undefined ? {} : { active: input.active }), version: { increment: 1 } } })
    return result.count === 0 ? null : this.findActivity(accountId, id)
  }
  public async deleteActivity(accountId: string, id: string, baseVersion: number) {
    const result = await this.prisma.routineActivity.updateMany({ where: { accountId, id, version: baseVersion, deletedAt: null }, data: { active: false, deletedAt: new Date(), version: { increment: 1 } } })
    return result.count === 0 ? null : this.findActivity(accountId, id)
  }
  public async upsertCompletion(input: { accountId: string; id?: string; activityId: string; date: string }) {
    const activity = await this.prisma.routineActivity.findFirst({ where: { id: input.activityId, accountId: input.accountId, deletedAt: null }, select: { id: true } })
    if (activity === null) throw new Error('Atividade não encontrada.')
    const { id, ...key } = input
    const existing = await this.prisma.routineCompletion.findUnique({ where: { accountId_activityId_date: key } })
    if (existing !== null) {
      if (id !== undefined && existing.id !== id) throw new ApplicationError({ code: 'RESOURCE_ID_CONFLICT', message: 'O identificador do recurso não pode ser usado.' })
      return existing
    }
    try {
      return await this.prisma.routineCompletion.create({ data: { ...key, ...(id === undefined ? {} : { id }) } })
    } catch (error) {
      // A competing completion can win after the preflight read. Re-read the
      // public uniqueness key so the outcome is deterministic and never aliases IDs.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error
      const concurrent = await this.prisma.routineCompletion.findUnique({ where: { accountId_activityId_date: key } })
      if (concurrent !== null && (id === undefined || concurrent.id === id)) return concurrent
      throw new ApplicationError({ code: 'RESOURCE_ID_CONFLICT', message: 'O identificador do recurso não pode ser usado.' })
    }
  }
  public async findCompletion(accountId: string, activityId: string, date: string) { return this.prisma.routineCompletion.findUnique({ where: { accountId_activityId_date: { accountId, activityId, date } } }) }
}
