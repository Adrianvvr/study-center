import { app } from 'electron'
import { join } from 'path'
import { promises as fs, mkdirSync, renameSync, writeFileSync } from 'fs'
import { DEFAULTS, StoreKey, StoreSchema } from '../../src/shared/types'

/**
 * Persistencia JSON local: un archivo por colección en userData/data.
 * Escritura atómica (tmp + rename) y cola por clave para evitar corrupción
 * si se guarda muy rápido (p. ej. autosave de notas).
 */
const KEYS = Object.keys(DEFAULTS) as StoreKey[]
const queues = new Map<StoreKey, Promise<unknown>>()
const lastRaw = new Map<StoreKey, string>()
let dirReady = false

export const dataDir = (): string => join(app.getPath('userData'), 'data')
const fileOf = (key: StoreKey): string => join(dataDir(), `${key}.json`)

async function ensureDir(): Promise<void> {
  if (dirReady) return
  await fs.mkdir(dataDir(), { recursive: true })
  dirReady = true
}

export function isStoreKey(key: unknown): key is StoreKey {
  return typeof key === 'string' && (KEYS as string[]).includes(key)
}

export async function readStore<K extends StoreKey>(key: K): Promise<StoreSchema[K]> {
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

export function writeStore<K extends StoreKey>(key: K, value: StoreSchema[K]): Promise<void> {
  const task = (queues.get(key) ?? Promise.resolve()).then(async () => {
    const serialized = JSON.stringify(value, null, 2)
    if (lastRaw.get(key) === serialized) return
    await ensureDir()
    const tmp = fileOf(key) + '.tmp'
    await fs.writeFile(tmp, serialized, 'utf-8')
    await fs.rename(tmp, fileOf(key))
    lastRaw.set(key, serialized)
  })
  queues.set(
    key,
    task.catch(() => {})
  )
  return task
}

/** Guardado síncrono atómico para asegurar que no se pierdan cambios al cerrar la ventana. */
export function writeStoreSync<K extends StoreKey>(key: K, value: StoreSchema[K]): boolean {
  try {
    const serialized = JSON.stringify(value, null, 2)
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
