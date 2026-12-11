import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { basename, join, win32 } from 'path'
import { promises as fs, mkdirSync, writeFileSync } from 'fs'
import { is } from '@electron-toolkit/utils'
import {
  IPC,
  type AiAskRequest,
  type ExtractSyllabusRequest,
  type PrioritizeScheduleRequest
} from '../../src/shared/types'
import { dataDir, isStoreKey, readStore, writeStore, writeStoreSync } from './store'
import {
  askStudyAssistant,
  extractSyllabusTopics,
  getAiStatus,
  prioritizeStudySchedule
} from './aiService'
import { extractPdfText } from './pdfText'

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
  ipcMain.handle(IPC.pdfPick, async (e, multi: unknown = true) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const props: ('openFile' | 'multiSelections')[] =
      multi === false ? ['openFile'] : ['openFile', 'multiSelections']
    const opts = {
      title: 'Añadir PDFs',
      properties: props,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled) return []
    return Promise.all(r.filePaths.map(pdfInfo))
  })

  ipcMain.handle(IPC.pdfRelinkFolder, async (e, items: unknown) => {
    if (!Array.isArray(items)) return []
    const valid = items.filter(
      (x): x is { id: string; path: string } =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as { id?: unknown }).id === 'string' &&
        typeof (x as { path?: unknown }).path === 'string'
    )
    if (!valid.length) return []

    const win = BrowserWindow.fromWebContents(e.sender)
    const opts = {
      title: 'Buscar PDFs en carpeta',
      properties: ['openDirectory'] as 'openDirectory'[]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return []

    const pdfByName = new Map<string, string>()
    const MAX_DEPTH = 8
    const MAX_ENTRIES = 50_000
    let seen = 0

    async function walk(dir: string, depth: number): Promise<void> {
      if (depth > MAX_DEPTH || seen >= MAX_ENTRIES) return
      let entries
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (seen >= MAX_ENTRIES) return
        seen++
        if (entry.isDirectory()) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
          await walk(join(dir, entry.name), depth + 1)
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
          const key = entry.name.toLowerCase()
          if (!pdfByName.has(key)) pdfByName.set(key, join(dir, entry.name))
        }
      }
    }

    await walk(r.filePaths[0], 0)

    const found: { id: string; path: string; size: number }[] = []
    for (const item of valid) {
      const name = (
        item.path.includes('\\') ? win32.basename(item.path) : basename(item.path)
      ).toLowerCase()
      const target = pdfByName.get(name)
      if (!target) continue
      try {
        const info = await pdfInfo(target)
        found.push({ id: item.id, path: info.path, size: info.size })
      } catch {
        /* ignore unreadable match */
      }
    }
    return found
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

  // ── Asistente de Estudio con IA (todas las llamadas HTTP ocurren en Main Process) ──
  const normalizeBytes = (raw: unknown): Uint8Array | undefined => {
    if (raw instanceof Uint8Array) return raw
    if (ArrayBuffer.isView(raw)) {
      return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
    }
    return undefined
  }

  ipcMain.handle(IPC.aiStatus, () => getAiStatus())

  ipcMain.handle(IPC.aiAsk, async (_e, rawReq: unknown) => {
    if (!rawReq || typeof rawReq !== 'object') {
      return {
        ok: false,
        error: { code: 'EMPTY_CONTENT', message: 'Solicitud inválida para consultar a la IA.' }
      }
    }
    const req = rawReq as AiAskRequest
    let content = typeof req.text === 'string' ? req.text : ''
    let extractedPages: number | undefined

    if (req.sourceType === 'pdf' && (req.pdfPath || req.pdfBytes)) {
      try {
        const pdfPath = req.pdfPath ? assertPdf(req.pdfPath) : undefined
        const extracted = await extractPdfText({ pdfPath, pdfBytes: normalizeBytes(req.pdfBytes) })
        content = extracted.text
        extractedPages = extracted.pages
        if (content.trim().length < 20 && !req.selectedExcerpt?.trim()) {
          return {
            ok: false,
            error: {
              code: 'PDF_EXTRACTION_ERROR',
              message:
                'Este PDF apenas contiene texto seleccionable (puede estar escaneado como imagen).'
            }
          }
        }
      } catch (err) {
        return {
          ok: false,
          error: {
            code: 'PDF_EXTRACTION_ERROR',
            message:
              err instanceof Error
                ? `No se pudo leer el texto del PDF: ${err.message}`
                : 'No se pudo extraer el texto del PDF.'
          }
        }
      }
    }

    return askStudyAssistant({
      sourceTitle: req.sourceTitle,
      subjectName: req.subjectName,
      content,
      selectedExcerpt: req.selectedExcerpt,
      action: req.action,
      messages: Array.isArray(req.messages) ? req.messages : [],
      extractedPages
    })
  })

  ipcMain.handle(IPC.aiExtractSyllabus, async (_e, rawReq: unknown) => {
    if (!rawReq || typeof rawReq !== 'object') {
      return {
        ok: false,
        error: { code: 'EMPTY_CONTENT', message: 'Solicitud inválida para extraer el temario.' }
      }
    }
    const req = rawReq as ExtractSyllabusRequest
    let content = typeof req.text === 'string' ? req.text : ''

    if (req.pdfPath || req.pdfBytes) {
      try {
        const pdfPath = req.pdfPath ? assertPdf(req.pdfPath) : undefined
        const extracted = await extractPdfText({ pdfPath, pdfBytes: normalizeBytes(req.pdfBytes) })
        content = extracted.text
      } catch (err) {
        return {
          ok: false,
          error: {
            code: 'PDF_EXTRACTION_ERROR',
            message:
              err instanceof Error
                ? `No se pudo leer el PDF: ${err.message}`
                : 'No se pudo extraer el texto del PDF.'
          }
        }
      }
    }

    return extractSyllabusTopics({ subjectName: req.subjectName, content })
  })

  ipcMain.handle(IPC.aiPrioritizeSchedule, async (_e, rawReq: unknown) => {
    if (!rawReq || typeof rawReq !== 'object') {
      return {
        ok: false,
        error: { code: 'EMPTY_CONTENT', message: 'Solicitud inválida para priorizar el estudio.' }
      }
    }
    return prioritizeStudySchedule(rawReq as PrioritizeScheduleRequest)
  })
}
