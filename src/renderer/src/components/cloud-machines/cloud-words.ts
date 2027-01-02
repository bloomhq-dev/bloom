// What a job or a machine in the cloud does now, in words for a person.
import type { Translate } from '@/i18n/use-translate'
import type { AgentDotState } from '@/components/agent/status/AgentStateDot'
import type {
  CloudJobStep,
  CloudJobView,
  CloudMachineView,
  CloudProviderView
} from '#shared/cloud-machines/cloud-machines'

const stepWords = (step: CloudJobStep | null, t: Translate): string => {
  switch (step) {
    case 'prepare':
      return t('cloudMachines.step.prepare', 'Getting the project ready, once: about 3 minutes')
    case 'connect':
      return t('cloudMachines.step.connect', 'Connecting')
    case 'project':
      return t('cloudMachines.step.project', 'Bringing the project')
    case 'agent':
      return t('cloudMachines.step.agent', 'Starting the agent')
    case 'machine':
    case null:
      return t('cloudMachines.step.machine', 'Starting the machine')
  }
}

const homeWords = ({ home, branch }: CloudJobView, t: Translate): string | null =>
  home === null
    ? null
    : home.commits === 0
      ? t('cloudMachines.nothingNew', 'nothing new on it')
      : t('cloudMachines.home', 'work is home as {{branch}}', { branch })

/** The line under the name. `since` is the time of the last change, as the list shows it. */
export function jobWords(job: CloudJobView, since: string, t: Translate): string {
  const machine =
    job.machine === 'asleep'
      ? t('cloudMachines.asleepSince', 'asleep since {{since}}', { since })
      : null
  const line = (...parts: (string | null)[]): string => parts.filter(Boolean).join(', ')
  switch (job.state) {
    case 'waiting':
      return job.why ?? t('cloudMachines.waiting', 'Waits for a free place')
    case 'starting':
      return stepWords(job.step, t)
    case 'working':
      return machine ?? t('cloudMachines.workingSince', 'Works since {{since}}', { since })
    case 'asks':
      return t('cloudMachines.asks', 'Asks you something')
    case 'done':
      return line(
        t('cloudMachines.done', 'Done'),
        job.home ? homeWords(job, t) : (job.why ?? t('cloudMachines.notHome', 'work still there')),
        machine
      )
    case 'failed':
      return job.why ?? t('cloudMachines.failed', 'Did not start')
    case 'stopped':
      return line(t('cloudMachines.stopped', 'Stopped'), homeWords(job, t), machine)
  }
}

/** The sign of the style guide for it; none for what waits or rests. */
export function jobSign({ state }: CloudJobView): AgentDotState | null {
  switch (state) {
    case 'starting':
    case 'working':
      return 'working'
    case 'asks':
      return 'permission'
    case 'done':
      return 'done'
    case 'failed':
      return 'failed'
    case 'waiting':
    case 'stopped':
      return null
  }
}

export function machineWords(machine: CloudMachineView, since: string, t: Translate): string {
  switch (machine.state) {
    case 'starting':
      return t('cloudMachines.step.machine', 'Starting the machine')
    case 'running':
      return since
        ? t('cloudMachines.awakeSince', 'Awake since {{since}}', { since })
        : t('cloudMachines.awake', 'Awake')
    case 'asleep':
      return since
        ? t('cloudMachines.sleepsSince', 'Asleep since {{since}}', { since })
        : t('cloudMachines.asleep', 'Asleep')
    case 'failed':
      return t('cloudMachines.broken', 'Did not start')
  }
}

export function money(
  amount: number,
  currency: CloudProviderView['currency'],
  locale: string,
  digits = 2
): string {
  return amount.toLocaleString(locale, {
    style: 'currency',
    currency: currency ?? 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

/** How many can work side by side: what the person set, and what the plan lets through. */
export const sideBySide = ({ limits, account }: CloudProviderView): number =>
  Math.min(limits.maxMachines, account?.planMachines ?? limits.maxMachines)

/** The one line of a provider in a list of places. Only InstaBox's speed was measured. */
export function cloudPlaceWords(provider: CloudProviderView, t: Translate): string {
  if (provider.trouble) {
    return t('cloudMachines.placeTrouble', 'Cannot be reached now')
  }
  const count = sideBySide(provider)
  return provider.id === 'instabox'
    ? t('cloudMachines.placeAtATimeReady', '{{count}} at a time, ready in about a minute', {
        count
      })
    : t('cloudMachines.placeAtATime', '{{count}} at a time', { count })
}

/** The rest of it, for a tooltip and a screen reader. */
export const cloudFirstTimeWords = (t: Translate): string =>
  t('cloudMachines.placeFirstTime', 'The first time in a project takes about 3 minutes.')

/** The plan in a few words, beside the name: "Free plan, 1 machine at a time". */
export function planShort({ account }: CloudProviderView, t: Translate): string {
  const count = account?.planMachines ?? null
  return [
    account?.plan === 'free'
      ? t('cloudMachines.planFree', 'Free plan')
      : account?.plan === 'paid'
        ? t('cloudMachines.planPaid', 'Paid plan')
        : null,
    count === null
      ? null
      : t('cloudMachines.planAtATime', '{{count}} machines at a time', {
          count,
          defaultValue_one: '1 machine at a time'
        })
  ]
    .filter(Boolean)
    .join(', ')
}
