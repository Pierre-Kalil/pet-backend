import { describe, expect, it } from 'vitest'

import { AccountLifecycleService, type AccountDeletionRepository, type AccountMediaStorage } from '../../src/application/account-lifecycle-service.js'

class FakeDeletionRepository implements AccountDeletionRepository {
  public pendingAccountIds: string[] = []
  public deleted = false
  public async deleteAccount(): Promise<boolean> { this.deleted = true; return true }
  public async addPendingMediaCleanup(accountId: string): Promise<void> { this.pendingAccountIds = [accountId] }
  public async listPendingMediaCleanup(): Promise<string[]> { return this.pendingAccountIds }
  public async removePendingMediaCleanup(accountId: string): Promise<void> { this.pendingAccountIds = this.pendingAccountIds.filter((id) => id !== accountId) }
}

describe('AccountLifecycleService', () => {
  it('requires explicit confirmation and queues a failed media cleanup for retry', async () => {
    const repository = new FakeDeletionRepository()
    const media: AccountMediaStorage = { deleteAccount: async () => { throw new Error('disk unavailable') } }
    const service = new AccountLifecycleService(repository, media)

    await expect(service.deleteAccount('account-1', 'REMOVE')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await service.deleteAccount('account-1', 'DELETE')

    expect(repository.deleted).toBe(true)
    expect(repository.pendingAccountIds).toEqual(['account-1'])
  })
})
