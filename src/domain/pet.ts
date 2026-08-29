export const petSpecies = ['DOG', 'CAT'] as const
export const contactCategories = ['VETERINARIAN', 'CLINIC', 'PET_SHOP'] as const
export const recurrences = ['ONCE', 'DAILY', 'WEEKDAYS'] as const

export type PetSpecies = (typeof petSpecies)[number]
export type ContactCategory = (typeof contactCategories)[number]
export type Recurrence = (typeof recurrences)[number]

export type Pet = {
  id: string
  name: string
  species: PetSpecies
  breed: string | null
  birthDate: Date | null
  age: number | null
  photo: { altText: string; mimeType: string } | null
  version?: number
  updatedAt?: Date
  deletedAt?: Date | null
}

export const MAX_PETS_PER_ACCOUNT = 2
