import { type PrismaClient } from '@prisma/client'

import type { DemoRepository } from '../../application/demo-service.js'

export class PrismaDemoRepository implements DemoRepository {
  public constructor(private readonly prisma: PrismaClient) {}

  public async resetDemo(accountId: string, now: Date): Promise<boolean> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId }, select: { isDemo: true } })
    if (account?.isDemo !== true) return false

    await this.prisma.$transaction(async (transaction) => {
      await transaction.supportContact.deleteMany({ where: { accountId } })
      await transaction.pet.deleteMany({ where: { accountId } })

      const luna = await transaction.pet.create({ data: { accountId, slot: 1, name: 'Luna Demo', species: 'DOG', breed: 'Vira-lata' } })
      const tom = await transaction.pet.create({ data: { accountId, slot: 2, name: 'Tom Demo', species: 'CAT', breed: 'Siamês' } })
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)

      const vaccine = await transaction.vaccineRecord.create({ data: { petId: luna.id, name: 'Vacina sintética', appliedAt: yesterday, nextAppliedAt: tomorrow } })
      const medication = await transaction.medicationRecord.create({ data: { petId: tom.id, name: 'Medicamento sintético', startedAt: yesterday, time: '09:00', recurrence: 'DAILY' } })
      await transaction.weightRecord.create({ data: { petId: luna.id, value: 12.4, unit: 'kg', measuredAt: yesterday } })

      await transaction.reminder.create({ data: { accountId, petId: luna.id, sourceType: 'CUSTOM', subject: 'Rotina demo', triggerAt: tomorrow, recurrence: 'ONCE' } })
      await transaction.reminder.create({ data: { accountId, petId: luna.id, sourceType: 'VACCINE', sourceId: vaccine.id, subject: 'Vacina demo', triggerAt: tomorrow, recurrence: 'ONCE' } })
      const medicationReminder = await transaction.reminder.create({ data: { accountId, petId: tom.id, sourceType: 'MEDICATION', sourceId: medication.id, subject: 'Medicamento demo', triggerAt: yesterday, recurrence: 'DAILY', state: 'INEXACT' } })
      await transaction.notificationHistory.create({ data: { reminderId: medicationReminder.id, petId: tom.id, sourceType: 'MEDICATION', sourceId: medication.id, occurrenceAt: yesterday, state: 'INEXACT' } })

      const contact = await transaction.supportContact.create({ data: { accountId, name: 'Clínica Sintética', category: 'CLINIC', phone: '0000000000', address: 'Endereço sintético' } })
      await transaction.supportContactPet.createMany({ data: [{ contactId: contact.id, petId: luna.id }, { contactId: contact.id, petId: tom.id }] })
    })
    return true
  }
}
