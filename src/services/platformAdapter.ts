import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { DEFAULTS, type StoreKey, type StoreSchema } from '../shared/types'

const STORE_KEYS = Object.keys(DEFAULTS) as StoreKey[]
const MIGRATED_MARKER_KEY = 'study-center:store:migrated-to-accounts'

let activeScope: string | null = null

export type AppPlatform = 'electron' | 'android' | 'ios' | 'web'

export function isElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.api?.store)
}

export function isNativeMobile(): boolean {
  return Capacitor.isNativePlatform()
}

export function getPlatform(): AppPlatform {
  if (isElectron()) return 'electron'
  const p = Capacitor.getPlatform()
  if (p === 'android' || p === 'ios') return p
  return 'web'
}

function safeScope(userId: string): string {
  return userId.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
}

function scopedStorageKey(key: StoreKey, scope: string | null = activeScope): string {
  return scope ? `study-center:store:${scope}:${key}` : `study-center:store:${key}`
}

function mergeWithDefault<K extends StoreKey>(key: K, parsed: unknown): StoreSchema[K] {
  const defaults = DEFAULTS[key]
  if (
    !Array.isArray(defaults) &&
    typeof defaults === 'object' &&
    defaults !== null &&
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed)
  ) {
    return { ...defaults, ...parsed } as StoreSchema[K]
  }
  return (parsed ?? structuredClone(defaults)) as StoreSchema[K]
}

