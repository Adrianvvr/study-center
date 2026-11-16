import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { basename } from 'path'
import { join } from 'path'
import { promises as fs, mkdirSync, writeFileSync } from 'fs'
import { is } from '@electron-toolkit/utils'
import { IPC } from '../../src/shared/types'
import { dataDir, isStoreKey, readStore, writeStore, writeStoreSync } from './store'

const AUDIO_EXT = ['.mp3', '.ogg', '.wav', '.m4a', '.flac']

const annDir = (): string => join(dataDir(), 'pdf-annotations')
const annFile = (id: string): string => {
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw new Error('Id inválido')
  return join(annDir(), `${id}.json`)
}
const assertPdf = (p: unknown): string => {
  if (typeof p !== 'string' || !p.toLowerCase().endsWith('.pdf')) throw new Error('Ruta inválida')
  return p
}
const pdfInfo = async (p: string): Promise<{ path: string; name: string; size: number }> => ({
  path: p,
  name: basename(p),
  size: (await fs.stat(p)).size
})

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

  // Guardado síncrono al cerrar la app para evitar pérdida de datos en debounce
  ipcMain.on(IPC.storeWriteSync, (e, key: unknown, value: unknown) => {
    if (!isStoreKey(key) || value === undefined || value === null) {
      e.returnValue = false
      return
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    e.returnValue = writeStoreSync(key, value as any)
  })

  ipcMain.handle(IPC.storePath, () => dataDir())

  ipcMain.handle(IPC.storeOpenFolder, async () => {
    const dir = dataDir()
    await fs.mkdir(dir, { recursive: true })
    await shell.openPath(dir)
    return dir
  })

  ipcMain.on(IPC.winProgress, (e, progress: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || win.isDestroyed()) return
    const p = typeof progress === 'number' && Number.isFinite(progress) ? progress : -1
    win.setProgressBar(p < 0 ? -1 : Math.min(1, Math.max(0, p)))
  })

  // ── PDFs: se quedan en su ubicación original; solo se guarda la ruta ──
  ipcMain.handle(IPC.pdfPick, async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts = {
      title: 'Añadir PDFs',
      properties: ['openFile', 'multiSelections'] as ('openFile' | 'multiSelections')[],
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled) return []
    return Promise.all(r.filePaths.map(pdfInfo))
  })

  ipcMain.handle(IPC.pdfStat, async (_e, p: unknown) => {
    try {
      return await pdfInfo(assertPdf(p))
    } catch {
      return null
    }
  })

  let annDirReady = false

  ipcMain.handle(IPC.pdfRead, async (_e, p: unknown) => {
    try {
      return await fs.readFile(assertPdf(p))
    } catch {
      return null
    }
  })

  // ── Anotaciones: un JSON por documento en userData/data/pdf-annotations ──
  ipcMain.handle(IPC.annLoad, async (_e, id: string) => {
    try {
      return JSON.parse(await fs.readFile(annFile(id), 'utf-8'))
    } catch {
      return null
    }
  })
  ipcMain.handle(IPC.annSave, async (_e, id: string, data: unknown) => {
    if (!annDirReady) {
      await fs.mkdir(annDir(), { recursive: true })
      annDirReady = true
    }
    const tmp = annFile(id) + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(data), 'utf-8')
    await fs.rename(tmp, annFile(id))
    return true
  })
  // Síncrono: garantiza el guardado al cerrar la ventana
  ipcMain.on(IPC.annSaveSync, (e, id: string, data: unknown) => {
    try {
      if (!annDirReady) {
        mkdirSync(annDir(), { recursive: true })
        annDirReady = true
      }
      writeFileSync(annFile(id), JSON.stringify(data), 'utf-8')
      e.returnValue = true
    } catch {
      e.returnValue = false
    }
  })
  ipcMain.handle(IPC.annDelete, async (_e, id: string) => {
    await fs.rm(annFile(id), { force: true })
    return true
  })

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
