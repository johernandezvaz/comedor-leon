import type { KioskApi } from '../shared/ipc'

declare global {
  interface Window {
    api: KioskApi
  }
}

export {}
