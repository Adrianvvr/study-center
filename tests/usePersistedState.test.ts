// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePersistedState } from '../src/hooks/usePersistedState'
import { DEFAULT_SETTINGS, type Settings } from '../src/shared/types'

describe('src/hooks/usePersistedState', () => {
  let readMock: ReturnType<typeof vi.fn>
  let writeMock: ReturnType<typeof vi.fn>
  let writeSyncMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    localStorage.clear()
    readMock = vi.fn().mockResolvedValue([])
    writeMock = vi.fn().mockResolvedValue(true)
    writeSyncMock = vi.fn().mockReturnValue(true)
    window.api = {
      store: {
        read: readMock,
        write: writeMock,
        writeSync: writeSyncMock
      }
    } as unknown as typeof window.api
  })

  it('carga el valor inicial y marca ready=true sin escribir al montar', async () => {
    const initialNotes = [
      {
        id: '1',
        subjectId: null,
        title: 'Nota',
        content: 'Hola',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ]
    readMock.mockResolvedValue(initialNotes)

    const { result } = renderHook(() => usePersistedState('notes', [], 10))

    await waitFor(() => expect(result.current.ready).toBe(true))
    expect(result.current.value).toEqual(initialNotes)
    expect(writeMock).not.toHaveBeenCalled()
  })

  it('escribe una vez tras el debounce al cambiar el valor', async () => {
    const { result } = renderHook(() => usePersistedState('notes', [], 10))
    await waitFor(() => expect(result.current.ready).toBe(true))

    const updated = [
      {
        id: '2',
        subjectId: null,
        title: 'Nueva',
        content: 'Texto',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ]
    act(() => {
      result.current.setValue(updated)
    })

    await waitFor(() => expect(writeMock).toHaveBeenCalledTimes(1))
    expect(writeMock).toHaveBeenCalledWith('notes', updated)
  })

  it('guarda en localStorage como fallback si write falla', async () => {
    writeMock.mockRejectedValue(new Error('ipc down'))
    const { result } = renderHook(() => usePersistedState('notes', [], 10))
    await waitFor(() => expect(result.current.ready).toBe(true))

    const updated = [
      {
        id: '3',
        subjectId: null,
        title: 'Offline',
        content: 'Respaldo',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ]
    act(() => {
      result.current.setValue(updated)
    })

    await waitFor(() => {
      const saved = localStorage.getItem('study-center:store-fallback:notes')
      expect(saved).toBe(JSON.stringify(updated))
    })
  })

  it('mezcla y limpia el fallback de localStorage para claves objeto al cargar', async () => {
    readMock.mockResolvedValue(DEFAULT_SETTINGS)
    localStorage.setItem(
      'study-center:store-fallback:settings',
      JSON.stringify({ theme: 'light', userName: 'Adrián' } satisfies Partial<Settings>)
    )

    const { result } = renderHook(() => usePersistedState('settings', DEFAULT_SETTINGS, 10))
    await waitFor(() => expect(result.current.ready).toBe(true))

    expect(result.current.value.theme).toBe('light')
    expect(result.current.value.userName).toBe('Adrián')
    expect(result.current.value.pomodoro).toEqual(DEFAULT_SETTINGS.pomodoro)
    expect(localStorage.getItem('study-center:store-fallback:settings')).toBeNull()
    expect(writeMock).toHaveBeenCalledWith(
      'settings',
      expect.objectContaining({ theme: 'light', userName: 'Adrián' })
    )
  })

  it('vuelca cambios pendientes de forma síncrona en beforeunload', async () => {
    const { result } = renderHook(() => usePersistedState('notes', [], 5000))
    await waitFor(() => expect(result.current.ready).toBe(true))

    const pending = [
      {
        id: '4',
        subjectId: null,
        title: 'Pendiente',
        content: 'Cierre',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ]
    act(() => {
      result.current.setValue(pending)
    })

    act(() => {
      window.dispatchEvent(new Event('beforeunload'))
    })

    expect(writeSyncMock).toHaveBeenCalledWith('notes', pending)
  })
})
