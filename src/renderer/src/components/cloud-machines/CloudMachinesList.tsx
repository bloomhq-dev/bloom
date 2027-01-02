// What runs in the cloud and what it costs, as one list: jobs, workspaces, and machines left over.
import { errorMessage } from '#shared/errors/error-message'
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type {
  CloudJobState,
  CloudJobView,
  CloudMachineView,
  CloudProviderId,
  CloudProviderView
} from '#shared/cloud-machines/cloud-machines'
import { toRuntimeExecutionHostId } from '#shared/execution-host/execution-host'
import { RESOURCE_LIST_CLS } from '../status-bar/resources/popover/resource-usage-metrics'
import { CloudProviderLogo } from './CloudProviderLogo'
import { jobSign, jobWords, machineWords, money } from './cloud-words'
import { askCloud, connectedProviders, useCloudMachines } from './use-cloud-machines'

const ORDER: CloudJobState[] = [
  'asks',
  'failed',
  'working',
  'starting',
  'waiting',
  'done',
  'stopped'
]

type Act = {
  busy: string | null
  failed: { id: string; why: string } | null
  run: (id: string, work: () => Promise<unknown>) => void
}

/** One press at a time per row, and why it did not work stays in that row. */
function useActs(): Act {
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<Act['failed']>(null)
  return {
    busy,
    failed,
    run: (id, work) => {
      setBusy(id)
      setFailed(null)
      work()
        .catch((error: unknown) => setFailed({ id, why: errorMessage(error) }))
        .finally(() => setBusy(null))
    }
  }
}

