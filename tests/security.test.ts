import { describe, expect, it } from 'vitest'
import { isSafeExternalUrl } from '../electron/main/security'

describe('electron/main/security', () => {
  it('permite URLs http y https', () => {
    expect(isSafeExternalUrl('https://example.com/path?a=1')).toBe(true)
    expect(isSafeExternalUrl('http://localhost:3000')).toBe(true)
  })

  it('rechaza esquemas locales o peligrosos y cadenas inválidas', () => {
    expect(isSafeExternalUrl('file:///C:/x')).toBe(false)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeExternalUrl('ms-settings:')).toBe(false)
    expect(isSafeExternalUrl('smb://x')).toBe(false)
    expect(isSafeExternalUrl('not a url')).toBe(false)
    expect(isSafeExternalUrl('')).toBe(false)
  })
})
