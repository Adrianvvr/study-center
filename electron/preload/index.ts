import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, StoreKey, StoreSchema } from '../../src/shared/types'

// Custom APIs for renderer
const api = {
  store: {
    read: <K extends StoreKey>(key: K): Promise<StoreSchema[K]> =>
      ipcRenderer.invoke(IPC.storeRead, key),
    readAll: (): Promise<StoreSchema> => ipcRenderer.invoke(IPC.storeReadAll),
    setScope: (userId: string | null): Promise<StoreSchema> =>
      ipcRenderer.invoke(IPC.storeSetScope, userId),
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
  }
}

export type Api = typeof api

try {
  contextBridge.exposeInMainWorld('api', api)
} catch (error) {
  console.error(error)
}
