import { app } from 'electron'
import { join } from 'path'
import { existsSync, promises as fs, mkdirSync, renameSync, writeFileSync } from 'fs'
import { DEFAULTS, StoreKey, StoreSchema } from '../../src/shared/types'

/**
 * Persistencia JSON local: un archivo por colección en userData/data (o en
 * userData/data/users/<userId> cuando hay una cuenta activa).
 * Escritura atómica (tmp + rename) y cola por clave para evitar corrupción
 * si se guarda muy rápido (p. ej. autosave de notas).
 */
const KEYS = Object.keys(DEFAULTS) as StoreKey[]
const lastRaw = new Map<StoreKey, string>()
const prewarmed = new Map<StoreKey, Promise<unknown>>()
const inFlight = new Map<StoreKey, Promise<void>>()
const pending = new Map<
  StoreKey,
  { value: unknown; waiters: Array<{ resolve: () => void; reject: (err: unknown) => void }> }
>()
let dirReady = false
let activeScope: string | null = null

const safeScope = (userId: string): string => userId.replace(/[^a-zA-Z0-9_-]/g, '_')

export const rootDataDir = (): string => join(app.getPath('userData'), 'data')

export const dataDir = (): string =>
  activeScope ? join(rootDataDir(), 'users', safeScope(activeScope)) : rootDataDir()

const fileOf = (key: StoreKey): string => join(dataDir(), `${key}.json`)

async function ensureDir(): Promise<void> {
  if (dirReady) return
  await fs.mkdir(dataDir(), { recursive: true })
  dirReady = true
}

/**
 * Cambia el ámbito local de almacenamiento al usuario autenticado (o vuelve a raíz si es null).
 * Migra automáticamente datos locales previos (sin cuenta) al primer usuario que se registre/entre.
 */
export async function setStoreScope(userId: string | null): Promise<StoreSchema> {
  const nextScope = userId && userId.trim() ? safeScope(userId.trim()) : null
  if (nextScope !== activeScope) {
    // Esperar escrituras en curso antes de cambiar de carpeta para no mezclar archivos
    if (inFlight.size > 0) {
      await Promise.allSettled(Array.from(inFlight.values()))
    }
    activeScope = nextScope
    dirReady = false
    lastRaw.clear()
    prewarmed.clear()

    if (activeScope) {
      const targetDir = dataDir()
      const legacyRoot = rootDataDir()
      const migratedMarker = join(legacyRoot, '.migrated-to-accounts')

      if (!existsSync(targetDir) && !existsSync(migratedMarker)) {
        const legacyFiles = KEYS.filter((k) => existsSync(join(legacyRoot, `${k}.json`)))
        if (legacyFiles.length > 0) {
          await fs.mkdir(targetDir, { recursive: true })
          await Promise.all(
            legacyFiles.map((k) =>
              fs.copyFile(join(legacyRoot, `${k}.json`), join(targetDir, `${k}.json`)).catch(() => {})
            )
          )
          // Migrar también anotaciones de PDF si existían en la raíz
          const legacyAnn = join(legacyRoot, 'pdf-annotations')
          if (existsSync(legacyAnn)) {
            await fs.cp(legacyAnn, join(targetDir, 'pdf-annotations'), { recursive: true }).catch(() => {})
          }
          await fs.writeFile(migratedMarker, activeScope, 'utf-8').catch(() => {})
          dirReady = true
        }
      }
    }
  }
  return readAllStores()
}

export function isStoreKey(key: unknown): key is StoreKey {
  return typeof key === 'string' && (KEYS as string[]).includes(key)
}

