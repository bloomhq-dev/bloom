import { ipcRenderer } from 'electron'
import {
  PRIVATE_TERMINAL_EVENT,
  type PrivateTerminalApi,
  type PrivateTerminalEvent
} from '#shared/cloud-machines/private-terminal'
import { subscribeToIpc } from '../subscribe-to-ipc'

export const privateTerminalApi: PrivateTerminalApi = {
  run: (args) => ipcRenderer.invoke('privateTerminal:run', args),
  write: (args) => ipcRenderer.invoke('privateTerminal:write', args),
  resize: (args) => ipcRenderer.invoke('privateTerminal:resize', args),
  close: () => ipcRenderer.invoke('privateTerminal:close'),
  onEvent: (listener) =>
    subscribeToIpc(PRIVATE_TERMINAL_EVENT, (_event, told: PrivateTerminalEvent) => listener(told))
}
