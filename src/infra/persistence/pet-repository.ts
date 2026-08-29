import { Prisma, type PrismaClient } from '@prisma/client'

import type { ContactInput, MedicationInput, PetInput, PetRepository, StoredPhoto, VaccineInput, WeightInput } from '../../application/pet-ports.js'
import { ApplicationError } from '../../application/errors.js'
import { MAX_PETS_PER_ACCOUNT, type Pet } from '../../domain/pet.js'

const petSelect = {
  id: true, name: true, species: true, breed: true, birthDate: true, age: true,
  version: true, updatedAt: true, deletedAt: true,
  photo: { select: { altText: true, mimeType: true } },
} as const

const photoSelect = { path: true, mimeType: true, altText: true } as const
const contactInclude = { petLinks: { include: { pet: { select: { id: true, name: true } } } } } as const

type PrismaDataClient = PrismaClient | Prisma.TransactionClient

export class PrismaPetRepository implements PetRepository {
  public constructor(private readonly prisma: PrismaDataClient) {}

  public async countByAccount(accountId: string): Promise<number> { return this.prisma.pet.count({ where: { accountId, deletedAt: null } }) }

  public async createPet(accountId: string, input: PetInput): Promise<Pet> {
    try {
      return await this.transaction(async (transaction) => {
        const entitlement = await transaction.accountEntitlement.upsert({ where: { accountId }, create: { accountId, plan: 'FREE', maxPets: MAX_PETS_PER_ACCOUNT }, update: {} })
        const activeCount = await transaction.pet.count({ where: { accountId, deletedAt: null } })
        if (activeCount >= entitlement.maxPets) throw this.limitError(entitlement.maxPets, activeCount)
        const occupiedSlots = await transaction.pet.findMany({ where: { accountId }, select: { slot: true } })
        const slot = Array.from({ length: occupiedSlots.length + MAX_PETS_PER_ACCOUNT + 1 }, (_, index) => index + 1).find((candidate) => !occupiedSlots.some((pet) => pet.slot === candidate)) ?? occupiedSlots.length + 1
        return transaction.pet.create({ data: { accountId, slot, ...input }, select: petSelect })
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target ?? '')
        if (target.includes('id')) throw new ApplicationError({ code: 'RESOURCE_ID_CONFLICT', message: 'O identificador do recurso não pode ser usado.' })
        throw this.limitError(MAX_PETS_PER_ACCOUNT, MAX_PETS_PER_ACCOUNT)
      }
      throw error
    }
  }

  public async reactivatePet(accountId: string, petId: string, input: PetInput, baseVersion?: number): Promise<Pet | null> {
    return this.transaction(async (transaction) => {
      const entitlement = await transaction.accountEntitlement.upsert({ where: { accountId }, create: { accountId, plan: 'FREE', maxPets: MAX_PETS_PER_ACCOUNT }, update: {} })
      const activeCount = await transaction.pet.count({ where: { accountId, deletedAt: null } })
      if (activeCount >= entitlement.maxPets) throw this.limitError(entitlement.maxPets, activeCount)
      const result = await transaction.pet.updateMany({ where: { id: petId, accountId, deletedAt: { not: null }, ...(baseVersion === undefined ? {} : { version: baseVersion }) }, data: { ...input, deletedAt: null, version: { increment: 1 } } })
      return result.count === 0 ? null : transaction.pet.findUnique({ where: { id: petId }, select: petSelect })
    })
  }

  public async listPets(accountId: string): Promise<Pet[]> { return this.prisma.pet.findMany({ where: { accountId, deletedAt: null }, orderBy: { createdAt: 'asc' }, select: petSelect }) }
  public async findOwnedPet(accountId: string, petId: string): Promise<Pet | null> { return this.prisma.pet.findFirst({ where: { id: petId, accountId, deletedAt: null }, select: petSelect }) }
  public async updatePet(accountId: string, petId: string, input: Partial<PetInput> & { baseVersion?: number }): Promise<Pet | null> {
    const { baseVersion, ...changes } = input
    const result = await this.prisma.pet.updateMany({ where: { id: petId, accountId, ...(baseVersion === undefined ? {} : { version: baseVersion, deletedAt: null }) }, data: { ...changes, ...(baseVersion === undefined ? {} : { version: { increment: 1 } }) } })
    return result.count === 0 ? null : this.findOwnedPet(accountId, petId)
  }

