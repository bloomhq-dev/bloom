// Where the workers of one bot run, among its other answers about work.
import { useState } from 'react'
import { ChevronDown, Cloud } from 'lucide-react'
import { SettingsInsetRow } from '@/components/bots/settings-view/BotSettingsRows'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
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
              {place.name}
              <ChevronDown className="size-3 opacity-60" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <WorkersOnList
              places={places}
              chosen={choice.on}
              onChoose={(on) => {
                setWhy(null)
                choose(on, false)
                  .then(() => setOpen(false))
                  .catch((error: unknown) =>
                    setWhy(error instanceof Error ? error.message : String(error))
                  )
              }}
            />
          </PopoverContent>
        </Popover>
      }
    />
  )
}
