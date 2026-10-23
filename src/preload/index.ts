import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { IPC, StoreKey, StoreSchema } from '../shared/types'

// Custom APIs for renderer
const api = {
  store: {
    read: <K extends StoreKey>(key: K): Promise<StoreSchema[K]> =>
      ipcRenderer.invoke(IPC.storeRead, key),
    write: <K extends StoreKey>(key: K, value: StoreSchema[K]): Promise<boolean> =>
      ipcRenderer.invoke(IPC.storeWrite, key, value),
    path: (): Promise<string> => ipcRenderer.invoke(IPC.storePath)
  },
  audio: {
    list: (): Promise<{ name: string; url: string }[]> => ipcRenderer.invoke(IPC.audioList)
  }
}

export type Api = typeof api

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