  public async deletePet(accountId: string, petId: string, baseVersion?: number): Promise<StoredPhoto | null> {
    return this.transaction(async (transaction) => {
      const pet = await transaction.pet.findFirst({ where: { id: petId, accountId, deletedAt: null, ...(baseVersion === undefined ? {} : { version: baseVersion }) }, select: { photo: { select: photoSelect } } })
      if (pet === null) return null
      await transaction.pet.update({ where: { id: petId }, data: { deletedAt: new Date(), version: { increment: 1 } } })
      return pet.photo
    })
  }

  public async createVaccine(accountId: string, petId: string, input: VaccineInput): Promise<unknown | null> { return this.createHealth(accountId, petId, () => this.prisma.vaccineRecord.create({ data: { petId, ...input }, include: { pet: { select: { id: true, name: true } } } })) }
  public async listVaccines(accountId: string, petId: string): Promise<unknown | null> { return this.listHealth(accountId, petId, () => this.prisma.vaccineRecord.findMany({ where: { petId }, orderBy: { appliedAt: 'desc' }, include: { pet: { select: { id: true, name: true } } } })) }
  public async updateVaccine(accountId: string, petId: string, recordId: string, input: Partial<VaccineInput>): Promise<unknown | null> { return this.updateHealth(accountId, petId, () => this.prisma.vaccineRecord.updateMany({ where: { id: recordId, petId }, data: input }), () => this.prisma.vaccineRecord.findUnique({ where: { id: recordId }, include: { pet: { select: { id: true, name: true } } } })) }
  public async deleteVaccine(accountId: string, petId: string, recordId: string): Promise<boolean> { return this.deleteHealth(accountId, petId, () => this.prisma.vaccineRecord.deleteMany({ where: { id: recordId, petId } })) }

  public async createMedication(accountId: string, petId: string, input: MedicationInput): Promise<unknown | null> { return this.createHealth(accountId, petId, () => this.prisma.medicationRecord.create({ data: { petId, ...input }, include: { pet: { select: { id: true, name: true } } } })) }
  public async listMedications(accountId: string, petId: string): Promise<unknown | null> { return this.listHealth(accountId, petId, () => this.prisma.medicationRecord.findMany({ where: { petId }, orderBy: { startedAt: 'desc' }, include: { pet: { select: { id: true, name: true } } } })) }
  public async updateMedication(accountId: string, petId: string, recordId: string, input: Partial<MedicationInput>): Promise<unknown | null> { return this.updateHealth(accountId, petId, () => this.prisma.medicationRecord.updateMany({ where: { id: recordId, petId }, data: input }), () => this.prisma.medicationRecord.findUnique({ where: { id: recordId }, include: { pet: { select: { id: true, name: true } } } })) }
  public async deleteMedication(accountId: string, petId: string, recordId: string): Promise<boolean> { return this.deleteHealth(accountId, petId, () => this.prisma.medicationRecord.deleteMany({ where: { id: recordId, petId } })) }

  public async createWeight(accountId: string, petId: string, input: WeightInput): Promise<unknown | null> { return this.createHealth(accountId, petId, () => this.prisma.weightRecord.create({ data: { petId, ...input }, include: { pet: { select: { id: true, name: true } } } })) }
  public async listWeights(accountId: string, petId: string): Promise<unknown | null> { return this.listHealth(accountId, petId, () => this.prisma.weightRecord.findMany({ where: { petId }, orderBy: { measuredAt: 'desc' }, include: { pet: { select: { id: true, name: true } } } })) }
  public async updateWeight(accountId: string, petId: string, recordId: string, input: Partial<WeightInput>): Promise<unknown | null> { return this.updateHealth(accountId, petId, () => this.prisma.weightRecord.updateMany({ where: { id: recordId, petId }, data: input }), () => this.prisma.weightRecord.findUnique({ where: { id: recordId }, include: { pet: { select: { id: true, name: true } } } })) }
  public async deleteWeight(accountId: string, petId: string, recordId: string): Promise<boolean> { return this.deleteHealth(accountId, petId, () => this.prisma.weightRecord.deleteMany({ where: { id: recordId, petId } })) }

