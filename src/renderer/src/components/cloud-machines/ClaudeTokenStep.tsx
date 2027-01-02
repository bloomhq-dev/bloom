// One of Claude's three steps: what it is, its command to copy, and Run.
import { Check, Copy, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { useTranslate } from '@/i18n/use-translate'
import {
  CLAUDE_TOKEN_COMMANDS,
  type ClaudeTokenStep as Step
} from '#shared/cloud-machines/private-terminal'
import {
  canRunPrivately,
  runPrivately,
  usePrivateTerminal
} from './private-terminal/private-terminal'

export function ClaudeTokenStep({
  place,
  step,
  number,
  children
}: {
  /** The card or page this stands in. */
  place: string
  step: Step
  number: number
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const command = CLAUDE_TOKEN_COMMANDS[step]
  const copy = useClipboardTextCopyFeedback(command, {})
  const copyWhere = t(
    'cloudMachines.token.copyWhere',
    'Copy, for a terminal outside Bloom. Agents can read the ones in Bloom.'
  )
  const terminal = usePrivateTerminal()
  const isBusy = terminal.place !== null && terminal.phase === 'running'
  const ran = terminal.done.includes(step)
  // The last tick is InstaBox's: then this whole part makes way for it.
  const isSeen = ran && step !== 'keep'
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span
        className={
          isSeen
            ? 'grid size-5.5 shrink-0 place-items-center rounded-full bg-status-success text-background'
            : 'grid size-5.5 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold'
        }
      >
        {isSeen ? (
          <Check
            className="size-3.5"
            strokeWidth={3}
            aria-label={t('cloudMachines.token.stepDone', 'Done')}
          />
        ) : ran ? (
          <LoadingSpinner />
        ) : (
          number
        )}
      </span>
      <div className="min-w-0 flex-1 basis-24">
        <p className="text-sm">{children}</p>
        <p className="flex items-center gap-1">
          <code className="min-w-0 font-mono text-xs wrap-anywhere text-muted-foreground select-text">
            {command}
          </code>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={
                  copy.status === 'copied'
                    ? t('components.native-chat.copyMessage.copied', 'Copied')
                    : t('cloudMachines.token.copyCommand', 'Copy {{command}}', { command })
                }
                aria-description={copyWhere}
                onClick={() => void copy.copyText()}
              >
                {copy.status === 'copied' ? <Check /> : <Copy />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{copyWhere}</TooltipContent>
          </Tooltip>
        </p>
      </div>
      {canRunPrivately() ? (
        <Button
          type="button"
          variant={isSeen ? 'ghost-muted' : 'outline'}
          size="sm"
          className="ml-auto"
          disabled={isBusy}
          aria-label={t('cloudMachines.token.runCommand', 'Run {{command}}', { command })}
          // A press that a script made up starts nothing.
          onClick={(event) => event.nativeEvent.isTrusted && runPrivately(place, step)}
        >
          {isSeen ? null : <Play className="size-3 fill-current" />}
          {isBusy && terminal.step === step
            ? t('cloudMachines.token.running', 'Running')
            : ran
              ? t('cloudMachines.token.again', 'Again')
              : t('cloudMachines.token.run', 'Run')}
        </Button>
      ) : null}
    </li>
  )
}
