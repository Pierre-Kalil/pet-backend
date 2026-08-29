import argon2 from 'argon2'

import type { PasswordHasher } from '../../application/account-ports.js'

export class ArgonPasswordHasher implements PasswordHasher {
  public async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id })
  }

  public async verifyPassword(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password)
  }
}