  public async replacePhoto(accountId: string, petId: string, photo: StoredPhoto): Promise<StoredPhoto | null> {
    return this.transaction(async (transaction) => {
      const pet = await transaction.pet.findFirst({ where: { id: petId, accountId }, select: { id: true } })
      if (pet === null) return null
      const previous = await transaction.petPhoto.findUnique({ where: { petId }, select: photoSelect })
      await transaction.petPhoto.upsert({ where: { petId }, create: { petId, ...photo }, update: photo })
      return previous
    })
  }
  public async findPhoto(accountId: string, petId: string): Promise<StoredPhoto | null> { return this.prisma.petPhoto.findFirst({ where: { petId, pet: { accountId } }, select: photoSelect }) }
  public async removePhoto(accountId: string, petId: string): Promise<StoredPhoto | null> {
    const photo = await this.findPhoto(accountId, petId)
    if (photo !== null) await this.prisma.petPhoto.delete({ where: { petId } })
    return photo
  }

  public async createContact(accountId: string, input: ContactInput): Promise<unknown> {
    await this.assertOwnedPets(accountId, input.petIds ?? [])
    return this.prisma.supportContact.create({ data: { accountId, name: input.name, category: input.category, phone: input.phone, address: input.address, petLinks: { create: (input.petIds ?? []).map((petId) => ({ petId })) } }, include: contactInclude })
  }
  public async listContacts(accountId: string): Promise<unknown[]> { return this.prisma.supportContact.findMany({ where: { accountId }, include: contactInclude }) }
  public async updateContact(accountId: string, contactId: string, input: Partial<ContactInput>): Promise<unknown | null> {
    if (!(await this.prisma.supportContact.findFirst({ where: { id: contactId, accountId } }))) return null
    if (input.petIds !== undefined) await this.assertOwnedPets(accountId, input.petIds)
    return this.prisma.supportContact.update({ where: { id: contactId }, data: { name: input.name, category: input.category, phone: input.phone, address: input.address, ...(input.petIds === undefined ? {} : { petLinks: { deleteMany: {}, create: input.petIds.map((petId) => ({ petId })) } }) }, include: contactInclude })
  }
  public async deleteContact(accountId: string, contactId: string): Promise<boolean> { return (await this.prisma.supportContact.deleteMany({ where: { id: contactId, accountId } })).count > 0 }

  private async isPetOwned(accountId: string, petId: string): Promise<boolean> { return (await this.prisma.pet.count({ where: { id: petId, accountId, deletedAt: null } })) === 1 }
  private async assertOwnedPets(accountId: string, petIds: string[]): Promise<void> {
    const uniquePetIds = [...new Set(petIds)]
    if (uniquePetIds.length !== petIds.length || await this.prisma.pet.count({ where: { accountId, id: { in: uniquePetIds } } }) !== uniquePetIds.length) throw new ApplicationError({ code: 'OWNERSHIP_ERROR', message: 'Recurso não encontrado.' })
  }
  private async createHealth(accountId: string, petId: string, create: () => Promise<unknown>): Promise<unknown | null> { return (await this.isPetOwned(accountId, petId)) ? create() : null }
  private async listHealth(accountId: string, petId: string, list: () => Promise<unknown>): Promise<unknown | null> { return (await this.isPetOwned(accountId, petId)) ? list() : null }
  private async updateHealth(accountId: string, petId: string, update: () => Promise<{ count: number }>, find: () => Promise<unknown>): Promise<unknown | null> { return !(await this.isPetOwned(accountId, petId)) || (await update()).count === 0 ? null : find() }
  private async deleteHealth(accountId: string, petId: string, remove: () => Promise<{ count: number }>): Promise<boolean> { return (await this.isPetOwned(accountId, petId)) && (await remove()).count > 0 }
  private async transaction<T>(work: (transaction: PrismaDataClient) => Promise<T>): Promise<T> {
    if ('$transaction' in this.prisma) return this.prisma.$transaction((transaction) => work(transaction))
    return work(this.prisma)
  }
  private limitError(maxPets: number, activePetCount: number): ApplicationError { return new ApplicationError({ code: 'PET_LIMIT_REACHED', message: 'O limite de pets ativos da conta foi atingido.', context: { maxPets, activePetCount } }) }
}
