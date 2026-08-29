export type AccountEntitlement = { accountId: string; plan: string; maxPets: number; updatedAt: Date }
export type EntitlementSnapshot = { plan: string; maxPets: number; activePetCount: number; updatedAt: Date }
export type EntitlementRepository = {
  find(accountId: string): Promise<AccountEntitlement | null>
  ensure(accountId: string): Promise<AccountEntitlement>
  countActivePets(accountId: string): Promise<number>
}

export class EntitlementService {
  public constructor(private readonly entitlements: EntitlementRepository) {}

  public async get(accountId: string): Promise<EntitlementSnapshot> {
    const entitlement = await this.entitlements.ensure(accountId)
    const activePetCount = await this.entitlements.countActivePets(accountId)
    return { plan: entitlement.plan, maxPets: entitlement.maxPets, activePetCount, updatedAt: entitlement.updatedAt }
  }
}
