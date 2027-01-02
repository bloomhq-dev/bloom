// Workers of this chat whose machine at a cloud provider is not there yet. The host has no dispatch
// for them, so the list would otherwise be silent while one is started, and when it could not be.
import { useMemo, useSyncExternalStore } from 'react'
import { jobWords } from '@/components/cloud-machines/cloud-words'
import { openCloudSettings } from '@/components/cloud-machines/open-cloud-settings'
import {
  connectedProviders,
  useCloudMachines
} from '@/components/cloud-machines/use-cloud-machines'
import { useTranslate } from '@/i18n/use-translate'
import { useNow } from '@/lib/window-activity/use-now'
import type { CloudJobView } from '#shared/cloud-machines/cloud-machines'
import type { WorkerRunsOn } from '#shared/execution-host/worker-runs-on'
import { WORKER_DOCK_FAILURE_MS, workerDockClearable } from '#shared/orchestration/dock/worker-dock'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { WorkerDockRowView } from './WorkerDockRow'

const NONE: readonly CloudJobView[] = []
const listeners = new Set<() => void>()
let dismissed: ReadonlySet<string> = new Set()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const readDismissed = (): ReadonlySet<string> => dismissed

/** A job that failed has no settlement on the host to clear, so this window remembers it. */
function dismissCloudJobRows(rowIds: readonly string[]): void {
  if (rowIds.length > 0) {
    dismissed = new Set([...dismissed, ...rowIds])
    listeners.forEach((listener) => listener())
  }
}

const rowId = (job: CloudJobView): string => `cloud:${job.id}`

/** The chat's jobs to list. Cloud jobs are read from this computer's own host only. */
export function useChatCloudJobs(
  sessionId: string,
  target: RuntimeClientTarget | undefined
): readonly CloudJobView[] {
  const here = target === undefined || target.kind === 'local'
  const known = useCloudMachines()
  const { jobs } = useCloudMachines(here && connectedProviders(known).length > 0 ? 'jobs' : false)
  const gone = useSyncExternalStore(subscribe, readDismissed)
  const now = useNow(60_000, here && jobs.some(({ state }) => state === 'failed'))
  return useMemo(() => {
    const listed = here
      ? jobs.filter(
          (job) =>
            job.chat === sessionId &&
            job.dispatchId === null &&
            // The button above the message field already says that these wait for an OK.
            !job.needsOk &&
            (job.state === 'waiting' ||
              job.state === 'starting' ||
              (job.state === 'failed' && now - job.changedAt < WORKER_DOCK_FAILURE_MS)) &&
            !gone.has(rowId(job))
        )
      : NONE
    return listed.length > 0 ? listed : NONE
  }, [here, jobs, sessionId, now, gone])
}

function useCloudJobDockRows(
  jobs: readonly CloudJobView[],
  sessionId: string
): readonly WorkerDockRowView[] {
  const t = useTranslate()
  return useMemo(
    () =>
      jobs.map((job): WorkerDockRowView => {
        const failed = job.state === 'failed'
        return {
          kind: 'worker',
          id: rowId(job),
          dispatchId: rowId(job),
          source: sessionId,
          name: job.title,
          title: job.title,
          agent: job.agent,
          model: null,
          state: failed ? 'failed' : 'starting',
          changedAt: job.changedAt,
          startedAt: job.createdAt,
          reason: failed ? job.why : null,
          settlement: failed ? rowId(job) : null,
          resultId: null,
          stoppable: false,
          ownerActionsAvailable: true,
          cloud: job.provider,
          startWords: failed ? t('cloudMachines.failed', 'Did not start') : jobWords(job, '', t)
        }
      }),
    [jobs, sessionId, t]
  )
}

/** The chat's list with the work whose machine is not there yet, and what a press does there. */
export function useDockWithCloudJobs<Identity>({
  sessionId,
  target,
  listedByHost,
  rows,
  identities
}: {
  sessionId: string
  target: RuntimeClientTarget | undefined
  listedByHost: readonly { runsOn?: WorkerRunsOn }[] | undefined
  rows: ReadonlyMap<string, WorkerDockRowView>
  identities: readonly Identity[] | undefined
}) {
  const jobs = useChatCloudJobs(sessionId, target)
  // Its last step starts the worker, which the host may list before the job says so.
  const unlisted = useMemo(() => {
    const listedOn = new Set(listedByHost?.map((row) => row.runsOn?.environmentId).filter(Boolean))
    return jobs.filter((job) => !(job.step === 'agent' && listedOn.has(job.environmentId ?? '')))
  }, [jobs, listedByHost])
  const jobRows = useCloudJobDockRows(unlisted, sessionId)
  const allRows = useMemo(
    () =>
      jobRows.length === 0
        ? rows
        : new Map([...rows, ...jobRows.map((row) => [row.id, row] as const)]),
    [rows, jobRows]
  )
  const allIdentities = useMemo(
    () =>
      jobRows.length === 0
        ? identities
        : [...(identities ?? []), ...jobRows.map((row) => ({ ...row, hasModel: false }))],
    [identities, jobRows]
  )
  return {
    rows: allRows,
    identities: allIdentities,
    actions: (host: {
      open: (row: WorkerDockRowView, opener: HTMLElement) => void
      act: (row: WorkerDockRowView, action: 'stop' | 'clear') => void
      clearAll: () => void
    }) => ({
      onOpenWorker: (row: WorkerDockRowView, opener: HTMLElement) =>
        row.cloud ? openCloudSettings() : host.open(row, opener),
      onWorkerAction: (row: WorkerDockRowView, action: 'stop' | 'clear') =>
        row.cloud ? dismissCloudJobRows([row.id]) : host.act(row, action),
      onClearAll: () => {
        dismissCloudJobRows(jobRows.filter(workerDockClearable).map((row) => row.id))
        host.clearAll()
      }
    })
  }
}
