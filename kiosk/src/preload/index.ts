import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type KioskApi, type KioskSnapshot } from '../shared/ipc'

function subscribe<T>(channel: string, cb: (v: T) => void): () => void {
  const listener = (_e: unknown, v: T): void => cb(v)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: KioskApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo),
  getSnapshot: () => ipcRenderer.invoke(IPC.getSnapshot),
  onSnapshot: (cb) => subscribe<KioskSnapshot>(IPC.snapshot, cb),
  onOpenSetup: (cb) => subscribe<void>(IPC.openSetup, () => cb()),
  register: (employeeNumber) => ipcRenderer.invoke(IPC.register, { employeeNumber }),
  registerVisitor: (pin, visitorName) => ipcRenderer.invoke(IPC.visitor, { pin, visitorName }),
  setup: {
    verifyAdmin: (serverUrl, username, password) =>
      ipcRenderer.invoke(IPC.setupVerifyAdmin, { serverUrl, username, password }),
    getConfig: () => ipcRenderer.invoke(IPC.setupGetConfig),
    listPrinters: () => ipcRenderer.invoke(IPC.setupListPrinters),
    save: (input) => ipcRenderer.invoke(IPC.setupSave, input),
    testPrint: (printerName, printerMode) => ipcRenderer.invoke(IPC.setupTestPrint, { printerName, printerMode }),
    lock: () => ipcRenderer.invoke(IPC.setupLock),
    quit: () => ipcRenderer.invoke(IPC.quit)
  }
}

contextBridge.exposeInMainWorld('api', api)
