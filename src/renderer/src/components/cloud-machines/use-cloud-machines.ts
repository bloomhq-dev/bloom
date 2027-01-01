// The one copy of the cloud machines in this window. It is read again while something shows it.
import { useEffect, useSyncExternalStore } from 'react'
import type { CloudProviderView, CloudView } from '#shared/cloud-machines/cloud-machines'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'

type CloudMethod = Extract<keyof RpcResultByMethod, `cloudMachines.${string}`>

const HERE = { kind: 'local' } as const
const READ_EVERY_MS = 4_000
const EMPTY: CloudView = { providers: [], jobs: [], machines: [] }

let view: CloudView = EMPTY
let started = false
let reading: Promise<void> | null = null
const listeners = new Set<() => void>()

export function refreshCloud(): Promise<void> {
  reading ??= callRuntimeRpc(HERE, 'cloudMachines.view', undefined, { background: true })
    .then((next) => {
      view = next
      listeners.forEach((listener) => listener())
    })
    .catch((error: unknown) => console.warn('[cloud-machines] could not read them', error))
    .finally(() => (reading = null))
  return reading
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!started && !isPairedWebClientWindow()) {
    started = true
    void refreshCloud()
  }
  return () => listeners.delete(listener)
}
const read = (): CloudView => view

/** `live` keeps it fresh, for a list the person looks at. */
export function useCloudMachines(live = false): CloudView {
  useEffect(() => {
    if (!live || isPairedWebClientWindow()) {
      return
    }
    void refreshCloud()
    const timer = setInterval(() => void refreshCloud(), READ_EVERY_MS)
    return () => clearInterval(timer)
  }, [live])
  return useSyncExternalStore(subscribe, read)
}

export const connectedProviders = ({ providers }: CloudView): CloudProviderView[] =>
  providers.filter(({ connected }) => connected)

/** Nothing of this shows before a provider is connected, or while something is still there. */
export const isCloudShown = (cloud: CloudView): boolean =>
  connectedProviders(cloud).length > 0 || cloud.jobs.some(({ machine }) => machine !== 'gone')

/** Does one thing, and reads the list again whether it worked or not. */
export async function askCloud<T = { done: true }>(
  method: CloudMethod,
  params: unknown = undefined
): Promise<T> {
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers name the result of the method they give.
    return (await callRuntimeRpc(HERE, method as 'cloudMachines.agree', params as never)) as T
  } finally {
    await refreshCloud()
  }
}
