import { contextBridge, ipcRenderer, webUtils } from 'electron'
import {
  IPC,
  type AiAskRequest,
  type AiAskResponse,
  type AiResult,
  type AiStatus,
  type ExtractSyllabusRequest,
  type ExtractSyllabusResponse,
  type PrioritizeScheduleRequest,
  type SpacedRepetitionPlan,
  type StoreKey,
  type StoreSchema
} from '../../src/shared/types'

// Custom APIs for renderer
const api = {
  store: {
    read: <K extends StoreKey>(key: K): Promise<StoreSchema[K]> =>
      ipcRenderer.invoke(IPC.storeRead, key),
    write: <K extends StoreKey>(key: K, value: StoreSchema[K]): Promise<boolean> =>
      ipcRenderer.invoke(IPC.storeWrite, key, value),
    writeSync: <K extends StoreKey>(key: K, value: StoreSchema[K]): boolean =>
      ipcRenderer.sendSync(IPC.storeWriteSync, key, value),
    path: (): Promise<string> => ipcRenderer.invoke(IPC.storePath),
    openFolder: (): Promise<string> => ipcRenderer.invoke(IPC.storeOpenFolder)
  },
  win: {
    setProgress: (progress: number): void => ipcRenderer.send(IPC.winProgress, progress)
  },
  audio: {
    list: (): Promise<{ name: string; url: string }[]> => ipcRenderer.invoke(IPC.audioList)
  },
  pdf: {
    pick: (multi = true): Promise<{ path: string; name: string; size: number }[]> =>
      ipcRenderer.invoke(IPC.pdfPick, multi),
    stat: (p: string): Promise<{ path: string; name: string; size: number } | null> =>
      ipcRenderer.invoke(IPC.pdfStat, p),
    relinkFolder: (
      items: { id: string; path: string }[]
    ): Promise<{ id: string; path: string; size: number }[]> =>
      ipcRenderer.invoke(IPC.pdfRelinkFolder, items),
    read: (p: string): Promise<Uint8Array | null> => ipcRenderer.invoke(IPC.pdfRead, p),
    pathOf: (f: File): string => webUtils.getPathForFile(f),
    annLoad: (id: string): Promise<unknown> => ipcRenderer.invoke(IPC.annLoad, id),
    annSave: (id: string, data: unknown): Promise<boolean> =>
      ipcRenderer.invoke(IPC.annSave, id, data),
    annSaveSync: (id: string, data: unknown): boolean =>
      ipcRenderer.sendSync(IPC.annSaveSync, id, data),
    annDelete: (id: string): Promise<boolean> => ipcRenderer.invoke(IPC.annDelete, id)
  },
  ai: {
    status: (): Promise<AiStatus> => ipcRenderer.invoke(IPC.aiStatus),
    ask: (req: AiAskRequest): Promise<AiResult<AiAskResponse>> =>
      ipcRenderer.invoke(IPC.aiAsk, req),
    extractSyllabus: (req: ExtractSyllabusRequest): Promise<AiResult<ExtractSyllabusResponse>> =>
      ipcRenderer.invoke(IPC.aiExtractSyllabus, req),
    prioritizeSchedule: (req: PrioritizeScheduleRequest): Promise<AiResult<SpacedRepetitionPlan>> =>
      ipcRenderer.invoke(IPC.aiPrioritizeSchedule, req)
  }
}

export type Api = typeof api

try {
  contextBridge.exposeInMainWorld('api', api)
} catch (error) {
  console.error(error)
}
