// The places where workers can run, each with what it means in words.
import { Check, Laptop, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { CloudProviderView, CloudView, WorkersOn } from '#shared/cloud-machines/cloud-machines'
import { isCloudProvider } from '#shared/cloud-machines/cloud-machines'
import {
  isEphemeralVmRuntimeEnvironment,
  isWslHostRuntimeEnvironment
} from '#shared/remote-runtime/host-catalog/runtime-environments'
import { CloudProviderLogo } from './CloudProviderLogo'
import { connectedProviders } from './use-cloud-machines'

export type WorkerPlaceChoice = { on: WorkersOn; name: string; words: string }

/** How many can work side by side: what the person set, and what the plan lets through. */
export const sideBySide = ({ limits, account }: CloudProviderView): number =>
  Math.min(limits.maxMachines, account?.planMachines ?? limits.maxMachines)

const cloudWords = (provider: CloudProviderView, t: Translate): string => {
  const count = sideBySide(provider)
  return provider.trouble
    ? t('cloudMachines.placeTrouble', 'Cannot be reached now')
    : t(
        'cloudMachines.placeCloud',
        'Each on a machine of its own, {{count}} side by side. About a minute to start, 3 the first time in a project.',
        {
          count,
          defaultValue_one:
            'On a machine of its own, one after another: your plan allows 1. About a minute to start, 3 the first time in a project.'
        }
      )
}

export function useWorkerPlaces(cloud: CloudView): WorkerPlaceChoice[] {
  const t = useTranslate()
  const environments = useAppStoreKey('runtimeEnvironments')
  return [
    {
      on: 'here',
      name: t('cloudMachines.placeHere', 'This computer'),
      words: t('cloudMachines.placeHereWords', 'Starts at once, and shares it with your other work')
    },
    ...environments
      .filter(
        (each) => !isEphemeralVmRuntimeEnvironment(each) && !isWslHostRuntimeEnvironment(each)
      )
      .map(({ id, name }): WorkerPlaceChoice => ({
        on: `server:${id}`,
        name,
        words: t('cloudMachines.placeServer', 'Your own server')
      })),
    ...connectedProviders(cloud).map((provider): WorkerPlaceChoice => ({
      on: provider.id,
      name: provider.name,
      words: cloudWords(provider, t)
    }))
  ]
}

export function WorkersOnList({
  places,
  chosen,
  onChoose
}: {
  places: readonly WorkerPlaceChoice[]
  chosen: WorkersOn | null
  onChoose: (on: WorkersOn) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-col p-1" role="group" onKeyDown={moveFocus}>
      {places.map(({ on, name, words }) => {
        const Icon = on === 'here' ? Laptop : Server
        return (
          <Button
            key={on}
            type="button"
            variant={on === chosen ? 'secondary' : 'ghost'}
            size="choice-row"
            aria-pressed={on === chosen}
            className="items-start"
            onClick={() => onChoose(on)}
          >
            <span className="flex h-[18px] shrink-0 items-center">
              {isCloudProvider(on) ? (
                <CloudProviderLogo id={on} size="xs" />
              ) : (
                <Icon className="size-3.5 text-muted-foreground" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] leading-[18px] font-medium">{name}</span>
              <span className="block text-xs text-muted-foreground">{words}</span>
            </span>
            <span className="flex h-[18px] w-3.5 shrink-0 items-center">
              {on === chosen ? <Check className="size-3.5 text-muted-foreground" /> : null}
            </span>
          </Button>
        )
      })}
    </div>
  )
}

function moveFocus(event: React.KeyboardEvent<HTMLElement>): void {
  const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (!by) {
    return
  }
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
  const { activeElement } = document
  const at = activeElement instanceof HTMLButtonElement ? rows.indexOf(activeElement) : -1
  event.preventDefault()
  rows[(at + by + rows.length) % rows.length]?.focus()
}
