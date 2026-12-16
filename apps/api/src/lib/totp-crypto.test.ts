import { describe, expect, it } from 'vitest'
import { decryptTotpSecret, encryptTotpSecret } from './totp-crypto.js'

const KEY = Buffer.from('27234b1bd4b1427f347621dcd5eb8fa4c67580a249a343f7c3fee8df663bfd29', 'hex')

describe('totp-crypto', () => {
  it('round-trips a secret through encrypt/decrypt', () => {
    const secret = 'JBSWY3DPEHPK3PXP'
    const encrypted = encryptTotpSecret(KEY, secret)
    expect(encrypted.split(':')).toHaveLength(3)
    expect(decryptTotpSecret(KEY, encrypted)).toBe(secret)
  })

  it('produces a different ciphertext each time (random IV)', () => {
    const secret = 'JBSWY3DPEHPK3PXP'
    const a = encryptTotpSecret(KEY, secret)
    const b = encryptTotpSecret(KEY, secret)
    expect(a).not.toBe(b)
  })

  it('throws when the ciphertext has been tampered with (GCM auth tag mismatch)', () => {
    const encrypted = encryptTotpSecret(KEY, 'JBSWY3DPEHPK3PXP')
    const [iv, authTag, ciphertext] = encrypted.split(':')
    const tamperedByte = (parseInt(ciphertext!.slice(0, 2), 16) ^ 0xff).toString(16).padStart(2, '0')
    const tampered = `${iv}:${authTag}:${tamperedByte}${ciphertext!.slice(2)}`
    expect(() => decryptTotpSecret(KEY, tampered)).toThrow()
  })

  it('throws on a malformed stored value', () => {
    expect(() => decryptTotpSecret(KEY, 'not-a-valid-format')).toThrow()
  })
})
