import { useCallback, useEffect, useRef, useState } from 'react'
import type { StoreKey, StoreSchema } from '../../../shared/types'

type Updater<T> = T | ((prev: T) => T)

/**
 * Estado React respaldado por el store local (IPC).
 * - Carga al montar y expone `ready`.
 * - Guarda con debounce solo cuando el usuario cambia algo (nunca al cargar).
 * - Vuelca los cambios pendientes al cerrar la ventana.
 */
export function usePersistedState<K extends StoreKey>(
  key: K,
  initial: StoreSchema[K],
  debounceMs = 400
): { value: StoreSchema[K]; setValue: (u: Updater<StoreSchema[K]>) => void; ready: boolean } {
  const [value, setValueRaw] = useState<StoreSchema[K]>(initial)
  const [ready, setReady] = useState(false)
  const dirty = useRef(false)
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  }, [value])

  useEffect(() => {
    let cancelled = false
    window.api.store.read(key).then((data) => {
      if (cancelled) return
      latest.current = data
      setValueRaw(data)
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [key])

  const setValue = useCallback((u: Updater<StoreSchema[K]>) => {
    dirty.current = true
    setValueRaw((prev) =>
      typeof u === 'function' ? (u as (p: StoreSchema[K]) => StoreSchema[K])(prev) : u
    )
  }, [])

  useEffect(() => {
    if (!ready || !dirty.current) return
    const t = setTimeout(() => {
      dirty.current = false
      window.api.store.write(key, value).catch((e) => console.error(`[store] ${key}`, e))
    }, debounceMs)
    return () => clearTimeout(t)
  }, [value, ready, key, debounceMs])

  useEffect(() => {
    const flush = (): void => {
      if (dirty.current) {
        dirty.current = false
        window.api.store.write(key, latest.current)
      }
    }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [key])

  return { value, setValue, ready }
}
