// Where the workers of one bot run, among its other answers about work.
import { errorMessage } from '#shared/errors/error-message'
import { useState } from 'react'
import { ChevronDown, Cloud } from 'lucide-react'
import { SettingsInsetRow } from '@/components/bots/settings-view/BotSettingsRows'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { isCloudProvider } from '#shared/cloud-machines/cloud-machines'
import { CloudProviderLogo } from './CloudProviderLogo'
import { connectedProviders, useCloudMachines } from './use-cloud-machines'
import { useWorkersOn } from './use-workers-on'
import { useWorkerPlaces, WorkersOnList } from './WorkersOnList'

export function BotWorkersOnRow({ botId }: { botId: string }): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const cloud = useCloudMachines(open)
  const shown = connectedProviders(cloud).length > 0
  const { choice, choose } = useWorkersOn(shown ? { botId } : null, open)
  const places = useWorkerPlaces(cloud)
  if (!shown || !choice) {
    return null
  }
  const place = places.find(({ on }) => on === choice.on) ?? places[0]
  return (
    <SettingsInsetRow
      icon={<Cloud />}
      title={t('cloudMachines.workersTitle', 'Workers run on')}
      detail={why ?? undefined}
      wrapDetail
      end={
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="xs">
              {isCloudProvider(place.on) ? <CloudProviderLogo id={place.on} size="xs" /> : null}
              {place.name}
              <ChevronDown className="size-3 opacity-60" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" tone="panel" className="w-80">
            <WorkersOnList
              places={places}
              chosen={choice.on}
              onLeave={() => setOpen(false)}
              onChoose={(on) => {
                setWhy(null)
                choose(on, false)
                  .then(() => setOpen(false))
                  .catch((error: unknown) => setWhy(errorMessage(error)))
              }}
            />
          </PopoverContent>
        </Popover>
      }
    />
  )
}
