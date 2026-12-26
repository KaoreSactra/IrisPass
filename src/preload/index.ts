import { contextBridge, ipcRenderer } from 'electron'
import { API_METHODS } from '../shared/types'

const api = Object.fromEntries(API_METHODS.map((m) => [m, (...args: unknown[]) => ipcRenderer.invoke(m, ...args)]))

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld('onMenu', (listener: (command: string, value: string) => void) => {
  const handler = (_event: unknown, command: string, value: string): void => listener(command, value)
  ipcRenderer.on('menu', handler)
  return () => { ipcRenderer.removeListener('menu', handler) }
})
contextBridge.exposeInMainWorld('onChanged', (listener: () => void) => {
  const handler = (): void => listener()
  ipcRenderer.on('changed', handler)
  return () => { ipcRenderer.removeListener('changed', handler) }
})