async function readNonElectronKey<K extends StoreKey>(key: K): Promise<StoreSchema[K]> {
  const storageKey = scopedStorageKey(key)
  let raw: string | null
  try {
    raw = localStorage.getItem(storageKey)
  } catch {
    raw = null
  }

  if (raw === null && Capacitor.isNativePlatform()) {
    try {
      const res = await Preferences.get({ key: storageKey })
      raw = res.value
      if (raw !== null) {
        try {
          localStorage.setItem(storageKey, raw)
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }

  if (raw === null) return structuredClone(DEFAULTS[key])

  try {
    const parsed = JSON.parse(raw)
    return mergeWithDefault(key, parsed)
  } catch {
    return structuredClone(DEFAULTS[key])
  }
}

async function readAllNonElectron(): Promise<StoreSchema> {
  const entries = await Promise.all(
    STORE_KEYS.map(async (k) => [k, await readNonElectronKey(k)] as const)
  )
  return Object.fromEntries(entries) as unknown as StoreSchema
}

async function writeNonElectronKey<K extends StoreKey>(
  key: K,
  value: StoreSchema[K]
): Promise<boolean> {
  const storageKey = scopedStorageKey(key)
  const serialized = JSON.stringify(value)
  try {
    localStorage.setItem(storageKey, serialized)
  } catch {
    /* ignore */
  }
  if (Capacitor.isNativePlatform()) {
    try {
      await Preferences.set({ key: storageKey, value: serialized })
    } catch {
      /* ignore */
    }
  }
  return true
}

function writeNonElectronKeySync<K extends StoreKey>(key: K, value: StoreSchema[K]): boolean {
  const storageKey = scopedStorageKey(key)
  try {
    const serialized = JSON.stringify(value)
    localStorage.setItem(storageKey, serialized)
    if (Capacitor.isNativePlatform()) {
      void Preferences.set({ key: storageKey, value: serialized }).catch(() => {})
    }
    return true
  } catch {
    return false
  }
}

async function migrateLegacyLocalData(targetScope: string): Promise<void> {
  try {
    if (localStorage.getItem(MIGRATED_MARKER_KEY)) return
    const hasScopedData = STORE_KEYS.some(
      (k) => localStorage.getItem(scopedStorageKey(k, targetScope)) !== null
    )
    if (hasScopedData) return

    let migratedAny = false
    for (const k of STORE_KEYS) {
      const legacyKey = scopedStorageKey(k, null)
      const legacyVal = localStorage.getItem(legacyKey)
      if (legacyVal !== null) {
        const targetKey = scopedStorageKey(k, targetScope)
        localStorage.setItem(targetKey, legacyVal)
        if (Capacitor.isNativePlatform()) {
          await Preferences.set({ key: targetKey, value: legacyVal }).catch(() => {})
        }
        migratedAny = true
      }
    }
    if (migratedAny) {
      localStorage.setItem(MIGRATED_MARKER_KEY, targetScope)
    }
  } catch {
    /* ignore */
  }
}

export const platformAdapter = {
  store: {
    hasBatchRead(): boolean {
      if (isElectron()) {
        return typeof window.api?.store?.readAll === 'function'
      }
      return true
    },

    read<K extends StoreKey>(key: K): Promise<StoreSchema[K]> {
      if (isElectron()) {
        return window.api!.store.read(key)
      }
      return readNonElectronKey(key)
    },

    readAll(): Promise<StoreSchema> {
      if (isElectron() && typeof window.api?.store?.readAll === 'function') {
        return window.api.store.readAll()
      }
      return readAllNonElectron()
    },

    async setScope(userId: string | null): Promise<StoreSchema> {
      if (isElectron() && typeof window.api?.store?.setScope === 'function') {
        return window.api.store.setScope(userId)
      }
      const nextScope = userId && userId.trim() ? safeScope(userId) : null
      activeScope = nextScope
      if (nextScope) {
        await migrateLegacyLocalData(nextScope)
      }
      return readAllNonElectron()
    },

    write<K extends StoreKey>(key: K, value: StoreSchema[K]): Promise<boolean> {
      if (isElectron()) {
        return window.api!.store.write(key, value)
      }
      return writeNonElectronKey(key, value)
    },

    writeSync<K extends StoreKey>(key: K, value: StoreSchema[K]): boolean {
      if (isElectron()) {
        return typeof window.api?.store?.writeSync === 'function'
          ? window.api.store.writeSync(key, value)
          : false
      }
      return writeNonElectronKeySync(key, value)
    },

    path(): Promise<string> {
      if (isElectron() && typeof window.api?.store?.path === 'function') {
        return window.api.store.path()
      }
      return Promise.resolve(
        isNativeMobile()
          ? 'Almacenamiento interno de la app (Android)'
          : 'Almacenamiento local del navegador'
      )
    },

    canOpenFolder(): boolean {
      return isElectron() && typeof window.api?.store?.openFolder === 'function'
    },

    openFolder(): Promise<string> {
      if (isElectron() && typeof window.api?.store?.openFolder === 'function') {
        return window.api.store.openFolder()
      }
      return Promise.resolve('')
    }
  },

  win: {
    setProgress(progress: number): void {
      window.api?.win?.setProgress?.(progress)
    }
  },

  audio: {
    list(): Promise<{ name: string; url: string }[]> {
      if (isElectron() && typeof window.api?.audio?.list === 'function') {
        return window.api.audio.list()
      }
      return Promise.resolve([])
    }
  },

  pdf: {
    supportsNativeFilePaths(): boolean {
      return isElectron() && Boolean(window.api?.pdf)
    },

    pick(multi = true): Promise<{ path: string; name: string; size: number }[]> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.pick(multi)
      }
      return Promise.resolve([])
    },

    stat(p: string): Promise<{ path: string; name: string; size: number } | null> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.stat(p)
      }
      return Promise.resolve(null)
    },

    relinkFolder(
      items: { id: string; path: string }[]
    ): Promise<{ id: string; path: string; size: number }[]> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.relinkFolder(items)
      }
      return Promise.resolve([])
    },

    read(p: string): Promise<Uint8Array | null> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.read(p)
      }
      return Promise.resolve(null)
    },

    pathOf(f: File): string {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.pathOf(f)
      }
      return ''
    },

    annLoad(id: string): Promise<unknown> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.annLoad(id)
      }
      return Promise.resolve(null)
    },

    annSave(id: string, data: unknown): Promise<boolean> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.annSave(id, data)
      }
      return Promise.resolve(false)
    },

    annSaveSync(id: string, data: unknown): boolean {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.annSaveSync(id, data)
      }
      return false
    },

    annDelete(id: string): Promise<boolean> {
      if (isElectron() && window.api?.pdf) {
        return window.api.pdf.annDelete(id)
      }
      return Promise.resolve(true)
    }
  }
}
