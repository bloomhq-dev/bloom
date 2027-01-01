// A bot's open questions about its services, above the message box of its own chats.
import { callBotRpc } from '@/lib/bot-hosts'
import type { Bot } from '#shared/bot-types'
import { botHostKey } from '#shared/bots/hosts/bot-host-key'
import { ServiceQuestionCard } from './ServiceQuestionCard'
import { useServicesWaiting } from './services-waiting'

export function ServiceQuestionsInChat({ bot }: { bot: Bot }): React.JSX.Element | null {
  const questions = useServicesWaiting().get(botHostKey(bot.hostId, bot.id))?.questions ?? []
  const [first] = questions
  return first ? (
    <div className="shrink-0 bg-chat-pane">
      <div className="mx-auto w-full max-w-[calc(var(--chat-content-max-width)+var(--spacing)*8)] px-3 pt-2 sm:px-4">
        <ServiceQuestionCard
          key={first.id}
          botName={bot.name}
          question={first}
          answer={(answer) =>
            callBotRpc(bot, 'bots.services.change', {
              do: 'answer',
              botId: bot.id,
              id: first.id,
              answer
            }).then(() => undefined)
          }
        />
      </div>
    </div>
  ) : null
}
