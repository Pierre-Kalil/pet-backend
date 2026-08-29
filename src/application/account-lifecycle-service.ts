import { ApplicationError } from './errors.js'

export type AccountDeletionRepository = {
  deleteAccount(accountId: string): Promise<boolean>
  addPendingMediaCleanup(accountId: string): Promise<void>
  listPendingMediaCleanup(): Promise<string[]>
  removePendingMediaCleanup(accountId: string): Promise<void>
}

export type AccountMediaStorage = {
  deleteAccount(accountId: string): Promise<void>
}

export class AccountLifecycleService {
  public constructor(private readonly accounts: AccountDeletionRepository, private readonly media: AccountMediaStorage) {}

  public async deleteAccount(accountId: string, confirmation: string): Promise<void> {
    if (confirmation !== 'DELETE') {
      throw new ApplicationError({ code: 'VALIDATION_ERROR', message: 'Confirme a exclusão com DELETE.' })
    }
    if (!await this.accounts.deleteAccount(accountId)) {
      throw new ApplicationError({ code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' })
    }
    await this.removeMediaOrQueue(accountId)
  }

  public async retryPendingMediaCleanup(): Promise<void> {
    const accountIds = await this.accounts.listPendingMediaCleanup()
    await Promise.all(accountIds.map(async (accountId) => this.removeMediaOrQueue(accountId)))
  }

  private async removeMediaOrQueue(accountId: string): Promise<void> {
    try {
      await this.media.deleteAccount(accountId)
      await this.accounts.removePendingMediaCleanup(accountId)
    } catch {
      await this.accounts.addPendingMediaCleanup(accountId)
    }
  }
}
