import { useTranslate } from '@/i18n/use-translate'
import { botTarget } from '@/lib/bot-hosts'
import type { AgentPickerChoice } from '@/components/agent/agent-picker-search-rows'
import { CARE_SETUPS, careChoiceHolds, isCareAgent } from '#shared/care-dial/care-dial'
import type { Bot } from '#shared/bot-types'
import type { BotLaunch } from '#shared/bots/chats/bot-launch'
import { careStepChoices, careStepName } from './care-dial-words'
import { useCareDial } from './use-care-dial'

/** The dial of a bot, in its settings; nothing for an agent without steps or an older host. */
export function useBotCareDial(
  bot: Bot,
  save: (launch: BotLaunch) => Promise<Bot | null>
): { choices: readonly AgentPickerChoice[]; stepName: string | null } | undefined {
  const t = useTranslate()
  const target = botTarget(bot)
  const { agent, launch } = bot
  const setup = { ...launch?.options, model: launch?.model }
  const dial = useCareDial(
    isCareAgent(agent) ? { kind: 'bot', botId: bot.id } : null,
    target.kind === 'environment' ? target.environmentId : null,
    JSON.stringify(setup)
  )
  if (!dial || !isCareAgent(agent)) {
    return undefined
  }
  const step = careChoiceHolds(dial.choice, agent, setup) ? dial.choice.step : null
  return {
    stepName: step && careStepName(step, t),
    choices: careStepChoices(agent, step, t, (next) => {
      const { model, effort } = CARE_SETUPS[agent][next]
      const { ultracode: _ultracode, ...options } = launch?.options ?? {}
      // First the step: the bot's open chats look it up as soon as their model changes.
      dial.choose(agent, next)
      void save({ model, options: { ...options, effort } }).then((saved) => {
        if (!saved) {
          dial.choose(agent, step)
        }
      })
    })
  }
}
