import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { PhotoStorage } from '../../application/pet-ports.js'

export class LocalPhotoStorage implements PhotoStorage {
  public constructor(private readonly directory: string) {}
  public async save(input: { accountId: string; content: Buffer; extension: string; petId: string }): Promise<string> {
    const path = join(input.accountId, input.petId, `${randomUUID()}.${input.extension}`)
    const absolutePath = join(this.directory, path)
    const temporaryPath = `${absolutePath}.${randomUUID()}.tmp`
    await mkdir(dirname(absolutePath), { recursive: true })
    try {
      await writeFile(temporaryPath, input.content, { flag: 'wx' })
      await rename(temporaryPath, absolutePath)
    } catch (error) {
      await rm(temporaryPath, { force: true })
      throw error
    }
    return path
  }
  public async read(path: string): Promise<Buffer> { return readFile(join(this.directory, path)) }
  public async delete(path: string): Promise<void> { await rm(join(this.directory, path), { force: true }) }
  public async deleteAccount(accountId: string): Promise<void> { await rm(join(this.directory, accountId), { force: true, recursive: true }) }
}
