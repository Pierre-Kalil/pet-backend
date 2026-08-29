import { describe, expect, it } from 'vitest'
import { canonicalHash, checkVersion, isValidSequence } from '../../src/application/version-policy.js'

describe('sync policies', () => {
  it('accepts the current base version and advances it', () => {
    expect(checkVersion(2, 2)).toEqual({ accepted: true, nextVersion: 3 })
  })

  it('rejects stale versions without changing the confirmed version', () => {
    expect(checkVersion(3, 2)).toEqual({ accepted: false, nextVersion: 3, reason: 'VERSION_CONFLICT' })
  })

  it('canonicalizes object key order before hashing', () => {
    expect(canonicalHash({ name: 'Luna', species: 'CAT' })).toBe(canonicalHash({ species: 'CAT', name: 'Luna' }))
  })

  it('canonicalizes nested objects without changing array order', () => {
    expect(canonicalHash({ pets: [{ species: 'CAT', name: 'Luna' }] })).toBe(canonicalHash({ pets: [{ name: 'Luna', species: 'CAT' }] }))
    expect(canonicalHash({ pets: ['Luna', 'Nina'] })).not.toBe(canonicalHash({ pets: ['Nina', 'Luna'] }))
  })

  it('requires contiguous installation sequences', () => {
    expect(isValidSequence(4, 5)).toBe(true)
    expect(isValidSequence(4, 6)).toBe(false)
  })
})
