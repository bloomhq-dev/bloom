// The places where workers can run, each with what it means in words.
import { useState } from 'react'
import { Check, ChevronRight, Cloud, Laptop, Plus, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { isMacUserAgent } from '@/app-shell/platform/user-agent-platform'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { CloudView, WorkersOn } from '#shared/cloud-machines/cloud-machines'
import { isCloudProvider } from '#shared/cloud-machines/cloud-machines'
import {
  isEphemeralVmRuntimeEnvironment,
  isWslHostRuntimeEnvironment
} from '#shared/remote-runtime/host-catalog/runtime-environments'
import { CloudProviderLogo } from './CloudProviderLogo'
import { CloudSideList, type SideListOpenedBy } from './CloudSideList'
import { cloudFirstTimeWords, cloudPlaceWords } from './cloud-words'
import { openCloudSettings } from './open-cloud-settings'
import { PLACE_GROUP_HEADING } from './place-group-heading'
import { connectedProviders } from './use-cloud-machines'

export type WorkerPlaceChoice = {
  on: WorkersOn
  name: string
  words: string
  /** What does not fit in the one line: a tooltip, and read aloud. */
  more?: string
}

export function useWorkerPlaces(cloud: CloudView): WorkerPlaceChoice[] {
  const t = useTranslate()
  const environments = useAppStoreKey('runtimeEnvironments')
  return [
    {
      on: 'here',
      name: isMacUserAgent()
        ? t('cloudMachines.placeHereMac', 'This Mac')
        : t('cloudMachines.placeHere', 'This computer'),
      words: t('cloudMachines.placeStartsAtOnce', 'Starts at once')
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
      words: cloudPlaceWords(provider, t),
      more: `${cloudFirstTimeWords(t)} ${t('cloudMachines.placeOthersWait', 'The jobs that do not fit wait their turn.')}`
    }))
  ]
}

export function WorkersOnList({
  places,
  chosen,
  onChoose,
  onLeave
}: {
  places: readonly WorkerPlaceChoice[]
  chosen: WorkersOn | null
  onChoose: (on: WorkersOn) => void
  /** Settings opens; the list closes. */
  onLeave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [openedBy, setOpenedBy] = useState<SideListOpenedBy>(null)
  const clouds = places.filter(({ on }) => isCloudProvider(on))
  const hasSideList = clouds.length > 1
  const groups = [
    {
      name: t('cloudMachines.groupComputers', 'Your computers'),
      rows: places.filter(({ on }) => !isCloudProvider(on))
    },
    {
      name: t('cloudMachines.groupCloud', 'Cloud machines'),
      rows: hasSideList ? [] : clouds
    }
  ].filter(({ rows }) => rows.length > 0)
  const chosenCloud = clouds.find(({ on }) => on === chosen)
  const drawPlace = (place: WorkerPlaceChoice): React.JSX.Element => (
    <PlaceRow
      key={place.on}
      place={place}
      isChosen={place.on === chosen}
      onChoose={() => {
        setOpenedBy(null)
        onChoose(place.on)
      }}
    />
  )
  return (
    <div
      className="max-h-[min(26rem,calc(var(--radix-popover-content-available-height)-5rem))] overflow-y-auto p-1 scrollbar-sleek"
      role="group"
      aria-label={t('cloudMachines.workersTitle', 'Workers run on')}
      onKeyDown={(event) => {
        if (openedBy && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          event.preventDefault()
          setOpenedBy(event.key === 'ArrowRight' ? 'keyboard' : null)
        } else {
          moveFocus(event)
        }
      }}
    >
      {groups.map(({ name, rows }) => (
        <div key={name} role="group" aria-label={name}>
          <p className={PLACE_GROUP_HEADING} aria-hidden>
            {name}
          </p>
          {rows.map(drawPlace)}
        </div>
      ))}
      {hasSideList ? (
        <div className="pt-1">
          <CloudSideList
            openedBy={openedBy}
            onOpenedBy={setOpenedBy}
            role="group"
            tone="panel"
            className="w-76"
            row={
              <Button
                type="button"
                variant={chosenCloud || openedBy ? 'secondary' : 'ghost'}
                size="choice-row"
                aria-haspopup="dialog"
                aria-expanded={openedBy !== null}
                ref={chosenCloud ? showRow : undefined}
                // A press of Enter or Space counts as a click without a pointer.
                onClick={(event) => setOpenedBy(event.detail === 0 ? 'keyboard' : 'pointer')}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight') {
                    event.preventDefault()
                    event.stopPropagation()
                    setOpenedBy('keyboard')
                  }
                }}
              >
                <span className={ICON_BOX}>
                  <Cloud className="size-4 text-muted-foreground" />
                </span>
                <PlaceWords
                  name={t('cloudMachines.groupCloud', 'Cloud machines')}
                  words={chosenCloud?.name}
                />
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              </Button>
            }
          >
            {clouds.map(drawPlace)}
            <Button
              type="button"
              variant="ghost"
              size="choice-row"
              className="min-h-9 text-[13px] text-muted-foreground"
              onClick={() => {
                onLeave()
                openCloudSettings()
              }}
            >
              <span className={ICON_BOX}>
                <Plus className="size-4" />
              </span>
              {t('cloudMachines.addAnother', 'Add another')}
            </Button>
          </CloudSideList>
        </div>
      ) : null}
    </div>
  )
}

// In a long list the chosen place can stand below the fold.
const showRow = (row: HTMLElement | null): void => row?.scrollIntoView({ block: 'nearest' })

const ICON_BOX = 'flex size-5 shrink-0 items-center justify-center'

function PlaceWords({ name, words }: { name: string; words?: string }): React.JSX.Element {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[13px] leading-[18px] font-medium">{name}</span>
      {words ? <span className="block truncate text-xs text-muted-foreground">{words}</span> : null}
    </span>
  )
}

function PlaceRow({
  place: { on, name, words, more },
  isChosen,
  onChoose
}: {
  place: WorkerPlaceChoice
  isChosen: boolean
  onChoose: () => void
}): React.JSX.Element {
  const Icon = on === 'here' ? Laptop : Server
  const row = (
    <Button
      type="button"
      variant={isChosen ? 'secondary' : 'ghost'}
      size="choice-row"
      aria-pressed={isChosen}
      aria-description={more}
      ref={isChosen ? showRow : undefined}
      onClick={onChoose}
    >
      <span className={ICON_BOX}>
        {isCloudProvider(on) ? (
          <CloudProviderLogo id={on} size="sm" />
        ) : (
          <Icon className="size-4 text-muted-foreground" />
        )}
      </span>
      <PlaceWords name={name} words={words} />
      {isChosen ? <Check className="size-3.5 shrink-0 text-muted-foreground" /> : null}
    </Button>
  )
  return more ? (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right" className="max-w-64">
        {more}
      </TooltipContent>
    </Tooltip>
  ) : (
    row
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
