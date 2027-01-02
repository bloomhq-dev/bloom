// The busy workers in a bot's card: what each does, which agent and model, how long, and its tokens.
import { useState } from 'react'
import { ModelSourceIcon } from '@/components/agent/icons/ProviderLogo'
import { UltraFastSign } from '@/components/inference-providers/UltraFastUntilMark'
import { Button } from '@/components/ui/button'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { useNow } from '@/lib/window-activity/use-now'
import { agentModel } from '#shared/agent-status/presentation/agent-model-words'
import type { Bot } from '#shared/bot-types'
import { BUSY_WORKERS_SHOWN, quietSince, type BusyWorker } from '#shared/bots/work/busy-workers'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import { useWorkingLength } from '../../answer-card/WorkerCardStateLine'
import { agentAndModel, tokenWords } from './agent-and-model'
import { openBusyWorker } from './open-busy-worker'
import { tokensKey, useWorkersTokens } from './use-workers-tokens'

export function BusyWorkerList({
  bot,
  workers
}: {
  bot: Bot
  workers: readonly BusyWorker[]
}): React.JSX.Element {
  const t = useTranslate()
  const [all, setAll] = useState(false)
  // One more line takes the room of "1 more".
  const shown =
    all || workers.length <= BUSY_WORKERS_SHOWN + 1 ? workers.length : BUSY_WORKERS_SHOWN
  const listed = workers.slice(0, shown)
  const tokens = useWorkersTokens(listed)
  const unknown = listed.find(({ agent, model }) => agent && !agentModel(agent, model))
  return (
    <div data-busy-workers="" className="mt-2.5 flex flex-col border-t border-border pt-1.5">
      <div className="-mx-1.5 flex max-h-96 flex-col overflow-y-auto scrollbar-sleek">
        {listed.map((worker) => (
          <BusyWorkerLine
            key={worker.key}
            worker={worker}
            tokens={tokens.get(tokensKey(worker))}
            saysUnknown={worker === unknown}
            onOpen={() => openBusyWorker(bot, worker)}
          />
        ))}
      </div>
      {shown < workers.length ? (
        <Button
          type="button"
          variant="link"
          size="inlineText"
          className="mt-1 self-start"
          onClick={() => setAll(true)}
        >
          {t('bots.busy.more', '{{count}} more', { count: workers.length - shown })}
        </Button>
      ) : null}
    </div>
  )
}

function BusyWorkerLine({
  worker,
  tokens,
  saysUnknown,
  onOpen
}: {
  worker: BusyWorker
  tokens: number | undefined
  saysUnknown: boolean
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const now = useNow(30_000)
  const { since, heardAt, agent, isOwn } = worker
  const length = useWorkingLength(since)
  const quiet = useWorkingLength(quietSince(heardAt, now) ?? undefined)
  const title = worker.title || (isOwn ? t('bots.chats.home', 'Home Chat') : '')
  return (
    <button
      type="button"
      className="flex min-w-0 shrink-0 cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-left text-xs leading-4 text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={onOpen}
    >
      <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center">
        {agent ? <ModelSourceIcon agent={agent} model={worker.model} size={14} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span title={title} className="block truncate font-medium text-foreground">
          {title}
        </span>
        <span title={agent && getAgentLabel(agent)} className="flex min-w-0 items-center gap-0.5">
          <span className="min-w-0 truncate">{agentAndModel(worker, t, saysUnknown)}</span>
          <UltraFastSign model={worker.model} />
        </span>
        {quiet ? (
          <span data-busy-quiet="" className="block">
            {t('bots.busy.quietFor', 'quiet for {{length}}', { length: quiet })}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-right whitespace-nowrap tabular-nums">
        <span className="block text-foreground">
          {length || (since === undefined ? '' : formatUiShortTimeAgo(since, locale, now))}
        </span>
        {tokens === undefined ? null : (
          <span title={tokenWords(tokens, t)} className="block">
            {formatContextTokenCount(tokens)}
          </span>
        )}
      </span>
    </button>
  )
}