export function CloudMachinesList({
  active,
  onLeave
}: {
  /** Nothing is read while false. */
  active: boolean
  /** Settings or a dialog open; this closes. */
  onLeave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const cloud = useCloudMachines(active)
  const acts = useActs()
  const jobs = cloud.jobs
    .filter(({ state, machine }) => machine !== 'gone' && !(machine === 'none' && isOver(state)))
    .toSorted((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
  const inJobs = new Set(jobs.map(({ machineId }) => machineId))
  const others = cloud.machines.filter(({ id }) => !inJobs.has(id))
  const workspaces = others.filter(({ title }) => title)
  const leftOver = others.filter(({ title }) => !title)
  const providers = new Map(cloud.providers.map((provider) => [provider.id, provider]))
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Summary jobs={jobs} providers={connectedProviders(cloud)} acts={acts} />
      {connectedProviders(cloud).map(({ id, name, trouble }) =>
        trouble ? (
          <p key={id} role="alert" className="shrink-0 px-3.5 pb-1.5 text-xs text-destructive">
            {trouble.kind === 'key'
              ? t(
                  'cloudMachines.keyRefused',
                  '{{name}} no longer takes the key. Machines stay as they are.',
                  { name }
                )
              : `${name}: ${trouble.text}`}{' '}
            <button
              type="button"
              className="text-foreground underline underline-offset-2"
              onClick={() => {
                onLeave()
                appStoreActions.openSettingsPage()
                appStoreActions.openSettingsTarget({ pane: 'cloud-machines', repoId: null })
              }}
            >
              {t('cloudMachines.openSettings', 'Settings')}
            </button>
          </p>
        ) : null
      )}
      <div data-resource-list="" className={`${RESOURCE_LIST_CLS} min-h-0 flex-1 pb-1.5`}>
        {jobs.length + others.length === 0 && (
          <p className="px-2.5 py-3 text-xs text-muted-foreground">
            {t(
              'cloudMachines.none',
              'Nothing runs in the cloud. Choose it above the message box of a chat, or ask a bot: “do this in a sandbox”.'
            )}
          </p>
        )}
        {jobs.map((job) => (
          <JobRow
            key={job.id}
            job={job}
            provider={providers.get(job.provider)}
            manyProviders={connectedProviders(cloud).length > 1}
            acts={acts}
          />
        ))}
        {workspaces.map((machine) => (
          <MachineRow
            key={machine.id}
            machine={machine}
            onDelete={deleteOf(machine, onLeave)}
            provider={providers.get(machine.provider)}
            acts={acts}
          />
        ))}
        {leftOver.length > 0 && (
          <h3 className="px-2.5 pt-3 pb-0.5 text-xs font-semibold text-muted-foreground">
            {t('cloudMachines.leftOver', 'Left over, no work in Bloom belongs to it')}
          </h3>
        )}
        {leftOver.map((machine) => (
          <MachineRow
            key={machine.id}
            machine={machine}
            provider={providers.get(machine.provider)}
            acts={acts}
          />
        ))}
      </div>
    </div>
  )
}

const isOver = (state: CloudJobState): boolean => state === 'done' || state === 'stopped'

function Summary({
  jobs,
  providers,
  acts
}: {
  jobs: readonly CloudJobView[]
  providers: readonly CloudProviderView[]
  acts: Act
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const count = (...states: CloudJobState[]): number =>
    jobs.filter(({ state }) => states.includes(state)).length
  const counts = [
    { many: count('asks'), words: t('cloudMachines.count.ask', 'ask you') },
    { many: count('working'), words: t('cloudMachines.count.working', 'working') },
    { many: count('starting'), words: t('cloudMachines.count.starting', 'starting') },
    { many: count('waiting'), words: t('cloudMachines.count.waiting', 'waiting') },
    { many: count('done'), words: t('cloudMachines.count.done', 'done') }
  ].filter(({ many }) => many > 0)
  const costs = providers.flatMap(({ name, spent, currency, limits }) =>
    spent === null
      ? []
      : [
          {
            name,
            words:
              limits.maxPerMonth === null
                ? money(spent, currency, locale)
                : t('cloudMachines.ofLimit', '{{spent}} of {{limit}} this month', {
                    spent: money(spent, currency, locale),
                    limit: money(limits.maxPerMonth, currency, locale, 0)
                  })
          }
        ]
  )
  const running = count('asks', 'working', 'starting', 'waiting')
  return (
    <div className="flex shrink-0 items-center gap-3 px-3.5 pt-2.5 pb-1.5">
      <div className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
        <p className="truncate text-foreground">
          {counts.map(({ many, words }) => `${many} ${words}`).join(' · ') ||
            t('cloudMachines.nothingWorks', 'Nothing works now')}
        </p>
        {costs.map(({ name, words }) => (
          <p key={name} className="truncate">
            {costs.length > 1 ? `${name}: ${words}` : words}
          </p>
        ))}
      </div>
      {running > 0 && (
        <Confirm
          label={t('cloudMachines.stopAll', 'Stop all')}
          title={t('cloudMachines.stopAllTitle', 'Stop all {{count}}?', {
            count: running,
            defaultValue_one: 'Stop this one?'
          })}
          text={t(
            'cloudMachines.stopAllText',
            'The agents stop and nothing new starts. The machines go to sleep and keep their work; nothing is deleted.'
          )}
          confirm={t('cloudMachines.stopAll', 'Stop all')}
          disabled={acts.busy !== null}
          onConfirm={() => acts.run('all', () => stopAll())}
        />
      )}
      {acts.failed?.id === 'all' && (
        <p role="alert" className="text-xs text-destructive">
          {acts.failed.why}
        </p>
      )}
    </div>
  )
}

async function stopAll(): Promise<void> {
  const { failed } = await askCloud<{ failed: string[] }>('cloudMachines.stopAll')
  if (failed.length > 0) {
    throw new Error(failed.join(', '))
  }
}

function JobRow({
  job,
  provider,
  manyProviders,
  acts
}: {
  job: CloudJobView
  provider: CloudProviderView | undefined
  manyProviders: boolean
  acts: Act
}): React.JSX.Element {
  const t = useTranslate()
  const since = useFinishedWorkerTime(job.changedAt)
  const params = { jobId: job.id }
  const working = job.state === 'working' || job.state === 'asks'
  return (
    <Row
      id={job.id}
      provider={job.provider}
      sign={<Sign job={job} />}
      title={job.title}
      place={[job.project, manyProviders ? provider?.name : null].filter(Boolean).join(', ')}
      words={jobWords(job, since, t)}
      warns={job.state === 'failed'}
      spent={job.spent}
      currency={provider?.currency ?? null}
      acts={acts}
      sleeps={
        job.machine === 'awake' && job.state !== 'starting'
          ? true
          : job.machine === 'asleep'
            ? false
            : null
      }
      onSleep={() => askCloud('cloudMachines.sleep', params)}
      onWake={() => askCloud('cloudMachines.wake', params)}
      working={working}
      remove={{
        text: working
          ? t(
              'cloudMachines.deleteWorking',
              'Its agent still works and stops. What it has so far comes home first; if Bloom cannot check that, the machine stays.'
            )
          : t(
              'cloudMachines.deleteText',
              'Unsaved work comes home first. If Bloom cannot check that, the machine stays.'
            ),
        run: () => askCloud('cloudMachines.remove', params)
      }}
    />
  )
}

function Sign({ job }: { job: CloudJobView }): React.JSX.Element | null {
  const sign = jobSign(job)
  return sign && <AgentStateDot state={sign} size="md" />
}

/** A workspace asks and goes as everywhere in Bloom; the machine goes with it. */
function deleteOf({ environmentId }: CloudMachineView, onLeave: () => void): (() => void) | null {
  const hostId = environmentId && toRuntimeExecutionHostId(environmentId)
  const workspace =
    hostId &&
    Object.values(selectWorktreesByRepo(useAppStore.getState()))
      .flat()
      .find((worktree) => worktree.hostId === hostId)
  if (!workspace) {
    return null
  }
  return () => {
    onLeave()
    void import('@/components/sidebar/workspace-actions/deletion/delete-worktree-flow').then(
      ({ runWorktreeDelete }) => runWorktreeDelete(workspace.id, { expectedHostId: hostId })
    )
  }
}

function MachineRow({
  machine,
  onDelete = null,
  provider,
  acts
}: {
  machine: CloudMachineView
  onDelete?: (() => void) | null
  provider: CloudProviderView | undefined
  acts: Act
}): React.JSX.Element {
  const t = useTranslate()
  const since = useFinishedWorkerTime(machine.since ?? undefined)
  const params = { provider: machine.provider, machineId: machine.id }
  return (
    <Row
      id={machine.id}
      provider={machine.provider}
      sign={null}
      title={machine.title || machine.name}
      place={provider?.name ?? ''}
      words={machineWords(machine, since, t)}
      warns={machine.state === 'failed'}
      spent={machine.spent}
      currency={provider?.currency ?? null}
      acts={acts}
      sleeps={machine.state === 'running' ? true : null}
      onSleep={() => askCloud('cloudMachines.sleepMachine', params)}
      working={false}
      remove={
        machine.title
          ? onDelete
          : {
              text: t(
                'cloudMachines.deleteLeftOver',
                'Bloom cannot check what is on it. Work that is only there is lost.'
              ),
              run: () => askCloud('cloudMachines.removeMachine', params)
            }
      }
    />
  )
}

function Row({
  id,
  provider,
  sign,
  title,
  place,
  words,
  warns,
  spent,
  currency,
  acts,
  sleeps,
  onSleep,
  onWake,
  working,
  remove
}: {
  id: string
  provider: CloudProviderId
  sign: React.ReactNode
  title: string
  place: string
  words: string
  warns: boolean
  spent: number | null
  currency: CloudProviderView['currency']
  acts: Act
  /** True: it can go to sleep; false: it can wake; null: neither. */
  sleeps: boolean | null
  onSleep: () => Promise<unknown>
  onWake?: () => Promise<unknown>
  working: boolean
  /** Asks here, or opens a dialog that asks; null where the workspace cannot be found. */
  remove: { text: string; run: () => Promise<unknown> } | (() => void) | null
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const why = acts.failed?.id === id ? acts.failed.why : null
  const busy = acts.busy === id
  return (
    <div
      data-cloud-row={id}
      className="flex min-h-11 items-center gap-2.5 rounded-md px-2.5 py-1.5"
      aria-busy={busy}
    >
      <CloudProviderLogo id={provider} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[13px] font-medium">
          <span className="truncate">{title}</span>
          {sign}
        </p>
        <p
          className={`line-clamp-2 text-xs tabular-nums ${why || warns ? 'text-destructive' : 'text-muted-foreground'}`}
          role={why ? 'alert' : undefined}
        >
          {why ??
            [warns ? null : place, words, spent === null ? null : money(spent, currency, locale)]
              .filter(Boolean)
              .join(' · ')}
        </p>
      </div>
      {sleeps === true && !working ? (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => acts.run(id, onSleep)}>
          {t('cloudMachines.sleep', 'Sleep')}
        </Button>
      ) : sleeps === false && onWake ? (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => acts.run(id, onWake)}>
          {t('cloudMachines.wake', 'Wake')}
        </Button>
      ) : null}
      {typeof remove === 'function' ? (
        <Button
          variant="ghost-muted-destructive"
          size="icon-xs"
          aria-label={t('cloudMachines.deleteNamed', 'Delete {{title}}', { title })}
          disabled={busy}
          onClick={remove}
        >
          <Trash2 className="size-3.5" />
        </Button>
      ) : remove ? (
        <Confirm
          label={t('cloudMachines.deleteNamed', 'Delete {{title}}', { title })}
          icon
          title={t('cloudMachines.deleteTitle', 'Delete this machine?')}
          text={remove.text}
          confirm={t('cloudMachines.delete', 'Delete')}
          disabled={busy}
          onConfirm={() => acts.run(id, remove.run)}
        />
      ) : null}
    </div>
  )
}

/** Asks beside the button itself. */
function Confirm({
  label,
  icon = false,
  title,
  text,
  confirm,
  disabled,
  onConfirm
}: {
  label: string
  icon?: boolean
  title: string
  text: string
  confirm: string
  disabled: boolean
  onConfirm: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {icon ? (
          <Button
            variant="ghost-muted-destructive"
            size="icon-xs"
            aria-label={label}
            disabled={disabled}
          >
            <Trash2 className="size-3.5" />
          </Button>
        ) : (
          <Button variant="outline" size="xs" disabled={disabled}>
            {label}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" tone="panel" className="w-72">
        <div className="flex flex-col gap-3 p-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">{title}</p>
            <p className="text-xs text-muted-foreground">{text}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" autoFocus onClick={() => setOpen(false)}>
              {t('cloudMachines.cancel', 'Cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setOpen(false)
                onConfirm()
              }}
            >
              {confirm}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
