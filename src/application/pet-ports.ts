import type { ContactCategory, Pet, PetSpecies, Recurrence } from '../domain/pet.js'

export type PetInput = { id?: string; age?: number | null; birthDate?: Date | null; breed?: string | null; name: string; species: PetSpecies }
export type VersionedPetInput = Partial<PetInput> & { baseVersion?: number }
export type VaccineInput = { appliedAt: Date; name: string; nextAppliedAt?: Date | null; notes?: string | null }
export type MedicationInput = { dosage?: string | null; endedAt?: Date | null; name: string; notes?: string | null; recurrence: Recurrence; startedAt: Date; time: string }
export type WeightInput = { measuredAt: Date; unit: string; value: number }
export type ContactInput = { address?: string | null; category: ContactCategory; name: string; petIds?: string[]; phone: string }
export type StoredPhoto = { altText: string; mimeType: string; path: string }

export type PetRepository = {
  countByAccount(accountId: string): Promise<number>
  createPet(accountId: string, input: PetInput): Promise<Pet>
  reactivatePet(accountId: string, petId: string, input: PetInput, baseVersion?: number): Promise<Pet | null>
  deletePet(accountId: string, petId: string, baseVersion?: number): Promise<StoredPhoto | null>
  findOwnedPet(accountId: string, petId: string): Promise<Pet | null>
  listPets(accountId: string): Promise<Pet[]>
  updatePet(accountId: string, petId: string, input: VersionedPetInput): Promise<Pet | null>
  createVaccine(accountId: string, petId: string, input: VaccineInput): Promise<unknown | null>
  listVaccines(accountId: string, petId: string): Promise<unknown | null>
  updateVaccine(accountId: string, petId: string, recordId: string, input: Partial<VaccineInput>): Promise<unknown | null>
  deleteVaccine(accountId: string, petId: string, recordId: string): Promise<boolean>
  createMedication(accountId: string, petId: string, input: MedicationInput): Promise<unknown | null>
  listMedications(accountId: string, petId: string): Promise<unknown | null>
  updateMedication(accountId: string, petId: string, recordId: string, input: Partial<MedicationInput>): Promise<unknown | null>
  deleteMedication(accountId: string, petId: string, recordId: string): Promise<boolean>
  createWeight(accountId: string, petId: string, input: WeightInput): Promise<unknown | null>
  listWeights(accountId: string, petId: string): Promise<unknown | null>
  updateWeight(accountId: string, petId: string, recordId: string, input: Partial<WeightInput>): Promise<unknown | null>
  deleteWeight(accountId: string, petId: string, recordId: string): Promise<boolean>
  replacePhoto(accountId: string, petId: string, photo: StoredPhoto): Promise<StoredPhoto | null>
  findPhoto(accountId: string, petId: string): Promise<StoredPhoto | null>
  removePhoto(accountId: string, petId: string): Promise<StoredPhoto | null>
  createContact(accountId: string, input: ContactInput): Promise<unknown>
  listContacts(accountId: string): Promise<unknown[]>
  updateContact(accountId: string, contactId: string, input: Partial<ContactInput>): Promise<unknown | null>
  deleteContact(accountId: string, contactId: string): Promise<boolean>
}

export type PhotoStorage = {
  delete(path: string): Promise<void>
  read(path: string): Promise<Buffer>
  save(input: { accountId: string; content: Buffer; extension: string; petId: string }): Promise<string>
}
