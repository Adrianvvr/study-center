// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null
}))

import {
  getCurrentSessionUser,
  signInAccount,
  signOutAccount,
  signUpAccount,
  updateAccountDisplayName
} from '../src/lib/authService'

describe('src/lib/authService (modo local pre-producción)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('registra una cuenta con nombre, email y contraseña y mantiene la sesión', async () => {
    const res = await signUpAccount({
      displayName: 'Ana García',
      email: 'Ana@Example.com',
      password: 'miPassword123'
    })
    expect(res.error).toBeUndefined()
    expect(res.user).toMatchObject({
      email: 'ana@example.com',
      displayName: 'Ana García',
      mode: 'local-preview'
    })

    const current = await getCurrentSessionUser()
    expect(current?.id).toBe(res.user?.id)
    expect(current?.displayName).toBe('Ana García')
  })

  it('rechaza correos duplicados, contraseñas cortas y credenciales incorrectas', async () => {
    const shortPw = await signUpAccount({
      displayName: 'Ana',
      email: 'ana@example.com',
      password: '123'
    })
    expect(shortPw.user).toBeNull()
    expect(shortPw.error).toContain('6 caracteres')

    await signUpAccount({
      displayName: 'Ana',
      email: 'ana@example.com',
      password: 'password123'
    })
    const dup = await signUpAccount({
      displayName: 'Otra Ana',
      email: 'ana@example.com',
      password: 'password123'
    })
    expect(dup.user).toBeNull()
    expect(dup.error).toContain('Ya existe')

    await signOutAccount()
    expect(await getCurrentSessionUser()).toBeNull()

    const wrongPw = await signInAccount({ email: 'ana@example.com', password: 'incorrecta' })
    expect(wrongPw.user).toBeNull()
    expect(wrongPw.error).toContain('incorrectos')

    const ok = await signInAccount({ email: 'ana@example.com', password: 'password123' })
    expect(ok.user?.displayName).toBe('Ana')
  })

  it('actualiza el nombre visible de la cuenta', async () => {
    const res = await signUpAccount({
      displayName: 'Ana',
      email: 'ana@example.com',
      password: 'password123'
    })
    const upd = await updateAccountDisplayName(res.user!.id, 'Ana M.')
    expect(upd.ok).toBe(true)

    const current = await getCurrentSessionUser()
    expect(current?.displayName).toBe('Ana M.')
  })
})
