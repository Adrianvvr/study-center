import { app, ipcMain } from 'electron'
import { join } from 'path'
import { promises as fs } from 'fs'
import { is } from '@electron-toolkit/utils'
import { IPC } from '../shared/types'
import { dataDir, isStoreKey, readStore, writeStore } from './store'

const AUDIO_EXT = ['.mp3', '.ogg', '.wav', '.m4a', '.flac']

export function registerIpcHandlers(): void {
  ipcMain.handle(IPC.storeRead, (_e, key: unknown) => {
    if (!isStoreKey(key)) throw new Error(`Clave inválida: ${String(key)}`)
    return readStore(key)
  })

  ipcMain.handle(IPC.storeWrite, async (_e, key: unknown, value: unknown) => {
    if (!isStoreKey(key)) throw new Error(`Clave inválida: ${String(key)}`)
    if (value === undefined || value === null) throw new Error('Valor inválido')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await writeStore(key, value as any)
    return true
  })

  ipcMain.handle(IPC.storePath, () => dataDir())

  // Lista pistas de audio locales: <proyecto>/resources/audio (dev) o
  // <resources>/audio (build). Devuelve nombre + ruta file:// reproducible.
  ipcMain.handle(IPC.audioList, async () => {
    const dir = is.dev
      ? join(app.getAppPath(), 'resources', 'audio')
      : join(process.resourcesPath, 'audio')
    try {
      const files = await fs.readdir(dir)
      return files
        .filter((f) => AUDIO_EXT.includes(f.slice(f.lastIndexOf('.')).toLowerCase()))
        .map((f) => ({
          name: f.replace(/\.[^.]+$/, ''),
          url: 'file:///' + join(dir, f).replace(/\\/g, '/')
        }))
    } catch {
      return []
    }
  })
}
