import { useCallback, useEffect, useRef, useState } from 'react'
import type { StoreKey, StoreSchema } from '../shared/types'

type Updater<T> = T | ((prev: T) => T)

const fallbackKey = (key: string): string => `study-center:store-fallback:${key}`

let initialBatchPromise: Promise<StoreSchema> | null = null
let initialBatchExpired = false

/** Precarga o invalida la caché de lectura en lote al cambiar de cuenta. */
export function primePersistedBatch(data: StoreSchema | null): void {
  if (data) {
    initialBatchExpired = false
    initialBatchPromise = Promise.resolve(data)
  } else {
    initialBatchExpired = false
    initialBatchPromise = null
  }
}

function readInitialKey<K extends StoreKey>(key: K): Promise<StoreSchema[K]> {
  const readAll = window.api?.store?.readAll
  if (typeof readAll === 'function' && !initialBatchExpired) {
    if (!initialBatchPromise) {
      initialBatchPromise = readAll()
        .then((all) => {
          setTimeout(() => {
            initialBatchExpired = true
            initialBatchPromise = null
          }, 1500)
          return all
        })
        .catch((err) => {
          initialBatchPromise = null
          throw err
        })
    }
    return initialBatchPromise.then((all) => all[key])
  }
  return window.api.store.read(key)
}

/**
 * Estado React respaldado por el store local (IPC).
 * - Carga al montar y expone `ready`.
 * - Guarda con debounce solo cuando el usuario cambia algo (nunca al cargar).
 * - Vuelca los cambios pendientes al cerrar la ventana.
 * - Incluye respaldo transparente en localStorage si una nueva clave aún no está registrada
 *   en un proceso main en caliente, migrando automáticamente al reiniciar.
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
    readInitialKey(key)
      .then((data) => {
        if (cancelled) return
        let finalData = data
        try {
          const rawFallback = localStorage.getItem(fallbackKey(key))
          if (rawFallback) {
            const parsedFallback = JSON.parse(rawFallback)
            if (
              parsedFallback &&
              typeof parsedFallback === 'object' &&
              !Array.isArray(parsedFallback) &&
              typeof data === 'object' &&
              data !== null &&
              !Array.isArray(data)
            ) {
              finalData = { ...data, ...parsedFallback } as StoreSchema[K]
              window.api.store.write(key, finalData).catch(() => {})
            }
            localStorage.removeItem(fallbackKey(key))
          }
        } catch {
          /* ignorar fallo de parseo de fallback */
        }
        latest.current = finalData
        setValueRaw(finalData)
        setReady(true)
      })
      .catch(() => {
        if (cancelled) return
        try {
          const rawFallback = localStorage.getItem(fallbackKey(key))
          if (rawFallback) {
            const parsed = JSON.parse(rawFallback) as StoreSchema[K]
            latest.current = parsed
            setValueRaw(parsed)
          }
        } catch {
          /* usar estado inicial */
        }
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
      window.api.store.write(key, value).catch((e) => {
        try {
          localStorage.setItem(fallbackKey(key), JSON.stringify(value))
        } catch {
          console.error(`[store] ${key}`, e)
        }
      })
    }, debounceMs)
    return () => clearTimeout(t)
  }, [value, ready, key, debounceMs])

  useEffect(() => {
    const flushAsync = (): void => {
      if (dirty.current) {
        dirty.current = false
        window.api.store.write(key, latest.current).catch(() => {
          try {
            localStorage.setItem(fallbackKey(key), JSON.stringify(latest.current))
          } catch {
            /* noop */
          }
        })
      }
    }
    const flushSync = (): void => {
      if (dirty.current) {
        dirty.current = false
        const ok =
          typeof window.api.store.writeSync === 'function'
            ? window.api.store.writeSync(key, latest.current)
            : false
        if (!ok) {
          try {
            localStorage.setItem(fallbackKey(key), JSON.stringify(latest.current))
          } catch {
            /* noop */
          }
          window.api.store.write(key, latest.current).catch(() => {})
        }
      }
    }
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flushAsync()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flushSync)
    window.addEventListener('beforeunload', flushSync)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flushSync)
      window.removeEventListener('beforeunload', flushSync)
    }
  }, [key])

  return { value, setValue, ready }
}
