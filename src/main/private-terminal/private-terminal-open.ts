// Whether a secret may stand in Bloom's own window, for the agents that can look at windows of this computer.
import { webContents } from 'electron'
import { isInstaboxKeyPage } from '#shared/cloud-machines/private-terminal'

let isOpen = false

export function setPrivateTerminalOpen(open: boolean): void {
  isOpen = open
}

export const isSecretInWindow = (): boolean =>
  isOpen ||
  webContents
    .getAllWebContents()
    .some((each) => each.getType() === 'webview' && isInstaboxKeyPage(each.getURL()))
