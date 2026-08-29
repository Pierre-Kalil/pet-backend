import { ApplicationError } from './errors.js'
import type { Account } from '../domain/account.js'

export type DemoRepository = {
  resetDemo(accountId: string, now: Date): Promise<boolean>
}

export const DEMO_SCENARIO_REVISION = '1'

export class DemoService {
  public constructor(private readonly demos: DemoRepository, private readonly now: () => Date = () => new Date()) {}

  public async reset(account: Account): Promise<{ account: Account; scenarioRevision: string }> {
    if (!await this.demos.resetDemo(account.id, this.now())) {
      throw new ApplicationError({ code: 'AUTHORIZATION_ERROR', message: 'A reinicialização está disponível apenas para a conta de demonstração.' })
    }
    return { account, scenarioRevision: DEMO_SCENARIO_REVISION }
  }
}
