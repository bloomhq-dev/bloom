// Which agent and model work on an item, with the tokens so far: each pair once, never a list of workers.
import { useMemo } from 'react'
import { ModelSourceIcon } from '@/components/agent/icons/ProviderLogo'
import { UltraFastSign } from '@/components/inference-providers/UltraFastUntilMark'
import { useTranslate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { agentModel } from '#shared/agent-status/presentation/agent-model-words'
import type { Bot } from '#shared/bot-types'
import { byAgentAndModel, sumOfAll } from '#shared/bots/work/busy-workers'
import { parseExecutionHostId } from '#shared/execution-host/execution-host'
import { agentAndModel, tokenWords } from '../../work/busy/agent-and-model'
import { tokensKey, useWorkersTokens } from '../../work/busy/use-workers-tokens'
import type { ItemWorker } from './item-card-workers'

export function BotItemAgents({
  bot,
  workers,
  statuses,
  busy
}: {
  bot: Bot
  workers: readonly ItemWorker[]
  statuses: readonly (AgentStatusEntry | undefined)[]
  /** Places in `workers`. */
  busy: readonly number[]
}): React.JSX.Element | null {
  const t = useTranslate()
  const atWork = useMemo(
    () =>
      busy.flatMap((at) => {
        const worker = workers[at]
        const status = statuses[at]
        const agent = status?.agentType ?? worker?.agent
        return worker && agent
          ? [
              {
                agent,
                model: status?.model,
                paneKey: status?.paneKey,
                hostId: parseExecutionHostId(status?.mirroredFromHostId)?.id ?? bot.hostId,
                since: worker.startedAt ?? status?.turnStartedAt ?? status?.stateStartedAt,
                isOwn: false
              }
            ]
          : []
      }),
    [bot.hostId, busy, statuses, workers]
  )
  const tokens = useWorkersTokens(atWork)
  const groups = byAgentAndModel(atWork)
  const unknown = groups.find(({ agent, model }) => !agentModel(agent, model))
  return groups.length > 0 ? (
    <div data-item-card-agents="" className="space-y-1">
      {groups.map((group) => {
        const used = sumOfAll(group.workers.map((worker) => tokens.get(tokensKey(worker))))
        const words = agentAndModel(group, t, group === unknown)
        const count = group.workers.length
        return (
          <div
            key={`${group.agent} ${group.model}`}
            title={group.agent && getAgentLabel(group.agent)}
            className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground"
          >
            <span aria-hidden className="flex h-4 w-3 shrink-0 items-center justify-center">
              <ModelSourceIcon agent={group.agent} model={group.model} size={12} />
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-0.5">
              <span className="min-w-0 truncate">
                {count > 1
                  ? t('bots.items.card.timesAgent', '{{count}} × {{agent}}', {
                      count,
                      agent: words
                    })
                  : words}
              </span>
              <UltraFastSign model={group.model} />
            </span>
            {used === null ? null : (
              <span className="shrink-0 whitespace-nowrap tabular-nums">{tokenWords(used, t)}</span>
            )}
          </div>
        )
      })}
    </div>
  ) : null
}
