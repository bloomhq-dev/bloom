// The one copy of the cloud machines in this window. It is read again while something shows it.
import { useEffect, useSyncExternalStore } from 'react'
import type {
  CloudProviderId,
  CloudProviderView,
  CloudView
} from '#shared/cloud-machines/cloud-machines'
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

/** `known` asks no provider, so it may run all the time. */
export function refreshCloud(known = false): Promise<void> {
  reading ??= callRuntimeRpc(HERE, 'cloudMachines.view', { known }, { background: true })
    .then((next) => {
      view = next
      listeners.forEach((listener) => listener())
    })
    .catch((error: unknown) => console.warn('[cloud-machines] could not read them', error))
    .finally(() => (reading = null))
  return reading
}

/** A read that began before what just happened knows nothing of it. */
export async function refreshCloudAfresh(): Promise<void> {
  await reading
  await refreshCloud()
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

/** As last read, for code that just changed it. */
export const cloudProviderNow = (id: CloudProviderId): CloudProviderView | undefined =>
  view.providers.find((provider) => provider.id === id)

const watchers = { all: 0, jobs: 0 }
let timer: ReturnType<typeof setInterval> | null = null

/** One clock for all that watch, however many rows they are. */
function watch(what: keyof typeof watchers): () => void {
  watchers[what]++
  void refreshCloud(what === 'jobs')
  timer ??= setInterval(() => void refreshCloud(watchers.all === 0), READ_EVERY_MS)
  return () => {
    watchers[what]--
    if (timer && watchers.all + watchers.jobs === 0) {
      clearInterval(timer)
      timer = null
    }
  }
}

/** `live` keeps it fresh, for a list the person looks at; `jobs` only what Bloom's own jobs do; `once` reads it as the page opens. */
export function useCloudMachines(live: boolean | 'jobs' | 'once' = false): CloudView {
  useEffect(() => {
    if (!live || isPairedWebClientWindow()) {
      return
    }
    if (live === 'once') {
      void refreshCloud(true)
      return
    }
    return watch(live === 'jobs' ? 'jobs' : 'all')
  }, [live])
  return useSyncExternalStore(subscribe, read)
}

/** Whether the machine behind a server that does not answer only sleeps. Null asks nothing. */
export const useIsCloudMachineAsleep = (environmentId: string | null): boolean =>
  useCloudMachines(environmentId ? 'jobs' : false).jobs.some(
    (job) =>
      environmentId !== null && job.environmentId === environmentId && job.machine === 'asleep'
  )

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
    await refreshCloudAfresh()
  }
}
