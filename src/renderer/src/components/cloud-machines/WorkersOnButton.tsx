// "Workers run on", at the end of the place line above a chat's message box.
import { errorMessage } from '#shared/errors/error-message'
import { useState } from 'react'
import { Cloud } from 'lucide-react'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { isCloudProvider, type WorkersOn } from '#shared/cloud-machines/cloud-machines'
import { CloudConsent } from './CloudConsent'
import { CloudProviderLogo } from './CloudProviderLogo'
import { LimitsLeft } from './LimitsLeft'
import { askCloud, connectedProviders, useCloudMachines } from './use-cloud-machines'
import { useWorkersOn } from './use-workers-on'
import { useSaidWorkerComputer } from '@/components/native-chat/tools/tasks/dock/worker-dock-said-computer'
import { useWorkerPlaces, WorkersOnList } from './WorkersOnList'

export function WorkersOnButton({
  sessionId,
  repoId,
  project,
  className,
  textClassName,
  defaultOpen = false
}: {
  sessionId: string
  /** The project of this chat; a bot's chat has none of its own. */
  repoId?: string
  project?: string
  className?: string
  textClassName?: string
  defaultOpen?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(defaultOpen)
  const [watches, setWatches] = useState(false)
  const cloud = useCloudMachines(open || (watches && 'jobs'))
  const shown = connectedProviders(cloud).length > 0
  const { choice, choose } = useWorkersOn(shown ? { sessionId } : null, open)
  // Its workers can be there, or wait for the person's yes.
  const isThere = choice !== null && isCloudProvider(choice.on)
  if (watches !== isThere) {
    setWatches(isThere)
  }
  const [nextOnly, setNextOnly] = useState<boolean | null>(null)
  const [asking, setAsking] = useState<WorkersOn | null>(null)
  const [why, setWhy] = useState<string | null>(null)
  const saidBeside = useSaidWorkerComputer(sessionId)
  const places = useWorkerPlaces(cloud)
  if (!shown || !choice) {
    return null
  }
  const on = places.find((place) => place.on === choice.on) ?? places[0]
  const waiting = cloud.jobs.find(({ needsOk }) => needsOk)
  const provider = connectedProviders(cloud).find(
    ({ id }) => id === (waiting?.provider ?? asking ?? on.on)
  )
  const onlyNext = nextOnly ?? choice.nextOnly
  const pick = async (next: WorkersOn): Promise<void> => {
    setWhy(null)
    try {
      await choose(next, onlyNext)
      const agreed =
        !isCloudProvider(next) ||
        !repoId ||
        (
          await askCloud<{ agreed: object | null }>('cloudMachines.agreed', {
            provider: next,
            repoId
          })
        ).agreed !== null
      setAsking(agreed ? null : next)
    } catch (error) {
      setWhy(errorMessage(error))
    }
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setAsking(null)
        setNextOnly(null)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost-inset"
          size="xs"
          className={className}
          aria-label={t('cloudMachines.workersRunOn', 'Workers run on {{place}}', {
            place: on.name
          })}
        >
          {waiting ? (
            <AgentQuestionIcon className="size-3" aria-hidden />
          ) : isCloudProvider(on.on) ? (
            <CloudProviderLogo id={on.on} size="xs" />
          ) : (
            <Cloud className="size-3" aria-hidden />
          )}
          <span className={textClassName}>
            {waiting
              ? t('cloudMachines.needsOk', 'Workers wait for your OK')
              : // The running workers' chip beside it names that computer already.
                on.on === saidBeside
                ? t('cloudMachines.workersOnly', 'Workers')
                : on.on === 'here'
                  ? t('cloudMachines.workersHere', 'Workers here')
                  : t('cloudMachines.workersOnShort', 'Workers on {{place}}', { place: on.name })}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" tone="panel" className="w-80">
        {waiting && provider ? (
          <div className="p-3">
            <CloudConsent
              provider={provider}
              repoId={waiting.repoId}
              project={waiting.project}
              onAgreed={() => setOpen(false)}
            />
          </div>
        ) : asking && provider && repoId ? (
          <div className="p-3">
            <CloudConsent
              provider={provider}
              repoId={repoId}
              project={project ?? ''}
              onAgreed={() => setOpen(false)}
              onCancel={() => {
                void choose('here', false)
                setAsking(null)
              }}
            />
          </div>
        ) : (
          <>
            <WorkersOnList
              places={places}
              chosen={choice.on}
              onChoose={(next) => void pick(next)}
              onLeave={() => setOpen(false)}
            />
            {provider && <LimitsLeft />}
            <div className="flex gap-1 border-t border-border p-1.5">
              {[false, true].map((next) => (
                <Button
                  key={String(next)}
                  type="button"
                  size="xs"
                  variant={onlyNext === next ? 'secondary' : 'ghost'}
                  aria-pressed={onlyNext === next}
                  className="flex-1"
                  onClick={() => {
                    setNextOnly(next)
                    void choose(choice.on, next)
                  }}
                >
                  {next
                    ? t('cloudMachines.nextJob', 'Only the next job')
                    : t('cloudMachines.everyJob', 'Every job of this chat')}
                </Button>
              ))}
            </div>
            {why && (
              <p role="alert" className="px-3 pb-2 text-xs text-destructive">
                {why}
              </p>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
