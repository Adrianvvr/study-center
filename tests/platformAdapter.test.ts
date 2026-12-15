// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { primePersistedBatch, usePersistedState } from '../src/hooks/usePersistedState'
import { getPlatform, isElectron, platformAdapter } from '../src/services/platformAdapter'
import { DEFAULT_SETTINGS } from '../src/shared/types'

describe('src/services/platformAdapter (modo Android / Web sin window.api)', () => {
  beforeEach(async () => {
    localStorage.clear()
    delete (window as { api?: unknown }).api
    primePersistedBatch(null)
    await platformAdapter.store.setScope(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('detecta entorno no-Electron y no falla cuando window.api es undefined', async () => {
    expect(isElectron()).toBe(false)
    expect(getPlatform()).toBe('web')
    expect(platformAdapter.pdf.supportsNativeFilePaths()).toBe(false)
    expect(platformAdapter.store.canOpenFolder()).toBe(false)

    const { result } = renderHook(() => usePersistedState('settings', DEFAULT_SETTINGS, 10))
    await waitFor(() => expect(result.current.ready).toBe(true))
    expect(result.current.value.theme).toBe(DEFAULT_SETTINGS.theme)

    act(() => {
      result.current.setValue((prev) => ({ ...prev, theme: 'light', userName: 'Lucía' }))
    })

    await waitFor(() => {
      const saved = localStorage.getItem('study-center:store:settings')
      expect(saved).not.toBeNull()
      expect(JSON.parse(saved!)).toMatchObject({ theme: 'light', userName: 'Lucía' })
    })
  })

  it('aisla las colecciones por scope de usuario y migra datos previos', async () => {
    localStorage.setItem(
      'study-center:store:notes',
      JSON.stringify([
        {
          id: 'n1',
          subjectId: null,
          title: 'Previa',
          content: 'Migrada',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z'
        }
      ])
    )

    const scoped = await platformAdapter.store.setScope('user-123')
    expect(scoped.notes).toHaveLength(1)
    expect(scoped.notes[0].title).toBe('Previa')

    await platformAdapter.store.write('notes', [
      {
        id: 'n2',
        subjectId: null,
        title: 'De user-123',
        content: 'Privada',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ])

    const other = await platformAdapter.store.setScope('user-456')
    expect(other.notes).toEqual([])
  })

  it('vuelca cambios síncronamente en beforeunload sin window.api', async () => {
    const { result } = renderHook(() => usePersistedState('notes', [], 5000))
    await waitFor(() => expect(result.current.ready).toBe(true))

    act(() => {
      result.current.setValue([
        {
          id: 'm1',
          subjectId: null,
          title: 'Móvil',
          content: 'Pendiente',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z'
        }
      ])
    })

    act(() => {
      window.dispatchEvent(new Event('beforeunload'))
    })

    const saved = localStorage.getItem('study-center:store:notes')
    expect(saved).not.toBeNull()
    expect(JSON.parse(saved!)[0].title).toBe('Móvil')
  })
})