async function readStoreFromDisk<K extends StoreKey>(key: K): Promise<StoreSchema[K]> {
  const defaults = DEFAULTS[key]
  try {
    const raw = await fs.readFile(fileOf(key), 'utf-8')
    lastRaw.set(key, raw)
    const parsed = JSON.parse(raw)
    // Mezcla con defaults para que nuevas opciones no rompan datos antiguos
    if (!Array.isArray(defaults) && typeof defaults === 'object') {
      return { ...defaults, ...parsed } as StoreSchema[K]
    }
    return parsed as StoreSchema[K]
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`[store] No se pudo leer ${key}, usando valores por defecto`, err)
      // Conserva el archivo corrupto como respaldo
      await fs.rename(fileOf(key), fileOf(key) + `.corrupt-${Date.now()}`).catch(() => {})
    }
    return structuredClone(defaults)
  }
}

/** Pre-carga todas las colecciones en paralelo durante el arranque de la ventana. */
export function prewarmStore(): void {
  for (const key of KEYS) {
    if (!prewarmed.has(key)) {
      prewarmed.set(key, readStoreFromDisk(key))
    }
  }
}

export async function readStore<K extends StoreKey>(key: K): Promise<StoreSchema[K]> {
  const cached = prewarmed.get(key)
  if (cached) {
    prewarmed.delete(key)
    return cached as Promise<StoreSchema[K]>
  }
  return readStoreFromDisk(key)
}

/** Lee todas las colecciones del store en paralelo en una sola llamada IPC. */
export async function readAllStores(): Promise<StoreSchema> {
  const entries = await Promise.all(KEYS.map(async (k) => [k, await readStore(k)] as const))
  return Object.fromEntries(entries) as unknown as StoreSchema
}

async function persistValue<K extends StoreKey>(key: K, value: StoreSchema[K]): Promise<void> {
  const serialized = JSON.stringify(value)
  if (lastRaw.get(key) === serialized) return
  await ensureDir()
  const tmp = fileOf(key) + '.tmp'
  await fs.writeFile(tmp, serialized, 'utf-8')
  await fs.rename(tmp, fileOf(key))
  lastRaw.set(key, serialized)
}

export function writeStore<K extends StoreKey>(key: K, value: StoreSchema[K]): Promise<void> {
  prewarmed.delete(key)

  if (inFlight.has(key)) {
    return new Promise<void>((resolve, reject) => {
      const slot = pending.get(key)
      if (slot) {
        slot.value = value
        slot.waiters.push({ resolve, reject })
      } else {
        pending.set(key, { value, waiters: [{ resolve, reject }] })
      }
    })
  }

  let firstResolve!: () => void
  let firstReject!: (err: unknown) => void
  const firstPromise = new Promise<void>((resolve, reject) => {
    firstResolve = resolve
    firstReject = reject
  })

  const runner = (async () => {
    try {
      await persistValue(key, value)
      firstResolve()
    } catch (err) {
      firstReject(err)
    }

    while (pending.has(key)) {
      const next = pending.get(key)!
      pending.delete(key)
      try {
        await persistValue(key, next.value as StoreSchema[K])
        for (const w of next.waiters) w.resolve()
      } catch (err) {
        for (const w of next.waiters) w.reject(err)
      }
    }
  })().finally(() => {
    inFlight.delete(key)
  })

  inFlight.set(key, runner)
  return firstPromise
}

/** Guardado síncrono atómico para asegurar que no se pierdan cambios al cerrar la ventana. */
export function writeStoreSync<K extends StoreKey>(key: K, value: StoreSchema[K]): boolean {
  try {
    prewarmed.delete(key)
    const serialized = JSON.stringify(value)
    if (lastRaw.get(key) === serialized) return true
    if (!dirReady) {
      mkdirSync(dataDir(), { recursive: true })
      dirReady = true
    }
    const tmp = fileOf(key) + '.sync.tmp'
    writeFileSync(tmp, serialized, 'utf-8')
    renameSync(tmp, fileOf(key))
    lastRaw.set(key, serialized)
    return true
  } catch (err) {
    console.error(`[store] No se pudo guardar síncronamente ${key}`, err)
    return false
  }
}
