import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type AppInfo, type KioskApi } from '../shared/ipc'

const api: KioskApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo) as Promise<AppInfo>,
  onOpenSetup: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.openSetup, listener)
    return () => ipcRenderer.removeListener(IPC.openSetup, listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
