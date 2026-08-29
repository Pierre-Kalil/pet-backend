import type { ContactInput, MedicationInput, PetInput, PetRepository, PhotoStorage, StoredPhoto, VaccineInput, VersionedPetInput, WeightInput } from './pet-ports.js'
import { ApplicationError } from './errors.js'
import type { Pet } from '../domain/pet.js'
import type { TelemetryService } from './telemetry-service.js'

const SUPPORTED_PHOTOS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const MAX_ALT_TEXT_LENGTH = 500

export class PetService {
  public constructor(private readonly pets: PetRepository, private readonly photos: PhotoStorage, private readonly telemetry?: TelemetryService) {}

  public async createPet(accountId: string, input: PetInput): Promise<Pet> {
    const pet = await this.pets.createPet(accountId, normalizePet(input))
    await this.telemetry?.recordEvent({ accountId, operation: 'PET_CREATION', onlyFirst: true, type: 'FIRST_PET_CREATED' })
    return pet
  }
  public async reactivatePet(accountId: string, petId: string, input: PetInput, baseVersion?: number): Promise<Pet> {
    const pet = await this.pets.reactivatePet(accountId, petId, normalizePet(input), baseVersion)
    if (pet !== null) return pet
    throw this.notFound()
  }
  public async listPets(accountId: string): Promise<Pet[]> { return this.pets.listPets(accountId) }
  public async getPet(accountId: string, petId: string): Promise<Pet> { return this.requireResource(await this.pets.findOwnedPet(accountId, petId)) }
  public async updatePet(accountId: string, petId: string, input: VersionedPetInput): Promise<Pet> {
    const updated = await this.pets.updatePet(accountId, petId, normalizePet(input))
    if (updated !== null) return updated
    if (input.baseVersion !== undefined && await this.pets.findOwnedPet(accountId, petId) !== null) throw new ApplicationError({ code: 'VERSION_CONFLICT', message: 'O recurso foi alterado por outra instalação.' })
    throw this.notFound()
  }
  public async deletePet(accountId: string, petId: string, baseVersion?: number, afterCommit?: (action: () => Promise<void>) => void): Promise<void> {
    const photo = await this.pets.deletePet(accountId, petId, baseVersion)
    if (photo === null) throw this.notFound()
    if (afterCommit === undefined) await this.photos.delete(photo.path)
    else afterCommit(async () => this.photos.delete(photo.path))
  }

  public async createVaccine(accountId: string, petId: string, input: VaccineInput): Promise<unknown> { return this.requireResource(await this.pets.createVaccine(accountId, petId, input)) }
  public async listVaccines(accountId: string, petId: string): Promise<unknown> { return this.requireResource(await this.pets.listVaccines(accountId, petId)) }
  public async updateVaccine(accountId: string, petId: string, recordId: string, input: Partial<VaccineInput>): Promise<unknown> { return this.requireResource(await this.pets.updateVaccine(accountId, petId, recordId, input)) }
  public async deleteVaccine(accountId: string, petId: string, recordId: string): Promise<void> { if (!await this.pets.deleteVaccine(accountId, petId, recordId)) throw this.notFound() }
  public async createMedication(accountId: string, petId: string, input: MedicationInput): Promise<unknown> { return this.requireResource(await this.pets.createMedication(accountId, petId, input)) }
  public async listMedications(accountId: string, petId: string): Promise<unknown> { return this.requireResource(await this.pets.listMedications(accountId, petId)) }
  public async updateMedication(accountId: string, petId: string, recordId: string, input: Partial<MedicationInput>): Promise<unknown> { return this.requireResource(await this.pets.updateMedication(accountId, petId, recordId, input)) }
  public async deleteMedication(accountId: string, petId: string, recordId: string): Promise<void> { if (!await this.pets.deleteMedication(accountId, petId, recordId)) throw this.notFound() }
  public async createWeight(accountId: string, petId: string, input: WeightInput): Promise<unknown> { return this.requireResource(await this.pets.createWeight(accountId, petId, input)) }
  public async listWeights(accountId: string, petId: string): Promise<unknown> { return this.requireResource(await this.pets.listWeights(accountId, petId)) }
  public async updateWeight(accountId: string, petId: string, recordId: string, input: Partial<WeightInput>): Promise<unknown> { return this.requireResource(await this.pets.updateWeight(accountId, petId, recordId, input)) }
  public async deleteWeight(accountId: string, petId: string, recordId: string): Promise<void> { if (!await this.pets.deleteWeight(accountId, petId, recordId)) throw this.notFound() }

