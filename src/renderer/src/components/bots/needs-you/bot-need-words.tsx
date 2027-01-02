// What an ask is, in a line: its sign, its name and what it wants. For the hover cards.
import { botWishListTitle } from '#shared/bots/wishes/bot-wish-card'
import { NeedGlyph } from './BotNeedRow'
import { useConnectorNeed } from '../connectors/bot-connector-need'
import type { BotConnectorEntry } from '../connectors/bot-connector-entries'
import { CircleAlert, CircleHelp, Shield, UserPlus } from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { Bot } from '#shared/bot-types'
import { accessRequestPerson } from '#shared/bots/access/bot-access-request'
import { botConnectorTitleText } from '../connectors/bot-connector-titles'
import { botActivityRowTitle } from '../work/bot-activity-row-title'
import { pairedAskTitle } from './BotPairedAskNeedRow'
import type { BotNeedView } from './use-bot-now'

const GLYPH = 'size-3 shrink-0 stroke-[2.25]'

type Ask = { key: string; icon: React.ReactNode; title: string; detail: React.ReactNode }

function ConnectorNeed({
  bot,
  connector
}: {
  bot: Bot
  connector: BotConnectorEntry
}): React.JSX.Element {
  return <>{useConnectorNeed(bot, connector)}</>
}

export function askOf(need: BotNeedView, bot: Bot, t: Translate): Ask {
  const question = <CircleHelp className={cn(GLYPH, 'text-agent-question')} />
  const answer = t('bots.hover.asksQuestion', 'Waiting for your answer')
  switch (need.kind) {
    case 'chat':
      return {
        key: need.key,
        icon: question,
        title: t('bots.needs.chat', 'Your chat with {{name}}', { name: bot.name }),
        detail: answer
      }
    case 'side-chat':
      return {
        key: need.key,
        icon: question,
        title: need.title || t('bots.chats.untitled', 'New chat'),
        detail: answer
      }
    case 'session': {
      const approval = need.row.dot === 'permission'
      return {
        key: need.key,
        icon: approval ? <Shield className={cn(GLYPH, 'text-agent-question')} /> : question,
        title: botActivityRowTitle(need.row),
        detail: approval ? t('bots.hover.wantsApproval', 'Wants your approval') : answer
      }
    }
    case 'connector':
      return {
        key: need.key,
        icon: <CircleAlert className={cn(GLYPH, 'text-destructive')} />,
        title: botConnectorTitleText(need.connector.title),
        detail: <ConnectorNeed bot={bot} connector={need.connector} />
      }
    case 'access':
      return {
        key: need.key,
        icon: <UserPlus className={cn(GLYPH, 'text-agent-question')} />,
        title: accessRequestPerson(need.request),
        detail: t('bots.hover.access', 'Asked for access')
      }
    case 'wish':
      return {
        key: need.key,
        icon: <NeedGlyph kind={need.wish.file} />,
        title: botWishListTitle(need.wish, t),
        detail: answer
      }
    case 'paired-ask':
      return {
        key: need.key,
        icon: <Shield className={cn(GLYPH, 'text-agent-question')} />,
        title: pairedAskTitle(t, bot, need.card),
        detail: t('bots.row.permissionNeeded', 'Permission needed')
      }
  }
}