  public async replacePhoto(accountId: string, petId: string, input: { altText: string; content: Buffer; mimeType: string }): Promise<{ altText: string; mimeType: string }> {
    const extension = SUPPORTED_PHOTOS[input.mimeType]
    const altText = input.altText.trim()
    if (altText.length === 0 || altText.length > MAX_ALT_TEXT_LENGTH || extension === undefined || input.content.length === 0 || input.content.length > MAX_PHOTO_BYTES || !isValidImage(input.content, input.mimeType)) throw new ApplicationError({ code: 'VALIDATION_ERROR', message: 'A foto deve ser uma imagem JPEG, PNG ou WebP válida, ter no máximo 5 MB e incluir uma descrição textual.' })
    await this.getPet(accountId, petId)
    const path = await this.photos.save({ accountId, petId, content: input.content, extension })
    let previous: StoredPhoto | null
    try {
      previous = await this.pets.replacePhoto(accountId, petId, { path, mimeType: input.mimeType, altText })
    } catch (error) {
      await this.photos.delete(path)
      throw error
    }
    if (previous !== null) await this.photos.delete(previous.path)
    return { altText, mimeType: input.mimeType }
  }
  public async getPhoto(accountId: string, petId: string): Promise<{ content: Buffer; mimeType: string }> {
    const photo = await this.pets.findPhoto(accountId, petId)
    if (photo === null) throw this.notFound()
    return { content: await this.photos.read(photo.path), mimeType: photo.mimeType }
  }
  public async removePhoto(accountId: string, petId: string): Promise<void> {
    const photo = await this.pets.removePhoto(accountId, petId)
    if (photo === null) throw this.notFound()
    await this.photos.delete(photo.path)
  }

  public async createContact(accountId: string, input: ContactInput): Promise<unknown> { return this.pets.createContact(accountId, normalizeContact(input)) }
  public async listContacts(accountId: string): Promise<unknown[]> { return this.pets.listContacts(accountId) }
  public async updateContact(accountId: string, contactId: string, input: Partial<ContactInput>): Promise<unknown> { return this.requireResource(await this.pets.updateContact(accountId, contactId, normalizeContact(input))) }
  public async deleteContact(accountId: string, contactId: string): Promise<void> { if (!await this.pets.deleteContact(accountId, contactId)) throw this.notFound() }

  private requireResource<T>(resource: T | null): T { if (resource === null) throw this.notFound(); return resource }
  private notFound(): ApplicationError { return new ApplicationError({ code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' }) }
}

const normalizePet = <T extends Partial<PetInput>>(input: T): T => ({ ...input, ...(input.name === undefined ? {} : { name: input.name.trim() }), ...(input.breed === undefined ? {} : { breed: input.breed?.trim() }) })
const normalizeContact = <T extends Partial<ContactInput>>(input: T): T => ({ ...input, ...(input.name === undefined ? {} : { name: input.name.trim() }), ...(input.phone === undefined ? {} : { phone: input.phone.trim() }), ...(input.address === undefined ? {} : { address: input.address?.trim() }) })

const isValidImage = (content: Buffer, mimeType: string): boolean => {
  if (mimeType === 'image/jpeg') return content.length >= 4 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff && content[content.length - 2] === 0xff && content[content.length - 1] === 0xd9
  if (mimeType === 'image/png') return content.length >= 20 && content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && content.subarray(-8).equals(Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]))
  return mimeType === 'image/webp' && content.length >= 12 && content.subarray(0, 4).equals(Buffer.from('RIFF')) && content.readUInt32LE(4) === content.length - 8 && content.subarray(8, 12).equals(Buffer.from('WEBP'))
}
